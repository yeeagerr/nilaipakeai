import { NextResponse } from "next/server";
import {
  forbiddenResponse,
  getAuthenticatedUser,
  isUserAdmin,
  unauthorizedResponse,
} from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

/**
 * FR-H2: Internal admin dashboard metrics (jobs, error rate, AI cost per batch, users, payments).
 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();
  if (!isUserAdmin(user)) return forbiddenResponse();

  const [
    totalUsers,
    totalAssessments,
    jobsSummary,
    recentJobs,
    recentBatches,
    payments,
    paidRevenueAgg,
    cogsAgg,
    usersList,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.assessment.count(),
    prisma.jobRecord.groupBy({
      by: ["status"],
      _count: { id: true },
    }),
    prisma.jobRecord.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      include: {
        assessment: { select: { title: true } },
        submission: { select: { studentName: true } },
      },
    }),
    prisma.assessment.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        owner: { select: { email: true, name: true } },
        submissions: {
          select: {
            id: true,
            status: true,
            flag: true,
            gradingRuns: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { costIdr: true, tokensIn: true, tokensOut: true },
            },
          },
        },
      },
    }),
    prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { user: { select: { email: true, name: true } } },
    }),
    prisma.payment.aggregate({
      where: { status: "PAID" },
      _sum: { amountIdr: true },
    }),
    prisma.gradingRun.aggregate({
      _sum: { costIdr: true },
    }),
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isTrialClaimed: true,
        createdAt: true,
        creditLedger: { select: { amount: true } },
      },
    }),
  ]);

  const totalRevenueIdr = paidRevenueAgg._sum.amountIdr ?? 0;
  const totalCogsIdr = Math.round((cogsAgg._sum.costIdr ?? 0) * 100) / 100;
  const grossMarginPercent =
    totalRevenueIdr > 0
      ? Math.round(((totalRevenueIdr - totalCogsIdr) / totalRevenueIdr) * 1000) / 10
      : null;

  const totalJobs = jobsSummary.reduce((s, j) => s + j._count.id, 0);
  const failedJobs =
    jobsSummary.find((j) => j.status === "FAILED")?._count.id ?? 0;
  const errorRate =
    totalJobs > 0 ? Math.round((failedJobs / totalJobs) * 1000) / 10 : 0;

  const batches = recentBatches.map((b) => {
    const costIdr = b.submissions.reduce(
      (s, sub) => s + (sub.gradingRuns[0]?.costIdr ?? 0),
      0
    );
    return {
      id: b.id,
      title: b.title,
      ownerEmail: b.owner.email,
      status: b.status,
      submissionCount: b.submissions.length,
      costIdr: Math.round(costIdr * 100) / 100,
      createdAt: b.createdAt,
    };
  });

  const users = usersList.map((u) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    isTrialClaimed: u.isTrialClaimed,
    creditBalance: u.creditLedger.reduce((s, l) => s + l.amount, 0),
    createdAt: u.createdAt,
  }));

  return NextResponse.json({
    metrics: {
      totalUsers,
      totalAssessments,
      totalJobs,
      failedJobs,
      errorRate,
      totalRevenueIdr,
      totalCogsIdr,
      grossMarginPercent,
    },
    jobsSummary,
    recentJobs,
    batches,
    payments,
    users,
  });
}
