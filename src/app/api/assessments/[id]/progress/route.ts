import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const assessment = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    select: {
      id: true,
      status: true,
      submissions: {
        select: {
          status: true,
          flag: true,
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

  const total = assessment.submissions.length;
  const byStatus: Record<string, number> = {};
  const byFlag = { GREEN: 0, YELLOW: 0, RED: 0 };

  for (const s of assessment.submissions) {
    byStatus[s.status] = (byStatus[s.status] ?? 0) + 1;
    byFlag[s.flag] = (byFlag[s.flag] ?? 0) + 1;
  }

  const completedCount =
    (byStatus.GRADED ?? 0) +
    (byStatus.REVIEWED ?? 0) +
    (byStatus.FINALIZED ?? 0) +
    (byStatus.FAILED_PERMANENT ?? 0);

  return NextResponse.json({
    assessmentStatus: assessment.status,
    total,
    completedCount,
    percent: total > 0 ? Math.round((completedCount / total) * 100) : 0,
    byStatus,
    byFlag,
  });
}
