import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { trackEvent } from "@/lib/analytics";

/**
 * FR-E5 & FR-H3: Finalize assessment (locks scores and schedules auto-purge of uploaded files).
 */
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
      submissions: {
        select: {
          id: true,
          flag: true,
          status: true,
          itemResults: { select: { id: true, flag: true, reviewStatus: true } },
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

  // Ensure RED items were at least reviewed/edited/approved (cannot finalize with unreviewed RED items)
  const unreviewedRed = assessment.submissions.filter(
    (s) =>
      s.status !== "FAILED_PERMANENT" &&
      s.itemResults.some(
        (it) => it.flag === "RED" && it.reviewStatus === "PENDING"
      )
  );

  if (unreviewedRed.length > 0) {
    return NextResponse.json(
      {
        error: `Masih ada ${unreviewedRed.length} siswa dengan item Merah yang belum ditinjau.`,
      },
      { status: 400 }
    );
  }

  const now = new Date();
  const purgeAt = new Date(
    now.getTime() + assessment.retentionDays * 24 * 60 * 60 * 1000
  );

  await prisma.$transaction(async (tx) => {
    await tx.assessment.update({
      where: { id },
      data: {
        status: "FINALIZED",
        finalizedAt: now,
        finalizedBy: user.id,
      },
    });

    await tx.submission.updateMany({
      where: { assessmentId: id, status: { in: ["GRADED", "REVIEWED"] } },
      data: { status: "FINALIZED", finalizedAt: now },
    });

    await tx.submissionFile.updateMany({
      where: {
        submission: { assessmentId: id },
        purgeAt: null,
        purgedAt: null,
      },
      data: { purgeAt },
    });
  });

  await writeAuditLog({
    actorId: user.id,
    action: "ASSESSMENT_FINALIZED",
    entity: "assessment",
    entityId: id,
    meta: { finalizedAt: now.toISOString(), purgeAt: purgeAt.toISOString() },
  });

  await trackEvent({
    userId: user.id,
    assessmentId: id,
    event: "assessment_finalized",
    properties: {
      submissionCount: assessment.submissions.length,
      retentionDays: assessment.retentionDays,
    },
  });

  return NextResponse.json({
    ok: true,
    finalizedAt: now,
    purgeAt,
  });
}
