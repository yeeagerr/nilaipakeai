import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { deletePrivateObject } from "@/lib/s3";

const UpdateAssessmentSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  subject: z.string().min(1).max(100).optional(),
  level: z.string().min(1).max(80).optional(),
  scale: z.enum(["NUMERIC_100", "DESCRIPTIVE"]).optional(),
  passingScore: z.number().min(0).max(100).nullable().optional(),
  feedbackStyle: z.enum(["formal", "ramah"]).optional(),
  feedbackLength: z.enum(["singkat", "sedang"]).optional(),
  retentionDays: z.union([z.literal(7), z.literal(30), z.literal(60)]).optional(),
});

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
      questions: { orderBy: { no: "asc" } },
      rubricVersions: {
        orderBy: { version: "desc" },
        include: {
          criteria: { orderBy: { order: "asc" } },
        },
      },
      rosterEntries: true,
      _count: {
        select: { submissions: true },
      },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  return NextResponse.json({ assessment });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const existing = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateAssessmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Input tidak valid" },
      { status: 400 }
    );
  }

  const updated = await prisma.assessment.update({
    where: { id },
    data: parsed.data,
  });

  return NextResponse.json({ assessment: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const existing = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    include: {
      submissions: {
        include: {
          files: {
            where: { purgedAt: null },
            select: { storageKey: true, processedKey: true },
          },
        },
      },
    },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  for (const sub of existing.submissions) {
    for (const f of sub.files) {
      await deletePrivateObject(f.storageKey).catch(() => {});
      if (f.processedKey) {
        await deletePrivateObject(f.processedKey).catch(() => {});
      }
    }
  }

  await prisma.assessment.delete({ where: { id } });

  return NextResponse.json({ ok: true });
}
