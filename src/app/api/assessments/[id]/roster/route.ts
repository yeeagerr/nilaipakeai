import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { fuzzyMatchRoster, parseClassRosterCsv } from "@/lib/documents";

/**
 * FR-C6: Import class roster CSV (nama, NIS/NIM) and match existing submissions.
 */
export async function POST(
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

  const body = (await req.json().catch(() => ({}))) as { csvText?: string };
  if (!body.csvText || typeof body.csvText !== "string") {
    return NextResponse.json(
      { error: "Konten CSV daftar kelas wajib dikirim." },
      { status: 400 }
    );
  }

  const entries = parseClassRosterCsv(body.csvText);
  if (entries.length === 0) {
    return NextResponse.json(
      { error: "Tidak ada data siswa yang terbaca dari CSV." },
      { status: 400 }
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.classRosterEntry.deleteMany({ where: { assessmentId: id } });
    await tx.classRosterEntry.createMany({
      data: entries.map((e) => ({
        assessmentId: id,
        studentName: e.studentName,
        studentRef: e.studentRef,
      })),
    });
  });

  // Re-run fuzzy match on existing submissions
  const submissions = await prisma.submission.findMany({
    where: { assessmentId: id },
  });
  let matchedCount = 0;

  for (const sub of submissions) {
    const match = fuzzyMatchRoster(sub.studentName, sub.studentRef, entries);
    if (match) {
      matchedCount += 1;
      await prisma.submission.update({
        where: { id: sub.id },
        data: {
          studentName: match.entry.studentName,
          studentRef: match.entry.studentRef || sub.studentRef,
          idConfidence: Math.max(sub.idConfidence, match.confidence),
        },
      });
    }
  }

  return NextResponse.json({
    importedCount: entries.length,
    matchedSubmissions: matchedCount,
    entries,
  });
}
