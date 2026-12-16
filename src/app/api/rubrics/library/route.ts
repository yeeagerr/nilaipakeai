import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

/**
 * FR-B6: Personal rubric library (list and import rubric from another assessment).
 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const rubrics = await prisma.rubricVersion.findMany({
    where: {
      status: "APPROVED",
      assessment: { ownerId: user.id },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: {
      assessment: {
        select: { id: true, title: true, subject: true, level: true },
      },
      criteria: {
        orderBy: { order: "asc" },
        include: {
          question: { select: { no: true, text: true, maxScore: true } },
        },
      },
    },
  });

  return NextResponse.json({ rubrics });
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const body = (await req.json().catch(() => ({}))) as {
    sourceRubricVersionId?: string;
    targetAssessmentId?: string;
  };

  if (!body.sourceRubricVersionId || !body.targetAssessmentId) {
    return NextResponse.json(
      { error: "sourceRubricVersionId dan targetAssessmentId wajib diisi." },
      { status: 400 }
    );
  }

  const [sourceRubric, targetAssessment] = await Promise.all([
    prisma.rubricVersion.findFirst({
      where: {
        id: body.sourceRubricVersionId,
        assessment: { ownerId: user.id },
      },
      include: {
        criteria: {
          orderBy: { order: "asc" },
          include: { question: true },
        },
      },
    }),
    prisma.assessment.findFirst({
      where: { id: body.targetAssessmentId, ownerId: user.id },
      include: {
        questions: { orderBy: { no: "asc" } },
        rubricVersions: { orderBy: { version: "desc" }, take: 1 },
      },
    }),
  ]);

  if (!sourceRubric || !targetAssessment) {
    return NextResponse.json(
      { error: "Rubrik sumber atau penilaian tujuan tidak ditemukan." },
      { status: 404 }
    );
  }

  const nextVersion = (targetAssessment.rubricVersions[0]?.version ?? 0) + 1;
  const targetQByNo = new Map(targetAssessment.questions.map((q) => [q.no, q]));

  const created = await prisma.$transaction(async (tx) => {
    const newRubric = await tx.rubricVersion.create({
      data: {
        assessmentId: targetAssessment.id,
        version: nextVersion,
        status: "DRAFT",
      },
    });

    for (const crit of sourceRubric.criteria) {
      const targetQ = targetQByNo.get(crit.question.no);
      if (!targetQ) continue;
      await tx.criterion.create({
        data: {
          rubricVersionId: newRubric.id,
          questionId: targetQ.id,
          name: crit.name,
          description: crit.description,
          maxPoints: crit.maxPoints,
          order: crit.order,
        },
      });
    }

    await tx.assessment.update({
      where: { id: targetAssessment.id },
      data: { rubricVersionId: newRubric.id },
    });

    return tx.rubricVersion.findUnique({
      where: { id: newRubric.id },
      include: { criteria: { orderBy: { order: "asc" } } },
    });
  });

  return NextResponse.json({ rubricVersion: created });
}
