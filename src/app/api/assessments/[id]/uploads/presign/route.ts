import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  MAX_SUBMISSIONS_PER_BATCH,
  validateUploadFile,
} from "@/lib/documents";
import { getPresignedUploadUrl } from "@/lib/s3";

const PresignSchema = z.object({
  files: z
    .array(
      z.object({
        filename: z.string().min(1),
        mime: z.string().min(1),
        bytes: z.number().int().positive(),
      })
    )
    .min(1)
    .max(MAX_SUBMISSIONS_PER_BATCH * 3),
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
    include: { _count: { select: { submissions: true } } },
  });
  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = PresignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Permintaan presign tidak valid" },
      { status: 400 }
    );
  }

  if (assessment._count.submissions >= MAX_SUBMISSIONS_PER_BATCH) {
    return NextResponse.json(
      {
        error: `Batas maksimal ${MAX_SUBMISSIONS_PER_BATCH} siswa per batch telah tercapai.`,
      },
      { status: 400 }
    );
  }

  const uploads: Array<{
    filename: string;
    mime: string;
    bytes: number;
    kind: "IMAGE" | "PDF" | "DOCX";
    storageKey: string;
    uploadUrl: string;
  }> = [];

  for (const file of parsed.data.files) {
    const check = validateUploadFile(file);
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }
    const safeName = file.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storageKey = `assessments/${id}/raw/${crypto.randomUUID()}-${safeName}`;
    const uploadUrl = await getPresignedUploadUrl({
      key: storageKey,
      contentType: file.mime,
      expiresInSeconds: 600,
    });
    uploads.push({
      filename: file.filename,
      mime: file.mime,
      bytes: file.bytes,
      kind: check.kind,
      storageKey,
      uploadUrl,
    });
  }

  return NextResponse.json({ uploads });
}
