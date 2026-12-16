import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { reserveCredits } from "@/lib/credits";
import { defaultQueue } from "@/lib/queue";

/**
 * FR-D8: Regrade single submission (shows/charges credit cost, preserves GradingRun history).
 */
export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const submission = await prisma.submission.findFirst({
    where: { id, assessment: { ownerId: user.id } },
    include: { assessment: true },
  });

  if (!submission) {
    return NextResponse.json(
      { error: "Jawaban siswa tidak ditemukan." },
      { status: 404 }
    );
  }

  const cost = Math.max(1, submission.creditCost);
  const reservation = await reserveCredits({
    userId: user.id,
    amount: cost,
    refId: submission.id,
    idempotencyKey: `regrade:${submission.id}:${Date.now()}`,
    description: `Koreksi ulang siswa ${submission.studentName || submission.id}`,
  });

  if (!reservation.ok) {
    return NextResponse.json(
      {
        error: `Kredit tidak cukup untuk koreksi ulang (butuh ${cost} kredit, saldo ${reservation.balance}).`,
      },
      { status: 402 }
    );
  }

  await prisma.submission.update({
    where: { id: submission.id },
    data: {
      status: "QUEUED",
      creditsReserved: cost,
      creditsRefunded: false,
      errorMessage: null,
    },
  });

  await defaultQueue.add("grade-submission", {
    type: "grade-submission",
    assessmentId: submission.assessmentId,
    submissionId: submission.id,
    isRegrade: true,
  });

  return NextResponse.json({
    ok: true,
    reservedCredits: cost,
    creditBalanceAfter: reservation.balanceAfter,
  });
}
