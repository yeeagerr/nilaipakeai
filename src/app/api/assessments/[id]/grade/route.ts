import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { reserveCredits } from "@/lib/credits";
import { defaultQueue } from "@/lib/queue";
import { trackEvent } from "@/lib/analytics";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as {
    idempotencyKey?: string;
    confirmed?: boolean;
  };

  if (!body.confirmed) {
    return NextResponse.json(
      { error: "Konfirmasi estimasi kredit diperlukan sebelum memulai koreksi." },
      { status: 400 }
    );
  }

  const assessment = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    include: {
      rubricVersions: {
        where: { status: "APPROVED" },
        orderBy: { version: "desc" },
        take: 1,
      },
      submissions: {
        where: {
          status: { in: ["UPLOADED", "PREPROCESSED", "FAILED_PERMANENT"] },
        },
      },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  if (!assessment.rubricVersionId || assessment.rubricVersions.length === 0) {
    return NextResponse.json(
      { error: "Setujui dan kunci rubrik terlebih dahulu sebelum mengoreksi." },
      { status: 400 }
    );
  }

  if (assessment.submissions.length === 0) {
    return NextResponse.json(
      { error: "Tidak ada jawaban siswa yang siap dikoreksi." },
      { status: 400 }
    );
  }

  const totalEstimated = assessment.submissions.reduce(
    (sum, s) => sum + Math.max(1, s.creditCost),
    0
  );

  const idempotencyKey =
    body.idempotencyKey ||
    `grade:${id}:${assessment.submissions.map((s) => s.id).join(",").slice(0, 80)}:${Date.now()}`;

  const reservation = await reserveCredits({
    userId: user.id,
    amount: totalEstimated,
    refId: id,
    idempotencyKey,
    description: `Koreksi batch "${assessment.title}" (${assessment.submissions.length} siswa)`,
  });

  if (!reservation.ok) {
    await trackEvent({
      userId: user.id,
      assessmentId: id,
      event: "credits_exhausted",
      properties: { required: totalEstimated, balance: reservation.balance },
    });

    return NextResponse.json(
      {
        error: `Kredit tidak mencukupi. Dibutuhkan ${totalEstimated} kredit, saldo Anda ${reservation.balance} kredit.`,
        requiredCredits: totalEstimated,
        creditBalance: reservation.balance,
      },
      { status: 402 }
    );
  }

  await prisma.assessment.update({
    where: { id },
    data: { status: "GRADING" },
  });

  for (const sub of assessment.submissions) {
    const reserveForSub = Math.max(1, sub.creditCost);
    await prisma.submission.update({
      where: { id: sub.id },
      data: {
        status: "QUEUED",
        creditsReserved: reserveForSub,
        creditsRefunded: false,
        errorMessage: null,
      },
    });

    await defaultQueue.add(
      "grade-submission",
      {
        type: "grade-submission",
        assessmentId: id,
        submissionId: sub.id,
      },
      {
        jobId: `grade-${sub.id}-${Date.now()}`,
      }
    );
  }

  await trackEvent({
    userId: user.id,
    assessmentId: id,
    event: "grading_started",
    properties: {
      submissionCount: assessment.submissions.length,
      reservedCredits: totalEstimated,
    },
  });

  return NextResponse.json({
    ok: true,
    queuedCount: assessment.submissions.length,
    reservedCredits: totalEstimated,
    creditBalanceAfter: reservation.balanceAfter,
  });
}
