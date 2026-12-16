import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  countWords,
  estimateSubmissionCredits,
} from "@/lib/credits";
import {
  extractDocxText,
  extractPdfContent,
  fuzzyMatchRoster,
  inferStudentFromFilename,
  MAX_PAGES_PER_STUDENT,
  MAX_SUBMISSIONS_PER_BATCH,
  validateUploadFile,
} from "@/lib/documents";
import { preprocessImage } from "@/lib/image";
import { getPrivateObjectBuffer, uploadPrivateObject } from "@/lib/s3";
import { trackEvent } from "@/lib/analytics";

const CompletePresignedSchema = z.object({
  files: z
    .array(
      z.object({
        filename: z.string().min(1),
        mime: z.string().min(1),
        bytes: z.number().int().positive(),
        storageKey: z.string().min(1),
        studentGroupKey: z.string().optional(),
      })
    )
    .min(1),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const assessment = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    include: {
      rosterEntries: true,
      _count: { select: { submissions: true } },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const contentType = req.headers.get("content-type") ?? "";
  type FileEntry = {
    filename: string;
    mime: string;
    bytes: number;
    kind: "IMAGE" | "PDF" | "DOCX";
    storageKey: string;
    buffer?: Buffer;
    studentGroupKey?: string;
  };

  const incomingFiles: FileEntry[] = [];

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const formFiles = formData.getAll("files");
    if (formFiles.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada berkas yang diunggah." },
        { status: 400 }
      );
    }

    for (const item of formFiles) {
      if (!(item instanceof File)) continue;
      const check = validateUploadFile({
        filename: item.name,
        mime: item.type || "application/octet-stream",
        bytes: item.size,
      });
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      const arrayBuf = await item.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const safeName = item.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storageKey = `assessments/${id}/raw/${crypto.randomUUID()}-${safeName}`;
      await uploadPrivateObject({
        key: storageKey,
        body: buffer,
        contentType: item.type || "application/octet-stream",
      });
      incomingFiles.push({
        filename: item.name,
        mime: item.type || "application/octet-stream",
        bytes: item.size,
        kind: check.kind,
        storageKey,
        buffer,
      });
    }
  } else {
    const body = await req.json().catch(() => null);
    const parsed = CompletePresignedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Payload unggahan tidak valid." },
        { status: 400 }
      );
    }
    for (const f of parsed.data.files) {
      const check = validateUploadFile(f);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      incomingFiles.push({
        ...f,
        kind: check.kind,
      });
    }
  }

  // Group images belonging to the same student (by explicit studentGroupKey or inferred filename base)
  const imageGroups = new Map<string, FileEntry[]>();
  const docFiles: FileEntry[] = [];

  for (const f of incomingFiles) {
    if (f.kind === "IMAGE") {
      const inferred = inferStudentFromFilename(f.filename);
      const groupKey =
        f.studentGroupKey ||
        (inferred.studentRef || inferred.studentName || f.filename).toLowerCase();
      const list = imageGroups.get(groupKey) ?? [];
      list.push(f);
      imageGroups.set(groupKey, list);
    } else {
      docFiles.push(f);
    }
  }

  const newSubmissionCount = imageGroups.size + docFiles.length;
  if (assessment._count.submissions + newSubmissionCount > MAX_SUBMISSIONS_PER_BATCH) {
    return NextResponse.json(
      {
        error: `Jumlah siswa melebihi batas maksimal ${MAX_SUBMISSIONS_PER_BATCH} siswa per batch.`,
      },
      { status: 400 }
    );
  }

  const createdSubmissions = [];

  // Process digital PDF/DOCX documents
  for (const f of docFiles) {
    const inferred = inferStudentFromFilename(f.filename);
    const match = fuzzyMatchRoster(
      inferred.studentName,
      inferred.studentRef,
      assessment.rosterEntries
    );
    const studentName = match?.entry.studentName || inferred.studentName;
    const studentRef = match?.entry.studentRef || inferred.studentRef;
    const idConfidence = match ? match.confidence : studentName ? 0.85 : 0;

    const buffer = f.buffer ?? (await getPrivateObjectBuffer(f.storageKey));
    let rawText = "";
    let pageCount = 1;
    let isScannedPdf = false;

    if (f.kind === "DOCX") {
      rawText = await extractDocxText(buffer);
    } else {
      const pdf = await extractPdfContent(buffer);
      rawText = pdf.isScanned ? "" : pdf.text;
      pageCount = Math.min(pdf.pageCount, MAX_PAGES_PER_STUDENT);
      isScannedPdf = pdf.isScanned;
      if (pdf.pageCount > MAX_PAGES_PER_STUDENT) {
        return NextResponse.json(
          {
            error: `Berkas "${f.filename}" memiliki ${pdf.pageCount} halaman (batas maksimal ${MAX_PAGES_PER_STUDENT} halaman per siswa).`,
          },
          { status: 400 }
        );
      }
    }

    const creditCost = estimateSubmissionCredits({
      source: f.kind,
      wordCount: countWords(rawText),
      pageCount,
      isScannedPdf,
    });

    const sub = await prisma.submission.create({
      data: {
        assessmentId: id,
        studentName,
        studentRef,
        idConfidence,
        source: f.kind,
        sourceFilename: f.filename,
        rawText: rawText || null,
        status: "PREPROCESSED",
        creditCost,
        files: {
          create: {
            storageKey: f.storageKey,
            pageNo: 1,
            mime: f.mime,
            bytes: f.bytes,
          },
        },
      },
      include: { files: true },
    });
    createdSubmissions.push(sub);
  }

  // Process grouped handwritten images
  for (const [, pages] of imageGroups.entries()) {
    if (pages.length > MAX_PAGES_PER_STUDENT) {
      return NextResponse.json(
        {
          error: `Maksimal ${MAX_PAGES_PER_STUDENT} halaman foto per siswa.`,
        },
        { status: 400 }
      );
    }

    pages.sort((a, b) => {
      const pa = inferStudentFromFilename(a.filename).pageOrderHint ?? 999;
      const pb = inferStudentFromFilename(b.filename).pageOrderHint ?? 999;
      return pa !== pb ? pa - pb : a.filename.localeCompare(b.filename);
    });

    const first = pages[0];
    const inferred = inferStudentFromFilename(first.filename);
    const match = fuzzyMatchRoster(
      inferred.studentName,
      inferred.studentRef,
      assessment.rosterEntries
    );
    const studentName = match?.entry.studentName || inferred.studentName;
    const studentRef = match?.entry.studentRef || inferred.studentRef;
    const idConfidence = match ? match.confidence : studentName ? 0.75 : 0;

    let minQuality = 1.0;
    const allIssues = new Set<string>();
    const fileCreates: Array<{
      storageKey: string;
      processedKey: string;
      pageNo: number;
      mime: string;
      bytes: number;
      width: number;
      height: number;
      qualityScore: number;
      qualityIssues: string[];
    }> = [];

    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const buf = p.buffer ?? (await getPrivateObjectBuffer(p.storageKey));
      const processed = await preprocessImage(buf, {
        format: "jpeg",
        maxWidth: 1600,
        maxHeight: 1600,
      });
      const processedKey = `${p.storageKey}.processed.jpg`;
      await uploadPrivateObject({
        key: processedKey,
        body: processed.buffer,
        contentType: processed.contentType,
      });

      minQuality = Math.min(minQuality, processed.quality.score);
      processed.quality.issues.forEach((iss) => allIssues.add(iss));

      fileCreates.push({
        storageKey: p.storageKey,
        processedKey,
        pageNo: i + 1,
        mime: p.mime,
        bytes: p.bytes,
        width: processed.width,
        height: processed.height,
        qualityScore: processed.quality.score,
        qualityIssues: processed.quality.issues,
      });
    }

    const creditCost = estimateSubmissionCredits({
      source: "IMAGE",
      pageCount: pages.length,
    });

    const sub = await prisma.submission.create({
      data: {
        assessmentId: id,
        studentName,
        studentRef,
        idConfidence,
        source: "IMAGE",
        sourceFilename: first.filename,
        status: "PREPROCESSED",
        flag: minQuality < 0.45 ? "RED" : "GREEN",
        imageQuality: minQuality,
        imageQualityIssues: Array.from(allIssues),
        creditCost,
        files: {
          create: fileCreates,
        },
      },
      include: { files: true },
    });
    createdSubmissions.push(sub);
  }

  if (assessment.status === "RUBRIC_APPROVED" || assessment.status === "DRAFT") {
    await prisma.assessment.update({
      where: { id },
      data: { status: "INTAKE" },
    });
  }

  await trackEvent({
    userId: user.id,
    assessmentId: id,
    event: "intake_started",
    properties: {
      source: "file_upload",
      submissionsCreated: createdSubmissions.length,
    },
  });

  return NextResponse.json(
    { submissions: createdSubmissions },
    { status: 201 }
  );
}
