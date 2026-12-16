import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { deletePrivateObject } from "@/lib/s3";
import { writeAuditLog } from "@/lib/audit";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const data = await prisma.user.findUnique({
    where: { id: user.id },
    include: {
      assessments: {
        include: {
          questions: true,
          submissions: {
            select: {
              id: true,
              studentName: true,
              studentRef: true,
              status: true,
              flag: true,
              totalScore: true,
              maxTotalScore: true,
              overallFeedback: true,
              createdAt: true,
            },
          },
        },
      },
      creditLedger: true,
      payments: true,
    },
  });

  return new NextResponse(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="koreksiai-data-${user.id}.json"`,
    },
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    retentionDaysDefault?: number;
  };

  const validRetention =
    body.retentionDaysDefault && [7, 30, 60].includes(body.retentionDaysDefault)
      ? body.retentionDaysDefault
      : undefined;

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      name: typeof body.name === "string" ? body.name.trim() : undefined,
      retentionDaysDefault: validRetention,
    },
    select: { id: true, name: true, email: true, retentionDaysDefault: true },
  });

  return NextResponse.json({ user: updated });
}

export async function DELETE() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const files = await prisma.submissionFile.findMany({
    where: {
      submission: { assessment: { ownerId: user.id } },
      purgedAt: null,
    },
    select: { storageKey: true, processedKey: true },
  });

  for (const f of files) {
    await deletePrivateObject(f.storageKey).catch(() => {});
    if (f.processedKey) {
      await deletePrivateObject(f.processedKey).catch(() => {});
    }
  }

  await writeAuditLog({
    action: "USER_ACCOUNT_DELETED",
    entity: "user",
    entityId: user.id,
    meta: { email: user.email, purgedFiles: files.length },
  });

  await prisma.user.delete({ where: { id: user.id } });

  return NextResponse.json({
    ok: true,
    message: "Seluruh data akun dan berkas siswa telah dihapus.",
  });
}
