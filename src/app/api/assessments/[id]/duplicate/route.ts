import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const source = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    include: {
      questions: { orderBy: { no: "asc" } },
      rubricVersions: {
        orderBy: { version: "desc" },
        take: 1,
        include: { criteria: { orderBy: { order: "asc" } } },
      },
    },
  });

  if (!source) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const copy = await prisma.$transaction(async (tx) => {
    const newAssessment = await tx.assessment.create({
      data: {
        ownerId: user.id,
        title: `${source.title} (Salinan)`,
        subject: source.subject,
        level: source.level,
        scale: source.scale,
        passingScore: source.passingScore,
        feedbackStyle: source.feedbackStyle,
        feedbackLength: source.feedbackLength,
        retentionDays: source.retentionDays,
        status: "DRAFT",
      },
    });

    const oldToNewQ = new Map<string, string>();
    for (const q of source.questions) {
      const createdQ = await tx.question.create({
        data: {
          assessmentId: newAssessment.id,
          no: q.no,
          text: q.text,
          idealAnswer: q.idealAnswer,
          maxScore: q.maxScore,
        },
      });
      oldToNewQ.set(q.id, createdQ.id);
    }

    const latestRubric = source.rubricVersions[0];
    if (latestRubric) {
      const rubric = await tx.rubricVersion.create({
        data: {
          assessmentId: newAssessment.id,
          version: 1,
          status: "DRAFT",
        },
      });

      for (const crit of latestRubric.criteria) {
        const newQId = oldToNewQ.get(crit.questionId);
        if (!newQId) continue;
        await tx.criterion.create({
          data: {
            rubricVersionId: rubric.id,
            questionId: newQId,
            name: crit.name,
            description: crit.description,
            maxPoints: crit.maxPoints,
            order: crit.order,
          },
        });
      }

      await tx.assessment.update({
        where: { id: newAssessment.id },
        data: { rubricVersionId: rubric.id },
      });
    }

    return newAssessment;
  });

  return NextResponse.json({ assessment: copy }, { status: 201 });
}
