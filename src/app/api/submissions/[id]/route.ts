import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

const PatchSubmissionSchema = z.object({
  studentName: z.string().max(150).optional(),
  studentRef: z.string().max(80).optional(),
  overallFeedback: z.string().max(4000).optional(),
  moveFileToSubmissionId: z
    .object({
      fileId: z.string(),
      targetSubmissionId: z.string(),
    })
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const submission = await prisma.submission.findFirst({
    where: { id, assessment: { ownerId: user.id } },
    include: { assessment: { select: { status: true } } },
  });

  if (!submission) {
    return NextResponse.json(
      { error: "Jawaban siswa tidak ditemukan." },
      { status: 404 }
    );
  }

  if (submission.assessment.status === "FINALIZED") {
    return NextResponse.json(
      { error: "Penilaian sudah difinalisasi. Buka kembali untuk mengubah data." },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = PatchSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }

  if (parsed.data.moveFileToSubmissionId) {
    const { fileId, targetSubmissionId } = parsed.data.moveFileToSubmissionId;
    const targetSub = await prisma.submission.findFirst({
      where: {
        id: targetSubmissionId,
        assessmentId: submission.assessmentId,
      },
      include: { files: true },
    });
    if (!targetSub) {
      return NextResponse.json(
        { error: "Siswa tujuan tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.submissionFile.updateMany({
      where: { id: fileId, submissionId: id },
      data: {
        submissionId: targetSub.id,
        pageNo: targetSub.files.length + 1,
      },
    });
  }

  const updated = await prisma.submission.update({
    where: { id },
    data: {
      studentName:
        parsed.data.studentName !== undefined
          ? parsed.data.studentName.trim()
          : undefined,
      studentRef:
        parsed.data.studentRef !== undefined
          ? parsed.data.studentRef.trim()
          : undefined,
      idConfidence:
        parsed.data.studentName !== undefined && parsed.data.studentName.trim()
          ? 1.0
          : undefined,
      overallFeedback: parsed.data.overallFeedback,
    },
    include: { files: { orderBy: { pageNo: "asc" } } },
  });

  await writeAuditLog({
    actorId: user.id,
    action: "SUBMISSION_UPDATED",
    entity: "submission",
    entityId: id,
    meta: parsed.data,
  });

  return NextResponse.json({ submission: updated });
}
