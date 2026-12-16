import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getCreditBalance } from "@/lib/credits";
import { trackEvent } from "@/lib/analytics";

const CreateAssessmentSchema = z.object({
  title: z.string().min(2, "Judul penilaian minimal 2 karakter").max(160),
  subject: z.string().min(1, "Mata pelajaran wajib diisi").max(100),
  level: z.string().min(1, "Jenjang wajib diisi").max(80),
  scale: z.enum(["NUMERIC_100", "DESCRIPTIVE"]).default("NUMERIC_100"),
  passingScore: z.number().min(0).max(100).nullable().optional(),
  feedbackStyle: z.enum(["formal", "ramah"]).default("ramah"),
  feedbackLength: z.enum(["singkat", "sedang"]).default("sedang"),
  retentionDays: z.union([z.literal(7), z.literal(30), z.literal(60)]).optional(),
});

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const [assessments, creditBalance] = await Promise.all([
    prisma.assessment.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: { questions: true, submissions: true },
        },
        submissions: {
          select: { flag: true, status: true },
        },
      },
    }),
    getCreditBalance(user.id),
  ]);

  const enriched = assessments.map((a) => ({
    id: a.id,
    title: a.title,
    subject: a.subject,
    level: a.level,
    scale: a.scale,
    status: a.status,
    retentionDays: a.retentionDays,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    questionCount: a._count.questions,
    submissionCount: a._count.submissions,
    flagCounts: {
      RED: a.submissions.filter((s) => s.flag === "RED").length,
      YELLOW: a.submissions.filter((s) => s.flag === "YELLOW").length,
      GREEN: a.submissions.filter((s) => s.flag === "GREEN").length,
    },
  }));

  return NextResponse.json({ assessments: enriched, creditBalance });
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const body = await req.json().catch(() => null);
  const parsed = CreateAssessmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Input tidak valid" },
      { status: 400 }
    );
  }

  const assessment = await prisma.assessment.create({
    data: {
      ownerId: user.id,
      title: parsed.data.title.trim(),
      subject: parsed.data.subject.trim(),
      level: parsed.data.level.trim(),
      scale: parsed.data.scale,
      passingScore: parsed.data.passingScore ?? null,
      feedbackStyle: parsed.data.feedbackStyle,
      feedbackLength: parsed.data.feedbackLength,
      retentionDays: parsed.data.retentionDays ?? user.retentionDaysDefault,
      status: "DRAFT",
    },
  });

  await trackEvent({
    userId: user.id,
    assessmentId: assessment.id,
    event: "assessment_created",
    properties: { subject: assessment.subject, level: assessment.level },
  });

  return NextResponse.json({ assessment }, { status: 201 });
}
