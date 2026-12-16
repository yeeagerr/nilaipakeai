import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  DIGITAL_WORDS_PER_CREDIT,
  getCreditBalance,
  IMAGE_CREDITS_PER_PAGE,
} from "@/lib/credits";

/**
 * FR-D1 & FR-G1: Transparent credit estimation before starting grading job.
 */
export async function GET(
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
        include: { files: { select: { pageNo: true } } },
      },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const pendingSubmissions = assessment.submissions.filter((s) =>
    ["UPLOADED", "PREPROCESSED", "FAILED_PERMANENT"].includes(s.status)
  );

  const estimatedCredits = pendingSubmissions.reduce(
    (sum, s) => sum + Math.max(1, s.creditCost),
    0
  );
  const lowQualityCount = pendingSubmissions.filter(
    (s) => s.imageQuality !== null && s.imageQuality < 0.45
  ).length;
  const digitalCount = pendingSubmissions.filter(
    (s) => s.source !== "IMAGE"
  ).length;
  const imageCount = pendingSubmissions.filter(
    (s) => s.source === "IMAGE"
  ).length;

  const creditBalance = await getCreditBalance(user.id);

  return NextResponse.json({
    totalSubmissions: assessment.submissions.length,
    pendingCount: pendingSubmissions.length,
    digitalCount,
    imageCount,
    lowQualityCount,
    estimatedCredits,
    creditBalance,
    sufficientCredits: creditBalance >= estimatedCredits,
    rules: {
      digitalWordsPerCredit: DIGITAL_WORDS_PER_CREDIT,
      imageCreditsPerPage: IMAGE_CREDITS_PER_PAGE,
    },
  });
}
