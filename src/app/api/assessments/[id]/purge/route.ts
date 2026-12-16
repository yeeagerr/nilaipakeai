import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { deletePrivateObject } from "@/lib/s3";
import { writeAuditLog } from "@/lib/audit";

/**
 * FR-H3: Immediate manual purge ("Hapus Sekarang") of uploaded student files.
 */
export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  const assessment = await prisma.assessment.findFirst({
    where: { id, ownerId: user.id },
    include: {
      submissions: {
        include: {
          files: { where: { purgedAt: null } },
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

  let purgedCount = 0;
  for (const sub of assessment.submissions) {
    for (const file of sub.files) {
      await deletePrivateObject(file.storageKey).catch(() => {});
      if (file.processedKey) {
        await deletePrivateObject(file.processedKey).catch(() => {});
      }
      await prisma.submissionFile.update({
        where: { id: file.id },
        data: { purgedAt: new Date() },
      });
      purgedCount += 1;
    }
  }

  await writeAuditLog({
    actorId: user.id,
    action: "MANUAL_PURGE_FILES",
    entity: "assessment",
    entityId: id,
    meta: { purgedCount },
  });

  return NextResponse.json({ ok: true, purgedCount });
}
