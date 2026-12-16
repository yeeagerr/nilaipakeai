import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getGoogleAccessToken, writeBackToGoogleSheet } from "@/lib/google";
import { trackEvent } from "@/lib/analytics";
import { writeAuditLog } from "@/lib/audit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as {
    spreadsheetId?: string;
    sheetName?: string;
  };

  const assessment = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    include: {
      questions: { select: { maxScore: true } },
      submissions: {
        orderBy: [{ sourceRow: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!assessment) {
    return NextResponse.json(
      { error: "Penilaian tidak ditemukan." },
      { status: 404 }
    );
  }

  const spreadsheetId = body.spreadsheetId || assessment.sheetSpreadsheetId;
  const sheetName = body.sheetName || assessment.sheetName || "Form Responses 1";

  if (!spreadsheetId) {
    return NextResponse.json(
      { error: "Penilaian ini tidak terhubung ke Google Spreadsheet sumber." },
      { status: 400 }
    );
  }

  try {
    const accessToken = await getGoogleAccessToken(user.id);
    const maxTotal = assessment.questions.reduce((s, q) => s + q.maxScore, 0);

    const rows = assessment.submissions.map((sub, idx) => ({
      sourceRow: sub.sourceRow ?? idx + 2,
      studentName: sub.studentName,
      studentRef: sub.studentRef,
      totalScore: sub.totalScore ?? 0,
      maxTotalScore: sub.maxTotalScore ?? maxTotal,
      flag: sub.flag,
      overallFeedback: sub.overallFeedback ?? "",
    }));

    const syncResult = await writeBackToGoogleSheet({
      accessToken,
      spreadsheetId,
      sheetName,
      rows,
    });

    await writeAuditLog({
      actorId: user.id,
      action: "GOOGLE_SHEETS_SYNCED",
      entity: "assessment",
      entityId: id,
      meta: { spreadsheetId, ...syncResult },
    });

    await trackEvent({
      userId: user.id,
      assessmentId: id,
      event: "sheets_synced",
      properties: syncResult,
    });

    return NextResponse.json({ ok: true, ...syncResult });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyinkronkan ke Google Sheets.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
