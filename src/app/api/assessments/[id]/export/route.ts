import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  generateAssessmentCsv,
  generateAssessmentXlsx,
  type ExportColumnTemplate,
} from "@/lib/export";
import { trackEvent } from "@/lib/analytics";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const format =
    req.nextUrl.searchParams.get("format")?.toLowerCase() === "csv"
      ? "csv"
      : "xlsx";
  const templateId = req.nextUrl.searchParams.get("templateId");

  const assessment = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    include: {
      questions: { orderBy: { no: "asc" } },
      submissions: {
        orderBy: [{ sourceRow: "asc" }, { createdAt: "asc" }],
        include: {
          itemResults: { orderBy: { questionNo: "asc" } },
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

  let columns: ExportColumnTemplate[] | undefined;
  if (templateId) {
    const tpl = await prisma.exportTemplate.findFirst({
      where: { id: templateId, userId: user.id },
    });
    if (tpl && Array.isArray(tpl.columns)) {
      columns = tpl.columns as ExportColumnTemplate[];
    }
  }

  const questions = assessment.questions.map((q) => ({
    no: q.no,
    maxScore: q.maxScore,
  }));

  const rows = assessment.submissions.map((sub, idx) => {
    const itemScores: Record<number, number> = {};
    for (const item of sub.itemResults) {
      itemScores[item.questionNo] = item.score;
    }
    return {
      index: idx + 1,
      studentName: sub.studentName,
      studentRef: sub.studentRef,
      status: sub.status,
      flag: sub.flag,
      totalScore: sub.totalScore ?? 0,
      maxTotalScore:
        sub.maxTotalScore ??
        questions.reduce((sum, q) => sum + q.maxScore, 0),
      overallFeedback: sub.overallFeedback ?? "",
      itemScores,
      sourceRow: sub.sourceRow,
    };
  });

  const safeSlug = assessment.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);

  await trackEvent({
    userId: user.id,
    assessmentId: id,
    event: "export_downloaded",
    properties: { format, rowCount: rows.length },
  });

  if (format === "csv") {
    const buffer = generateAssessmentCsv({ questions, rows, columns });
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="koreksiai-${safeSlug || id}.csv"`,
      },
    });
  }

  const buffer = await generateAssessmentXlsx({
    title: assessment.title,
    subject: assessment.subject,
    questions,
    rows,
    columns,
  });

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="koreksiai-${safeSlug || id}.xlsx"`,
    },
  });
}
