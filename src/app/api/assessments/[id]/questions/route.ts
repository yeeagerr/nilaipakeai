import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

const QuestionsPayloadSchema = z.object({
  questions: z
    .array(
      z.object({
        no: z.number().int().positive(),
        text: z.string().min(1, "Teks soal tidak boleh kosong"),
        idealAnswer: z.string().default(""),
        maxScore: z.number().positive("Bobot soal harus lebih dari 0"),
      })
    )
    .min(1, "Minimal harus ada 1 soal"),
});

export async function PUT(
  req: NextRequest,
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

  const body = await req.json().catch(() => null);
  const parsed = QuestionsPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data soal tidak valid" },
      { status: 400 }
    );
  }

  // Ensure unique question numbers
  const seen = new Set<number>();
  for (const q of parsed.data.questions) {
    if (seen.has(q.no)) {
      return NextResponse.json(
        { error: `Nomor soal ${q.no} duplikat.` },
        { status: 400 }
      );
    }
    seen.add(q.no);
  }

  const saved = await prisma.$transaction(async (tx) => {
    const existing = await tx.question.findMany({
      where: { assessmentId: id },
    });
    const incomingNos = new Set(parsed.data.questions.map((q) => q.no));

    // Delete removed questions
    for (const ex of existing) {
      if (!incomingNos.has(ex.no)) {
        await tx.question.delete({ where: { id: ex.id } });
      }
    }

    const out = [];
    for (const q of parsed.data.questions) {
      const upserted = await tx.question.upsert({
        where: { assessmentId_no: { assessmentId: id, no: q.no } },
        update: {
          text: q.text.trim(),
          idealAnswer: q.idealAnswer.trim(),
          maxScore: q.maxScore,
        },
        create: {
          assessmentId: id,
          no: q.no,
          text: q.text.trim(),
          idealAnswer: q.idealAnswer.trim(),
          maxScore: q.maxScore,
        },
      });
      out.push(upserted);
    }
    return out;
  });

  return NextResponse.json({ questions: saved });
}
