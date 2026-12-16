import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { runRubricGeneration } from "@/lib/pipeline";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const assessment = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    include: { questions: true },
  });
  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }
  if (assessment.questions.length === 0) {
    return NextResponse.json(
      { error: "Simpan minimal 1 soal terlebih dahulu." },
      { status: 400 }
    );
  }

  try {
    const rubric = await runRubricGeneration({
      assessmentId: id,
      userId: user.id,
    });
    const fullRubric = await prisma.rubricVersion.findUnique({
      where: { id: rubric.id },
      include: { criteria: { orderBy: { order: "asc" } } },
    });
    return NextResponse.json({ rubricVersion: fullRubric });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal membuat rubrik otomatis.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
