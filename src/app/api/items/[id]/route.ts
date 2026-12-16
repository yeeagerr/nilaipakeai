import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { trackEvent } from "@/lib/analytics";
import type { Prisma } from "@prisma/client";

const PatchItemSchema = z.object({
  score: z.number().min(0).optional(),
  criteriaScores: z
    .array(
      z.object({
        criterion_id: z.string(),
        name: z.string().optional(),
        score: z.number().min(0),
        max: z.number().positive(),
        reason: z.string().optional(),
      })
    )
    .optional(),
  feedback: z.string().max(3000).optional(),
  deductionReason: z.string().max(1500).optional(),
  reviewStatus: z.enum(["APPROVED", "EDITED", "FLAGGED"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const item = await prisma.itemResult.findFirst({
    where: {
      id,
      submission: { assessment: { ownerId: user.id } },
    },
    include: {
      submission: {
        include: {
          assessment: { select: { id: true, status: true } },
          itemResults: { select: { id: true, score: true, reviewStatus: true } },
        },
      },
    },
  });

  if (!item) {
    return NextResponse.json(
      { error: "Item hasil koreksi tidak ditemukan." },
      { status: 404 }
    );
  }

  if (item.submission.assessment.status === "FINALIZED") {
    return NextResponse.json(
      { error: "Penilaian sudah difinalisasi dan terkunci." },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = PatchItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data perubahan tidak valid" }, { status: 400 });
  }

  let newScore = item.score;
  let newCriteria = item.criteriaScores;

  if (parsed.data.criteriaScores) {
    const clampedCriteria = parsed.data.criteriaScores.map((c) => ({
      ...c,
      score: Math.max(0, Math.min(c.max, c.score)),
    }));
    newScore =
      Math.round(clampedCriteria.reduce((s, c) => s + c.score, 0) * 100) / 100;
    newCriteria = clampedCriteria as unknown as Prisma.JsonValue;
  } else if (parsed.data.score !== undefined) {
    newScore = Math.max(0, Math.min(item.maxScore, parsed.data.score));
  }

  const nextStatus =
    parsed.data.reviewStatus ??
    (parsed.data.score !== undefined ||
    parsed.data.criteriaScores !== undefined ||
    parsed.data.feedback !== undefined
      ? "EDITED"
      : item.reviewStatus);

  const actionType =
    nextStatus === "APPROVED"
      ? "APPROVE"
      : nextStatus === "FLAGGED"
        ? "FLAG"
        : "EDIT";

  const oldValue = {
    score: item.score,
    feedback: item.feedback,
    reviewStatus: item.reviewStatus,
  };
  const newValue = {
    score: newScore,
    feedback: parsed.data.feedback ?? item.feedback,
    reviewStatus: nextStatus,
  };

  const result = await prisma.$transaction(async (tx) => {
    const updatedItem = await tx.itemResult.update({
      where: { id },
      data: {
        score: newScore,
        criteriaScores: (newCriteria ?? []) as Prisma.InputJsonValue,
        feedback: parsed.data.feedback ?? undefined,
        deductionReason: parsed.data.deductionReason ?? undefined,
        reviewStatus: nextStatus,
      },
    });

    await tx.reviewAction.create({
      data: {
        itemResultId: id,
        userId: user.id,
        action: actionType,
        oldValue,
        newValue,
      },
    });

    const allItems = await tx.itemResult.findMany({
      where: { submissionId: item.submissionId },
      select: { score: true, reviewStatus: true },
    });

    const newTotalScore =
      Math.round(allItems.reduce((s, i) => s + i.score, 0) * 100) / 100;
    const allReviewed = allItems.every(
      (i) => i.reviewStatus === "APPROVED" || i.reviewStatus === "EDITED"
    );

    const updatedSubmission = await tx.submission.update({
      where: { id: item.submissionId },
      data: {
        totalScore: newTotalScore,
        status: allReviewed ? "REVIEWED" : "GRADED",
      },
    });

    return { updatedItem, updatedSubmission };
  });

  await writeAuditLog({
    actorId: user.id,
    action: `ITEM_${actionType}`,
    entity: "item_result",
    entityId: id,
    meta: { oldValue, newValue },
  });

  if (actionType === "EDIT") {
    await trackEvent({
      userId: user.id,
      assessmentId: item.submission.assessment.id,
      event: "item_edited",
      properties: {
        itemResultId: id,
        scoreDelta: Math.round((newScore - item.score) * 100) / 100,
        flag: item.flag,
      },
    });
  }

  return NextResponse.json({
    item: result.updatedItem,
    submissionTotalScore: result.updatedSubmission.totalScore,
    submissionStatus: result.updatedSubmission.status,
  });
}
