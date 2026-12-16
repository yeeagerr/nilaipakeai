import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { trackEvent } from "@/lib/analytics";

const EvalFeedbackSchema = z.object({
  reason: z.string().min(2, "Alasan singkat wajib diisi").max(1000),
  expectedScore: z.number().min(0).optional(),
});

/**
 * FR-E6: Flag AI grading error ("skor ini salah") for internal offline evaluation.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const item = await prisma.itemResult.findFirst({
    where: { id, submission: { assessment: { ownerId: user.id } } },
    include: { submission: { select: { assessmentId: true } } },
  });

  if (!item) {
    return NextResponse.json(
      { error: "Item hasil koreksi tidak ditemukan." },
      { status: 404 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = EvalFeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Input tidak valid" },
      { status: 400 }
    );
  }

  const feedback = await prisma.evalFeedback.create({
    data: {
      itemResultId: id,
      userId: user.id,
      reason: parsed.data.reason.trim(),
      expectedScore: parsed.data.expectedScore ?? null,
    },
  });

  await trackEvent({
    userId: user.id,
    assessmentId: item.submission.assessmentId,
    event: "ai_feedback_flagged",
    properties: { itemResultId: id, reason: feedback.reason },
  });

  return NextResponse.json({ evalFeedback: feedback }, { status: 201 });
}
