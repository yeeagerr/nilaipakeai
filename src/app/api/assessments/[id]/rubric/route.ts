import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

const SaveRubricSchema = z.object({
  questions: z.array(
    z.object({
      questionId: z.string(),
      criteria: z
        .array(
          z.object({
            name: z.string().min(1, "Nama kriteria wajib diisi"),
            description: z.string().default(""),
            maxPoints: z.number().positive("Poin kriteria harus > 0"),
          })
        )
        .min(1, "Setiap soal minimal punya 1 kriteria"),
    })
  ),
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
    include: {
      questions: true,
      rubricVersions: { orderBy: { version: "desc" }, take: 1 },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = SaveRubricSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Format rubrik tidak valid" },
      { status: 400 }
    );
  }

  // Validate total criteria points == question.maxScore (FR-B3)
  const qMap = new Map(assessment.questions.map((q) => [q.id, q]));
  for (const item of parsed.data.questions) {
    const q = qMap.get(item.questionId);
    if (!q) {
      return NextResponse.json(
        { error: `Soal ${item.questionId} tidak ditemukan.` },
        { status: 400 }
      );
    }
    const sum = item.criteria.reduce((s, c) => s + c.maxPoints, 0);
    if (Math.abs(sum - q.maxScore) > 0.05) {
      return NextResponse.json(
        {
          error: `Total bobot kriteria Soal ${q.no} (${sum}) harus sama dengan skor maksimal soal (${q.maxScore}).`,
        },
        { status: 400 }
      );
    }
  }

  // FR-B5: If current rubric is APPROVED, create a new DRAFT version instead of overwriting locked version
  const latest = assessment.rubricVersions[0];

  const savedRubric = await prisma.$transaction(async (tx) => {
    let targetRubricId: string;
    let createdNewVersion = false;

    if (!latest || latest.status === "APPROVED") {
      const nextVer = (latest?.version ?? 0) + 1;
      const created = await tx.rubricVersion.create({
        data: {
          assessmentId: id,
          version: nextVer,
          status: "DRAFT",
        },
      });
      targetRubricId = created.id;
      createdNewVersion = Boolean(latest);
    } else {
      targetRubricId = latest.id;
      await tx.criterion.deleteMany({
        where: { rubricVersionId: targetRubricId },
      });
    }

    for (const item of parsed.data.questions) {
      for (let i = 0; i < item.criteria.length; i++) {
        const c = item.criteria[i];
        await tx.criterion.create({
          data: {
            rubricVersionId: targetRubricId,
            questionId: item.questionId,
            name: c.name.trim(),
            description: c.description.trim(),
            maxPoints: c.maxPoints,
            order: i,
          },
        });
      }
    }

    await tx.assessment.update({
      where: { id },
      data: {
        rubricVersionId: targetRubricId,
        status: createdNewVersion ? "DRAFT" : assessment.status,
      },
    });

    return tx.rubricVersion.findUnique({
      where: { id: targetRubricId },
      include: { criteria: { orderBy: { order: "asc" } } },
    });
  });

  return NextResponse.json({ rubricVersion: savedRubric });
}
