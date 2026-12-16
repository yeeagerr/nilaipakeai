import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

/**
 * FR-E4: Explicit confirmation required to batch-approve YELLOW items.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const body = (await req.json().catch(() => ({}))) as {
    confirmExplicit?: boolean;
  };
  if (!body.confirmExplicit) {
    return NextResponse.json(
      { error: "Konfirmasi eksplisit wajib diberikan untuk menyetujui item Kuning." },
      { status: 400 }
    );
  }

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

  const approvedCount = await prisma.$transaction(async (tx) => {
    const yellowItems = await tx.itemResult.findMany({
      where: {
        submission: { assessmentId: id },
        flag: "YELLOW",
        reviewStatus: "PENDING",
      },
      select: { id: true, submissionId: true },
    });

    if (yellowItems.length > 0) {
      await tx.itemResult.updateMany({
        where: { id: { in: yellowItems.map((y) => y.id) } },
        data: { reviewStatus: "APPROVED" },
      });

      const subIds = Array.from(new Set(yellowItems.map((y) => y.submissionId)));
      for (const subId of subIds) {
        const remaining = await tx.itemResult.count({
          where: {
            submissionId: subId,
            reviewStatus: { in: ["PENDING", "FLAGGED"] },
          },
        });
        if (remaining === 0) {
          await tx.submission.update({
            where: { id: subId },
            data: { status: "REVIEWED" },
          });
        }
      }
    }

    return yellowItems.length;
  });

  await writeAuditLog({
    actorId: user.id,
    action: "APPROVE_ALL_YELLOW_EXPLICIT",
    entity: "assessment",
    entityId: id,
    meta: { approvedItemsCount: approvedCount },
  });

  return NextResponse.json({ ok: true, approvedItemsCount: approvedCount });
}
