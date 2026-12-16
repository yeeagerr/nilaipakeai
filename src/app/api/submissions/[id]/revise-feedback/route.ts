import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { callAiChatCompletion } from "@/lib/ai";
import { writeAuditLog } from "@/lib/audit";

const ReviseSchema = z.object({
  instruction: z.string().min(2, "Instruksi revisi terlalu singkat.").max(1000),
  itemId: z.string().optional(),
});

/**
 * Revise a student's grading feedback using AI based on teacher's "Request Changes" instruction.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const submission = await prisma.submission.findFirst({
    where: { id, assessment: { ownerId: user.id } },
    include: {
      assessment: {
        select: {
          id: true,
          title: true,
          subject: true,
          level: true,
          status: true,
          feedbackStyle: true,
        },
      },
      itemResults: {
        orderBy: { questionNo: "asc" },
      },
    },
  });

  if (!submission) {
    return NextResponse.json(
      { error: "Jawaban siswa tidak ditemukan." },
      { status: 404 }
    );
  }

  if (submission.assessment.status === "FINALIZED") {
    return NextResponse.json(
      { error: "Penilaian sudah difinalisasi. Buka kembali untuk merevisi feedback." },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = ReviseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Instruksi tidak valid." },
      { status: 400 }
    );
  }

  const targetItems = parsed.data.itemId
    ? submission.itemResults.filter((it) => it.id === parsed.data.itemId)
    : submission.itemResults;

  const promptPayload = {
    assessment: {
      title: submission.assessment.title,
      subject: submission.assessment.subject,
      level: submission.assessment.level,
      feedbackStyle: submission.assessment.feedbackStyle,
    },
    studentName: submission.studentName,
    totalScore: submission.totalScore,
    maxTotalScore: submission.maxTotalScore,
    currentOverallFeedback: submission.overallFeedback ?? "",
    items: targetItems.map((it) => ({
      id: it.id,
      questionNo: it.questionNo,
      score: it.score,
      maxScore: it.maxScore,
      extractedAnswer: it.extractedAnswer,
      currentFeedback: it.feedback,
    })),
    teacherInstruction: parsed.data.instruction,
  };

  try {
    const completion = await callAiChatCompletion({
      route: "grading",
      jsonMode: true,
      temperature: 0.3,
      messages: [
        {
          role: "system",
          content: [
            "Anda adalah asisten koreksi guru. Tugas Anda adalah merevisi teks feedback penilaian siswa sesuai instruksi guru.",
            "Jangan mengubah skor angka kecuali diminta secara eksplisit hanya dalam narasi; pertahankan akurasi fakta terhadap jawaban siswa.",
            'Kembalikan JSON valid dengan format: { "overallFeedback": string, "items": Array<{ "id": string, "feedback": string }> }.',
          ].join(" "),
        },
        {
          role: "user",
          content: JSON.stringify(promptPayload),
        },
      ],
    });

    const parsedJson = JSON.parse(completion.content) as {
      overallFeedback?: string;
      items?: Array<{ id?: string; feedback?: string }>;
    };

    const nextOverall =
      typeof parsedJson.overallFeedback === "string" &&
      parsedJson.overallFeedback.trim()
        ? parsedJson.overallFeedback.trim()
        : submission.overallFeedback ?? "";

    const validIds = new Set(targetItems.map((it) => it.id));
    const itemUpdates = Array.isArray(parsedJson.items)
      ? parsedJson.items.filter(
          (it): it is { id: string; feedback: string } =>
            typeof it.id === "string" &&
            validIds.has(it.id) &&
            typeof it.feedback === "string" &&
            it.feedback.trim().length > 0
        )
      : [];

    await prisma.$transaction(async (tx) => {
      await tx.submission.update({
        where: { id: submission.id },
        data: { overallFeedback: nextOverall },
      });
      for (const upd of itemUpdates) {
        await tx.itemResult.update({
          where: { id: upd.id },
          data: {
            feedback: upd.feedback.trim(),
            reviewStatus: "EDITED",
          },
        });
      }
    });

    await writeAuditLog({
      actorId: user.id,
      action: "AI_FEEDBACK_REVISED",
      entity: "submission",
      entityId: submission.id,
      meta: {
        instruction: parsed.data.instruction,
        updatedItems: itemUpdates.length,
        costIdr: completion.costIdr,
      },
    });

    return NextResponse.json({
      ok: true,
      overallFeedback: nextOverall,
      items: itemUpdates,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal merevisi feedback dengan AI.",
      },
      { status: 500 }
    );
  }
}
