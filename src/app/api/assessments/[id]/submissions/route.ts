import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { trackEvent } from "@/lib/analytics";

const FLAG_PRIORITY = { RED: 0, YELLOW: 1, GREEN: 2 } as const;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const assessment = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    select: { id: true },
  });
  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const flagFilter = req.nextUrl.searchParams.get("flag")?.toUpperCase() || "ALL";
  const statusFilter =
    req.nextUrl.searchParams.get("status")?.toUpperCase() || "";
  const trackOpen = req.nextUrl.searchParams.get("trackOpen") === "1";

  const where: Record<string, unknown> = { assessmentId: id };
  if (flagFilter === "RED" || flagFilter === "YELLOW" || flagFilter === "GREEN") {
    where.flag = flagFilter;
  }
  if (flagFilter === "REVIEWED" || statusFilter === "REVIEWED") {
    where.status = { in: ["REVIEWED", "FINALIZED"] };
  }

  const submissions = await prisma.submission.findMany({
    where,
    include: {
      files: { orderBy: { pageNo: "asc" } },
      itemResults: {
        orderBy: { questionNo: "asc" },
        include: {
          evalFeedbacks: { orderBy: { createdAt: "desc" }, take: 3 },
        },
      },
      gradingRuns: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          promptVersion: true,
          modelTranscribe: true,
          modelGrade: true,
          costIdr: true,
          latencyMs: true,
          createdAt: true,
        },
      },
    },
  });

  // FR-E2: Default priority queue is RED -> YELLOW -> GREEN
  submissions.sort((a, b) => {
    const pa = FLAG_PRIORITY[a.flag];
    const pb = FLAG_PRIORITY[b.flag];
    if (pa !== pb) return pa - pb;
    return (a.sourceRow ?? 999999) - (b.sourceRow ?? 999999) ||
      a.createdAt.getTime() - b.createdAt.getTime();
  });

  if (trackOpen) {
    await trackEvent({
      userId: user.id,
      assessmentId: id,
      event: "review_opened",
      properties: { count: submissions.length },
    });
  }

  return NextResponse.json({ submissions });
}
