import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

/**
 * FR-E5 & Section 6.2: Reopen finalized assessment back to review.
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

  await prisma.$transaction([
    prisma.assessment.update({
      where: { id },
      data: { status: "REOPENED" },
    }),
    prisma.submission.updateMany({
      where: { assessmentId: id, status: "FINALIZED" },
      data: { status: "REVIEWED" },
    }),
  ]);

  await writeAuditLog({
    actorId: user.id,
    action: "ASSESSMENT_REOPENED",
    entity: "assessment",
    entityId: id,
  });

  return NextResponse.json({ ok: true, status: "REOPENED" });
}
