import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { trackEvent } from "@/lib/analytics";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const assessment = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    include: {
      questions: true,
      rubricVersions: {
        orderBy: { version: "desc" },
        take: 1,
        include: { criteria: true },
      },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const latestRubric = assessment.rubricVersions[0];
  if (!latestRubric) {
    return NextResponse.json(
      { error: "Belum ada rubrik untuk disetujui." },
      { status: 400 }
    );
  }

  for (const q of assessment.questions) {
    const qCrit = latestRubric.criteria.filter((c) => c.questionId === q.id);
    if (qCrit.length === 0) {
      return NextResponse.json(
        { error: `Soal ${q.no} belum memiliki kriteria rubrik.` },
        { status: 400 }
      );
    }
    const sum = qCrit.reduce((s, c) => s + c.maxPoints, 0);
    if (Math.abs(sum - q.maxScore) > 0.05) {
      return NextResponse.json(
        {
          error: `Total bobot kriteria Soal ${q.no} (${sum}) tidak sama dengan skor maksimal (${q.maxScore}).`,
        },
        { status: 400 }
      );
    }
  }

  const [approvedRubric, updatedAssessment] = await prisma.$transaction([
    prisma.rubricVersion.update({
      where: { id: latestRubric.id },
      data: { status: "APPROVED", approvedAt: new Date() },
    }),
    prisma.assessment.update({
      where: { id },
      data: {
        rubricVersionId: latestRubric.id,
        status:
          assessment.status === "DRAFT" ? "RUBRIC_APPROVED" : assessment.status,
      },
    }),
  ]);

  await trackEvent({
    userId: user.id,
    assessmentId: id,
    event: "rubric_approved",
    properties: {
      rubricVersionId: approvedRubric.id,
      version: approvedRubric.version,
    },
  });

  return NextResponse.json({
    rubricVersion: approvedRubric,
    assessment: updatedAssessment,
  });
}
