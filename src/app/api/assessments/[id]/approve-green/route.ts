import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { trackEvent } from "@/lib/analytics";
import { writeAuditLog } from "@/lib/audit";

/**
 * FR-E4: Approve All Green ONLY. Yellow and Red items are NEVER auto-approved here.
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
  });
  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }
  if (assessment.status === "FINALIZED") {
    return NextResponse.json(
      { error: "Penilaian sudah difinalisasi." },
      { status: 400 }
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const greenItems = await tx.itemResult.findMany({
      where: {
        submission: { assessmentId: id },
        flag: "GREEN",
        reviewStatus: "PENDING",
      },
      select: { id: true, submissionId: true },
    });

    if (greenItems.length > 0) {
      await tx.itemResult.updateMany({
        where: { id: { in: greenItems.map((g) => g.id) } },
        data: { reviewStatus: "APPROVED" },
      });

      // Mark submissions where ALL items are now approved/edited as REVIEWED
      const subIds = Array.from(new Set(greenItems.map((g) => g.submissionId)));
      for (const subId of subIds) {
        const unreviewedCount = await tx.itemResult.count({
          where: {
            submissionId: subId,
            reviewStatus: { in: ["PENDING", "FLAGGED"] },
          },
        });
        if (unreviewedCount === 0) {
          await tx.submission.update({
            where: { id: subId },
            data: { status: "REVIEWED" },
          });
        }
      }
    }

    return greenItems.length;
  });

  await writeAuditLog({
    actorId: user.id,
    action: "APPROVE_ALL_GREEN",
    entity: "assessment",
    entityId: id,
    meta: { approvedItemsCount: result },
  });

  await trackEvent({
    userId: user.id,
    assessmentId: id,
    event: "approve_green_clicked",
    properties: { approvedItemsCount: result },
  });

  return NextResponse.json({ ok: true, approvedItemsCount: result });
}
