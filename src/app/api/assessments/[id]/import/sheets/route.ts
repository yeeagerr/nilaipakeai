import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  autoDetectSheetMapping,
  getGoogleAccessToken,
  readGoogleSheetValues,
  type SheetColumnMapping,
} from "@/lib/google";
import { countWords, estimateSubmissionCredits } from "@/lib/credits";
import { MAX_SUBMISSIONS_PER_BATCH } from "@/lib/documents";
import { trackEvent } from "@/lib/analytics";

const ImportSheetSchema = z.object({
  spreadsheetId: z.string().min(5, "ID Google Spreadsheet wajib diisi"),
  sheetName: z.string().optional(),
  mode: z.enum(["preview", "import"]).default("preview"),
  mapping: z
    .object({
      nameColumnIndex: z.number().int().nonnegative(),
      refColumnIndex: z.number().int().nonnegative().nullable(),
      questionColumns: z.array(
        z.object({
          questionNo: z.number().int().positive(),
          columnIndex: z.number().int().nonnegative(),
        })
      ),
    })
    .optional(),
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
      questions: { orderBy: { no: "asc" } },
      _count: { select: { submissions: true } },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = ImportSheetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data Google Sheets tidak valid" },
      { status: 400 }
    );
  }

  try {
    const accessToken = await getGoogleAccessToken(user.id);
    const sheetData = await readGoogleSheetValues({
      accessToken,
      spreadsheetId: parsed.data.spreadsheetId,
      sheetName: parsed.data.sheetName,
    });

    const detectedMapping =
      parsed.data.mapping ??
      autoDetectSheetMapping(sheetData.headers, assessment.questions.length);

    if (parsed.data.mode === "preview") {
      return NextResponse.json({
        spreadsheetTitle: sheetData.spreadsheetTitle,
        sheetName: sheetData.sheetName,
        headers: sheetData.headers,
        rowCount: sheetData.rows.length,
        previewRows: sheetData.rows.slice(0, 5),
        mapping: detectedMapping,
      });
    }

    // Import mode
    const mapping: SheetColumnMapping = detectedMapping;
    if (
      assessment._count.submissions + sheetData.rows.length >
      MAX_SUBMISSIONS_PER_BATCH
    ) {
      return NextResponse.json(
        {
          error: `Total siswa (${assessment._count.submissions + sheetData.rows.length}) melebihi batas maksimal ${MAX_SUBMISSIONS_PER_BATCH} per batch.`,
        },
        { status: 400 }
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      await tx.assessment.update({
        where: { id },
        data: {
          sheetSpreadsheetId: parsed.data.spreadsheetId,
          sheetName: sheetData.sheetName,
          sheetColumnMapping: mapping,
          status:
            assessment.status === "DRAFT" ||
            assessment.status === "RUBRIC_APPROVED"
              ? "INTAKE"
              : assessment.status,
        },
      });

      const list = [];
      for (let idx = 0; idx < sheetData.rows.length; idx++) {
        const row = sheetData.rows[idx];
        const studentName = (row[mapping.nameColumnIndex] ?? "").trim();
        const studentRef =
          mapping.refColumnIndex !== null
            ? (row[mapping.refColumnIndex] ?? "").trim()
            : "";

        const answersObj: Record<string, string> = {};
        const transcriptParts: string[] = [];
        for (const qc of mapping.questionColumns) {
          const val = (row[qc.columnIndex] ?? "").trim();
          answersObj[String(qc.questionNo)] = val;
          transcriptParts.push(`[Soal ${qc.questionNo}]\n${val}`);
        }
        const rawText = transcriptParts.join("\n\n");
        if (!studentName && !studentRef && !rawText.trim()) continue;

        const creditCost = estimateSubmissionCredits({
          source: "SHEET",
          wordCount: countWords(rawText),
        });

        const sub = await tx.submission.create({
          data: {
            assessmentId: id,
            studentName,
            studentRef,
            idConfidence: studentName ? 1.0 : 0.2,
            source: "SHEET",
            sourceRow: idx + 2, // 1-based sheet row (row 1 is header)
            rawText,
            answersJson: answersObj,
            status: "PREPROCESSED",
            creditCost,
          },
        });
        list.push(sub);
      }
      return list;
    });

    await trackEvent({
      userId: user.id,
      assessmentId: id,
      event: "intake_started",
      properties: {
        source: "google_sheets",
        submissionsCreated: created.length,
      },
    });

    return NextResponse.json({
      importedCount: created.length,
      sheetName: sheetData.sheetName,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mengimpor Google Sheet.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
