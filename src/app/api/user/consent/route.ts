import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getCreditBalance, grantTrialCreditsIfEligible } from "@/lib/credits";
import { writeAuditLog } from "@/lib/audit";

const ConsentSchema = z.object({
  consentVersion: z.string().min(1).default("2026-12-v1"),
  deviceFingerprint: z.string().optional(),
  acceptedStudentDataAuthority: z.literal(true),
});

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const balance = await getCreditBalance(user.id);
  return NextResponse.json({ user, creditBalance: balance });
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const body = await req.json().catch(() => null);
  const parsed = ConsentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Persetujuan ketentuan layanan dan kewenangan data siswa wajib dicentang." },
      { status: 400 }
    );
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    null;

  await prisma.user.update({
    where: { id: user.id },
    data: {
      consentVersion: parsed.data.consentVersion,
      consentAt: new Date(),
      lastLoginIp: ip ?? undefined,
    },
  });

  const trial = await grantTrialCreditsIfEligible({
    userId: user.id,
    deviceFingerprint: parsed.data.deviceFingerprint,
    ipAddress: ip,
  });

  await writeAuditLog({
    actorId: user.id,
    action: "USER_CONSENT_ACCEPTED",
    entity: "user",
    entityId: user.id,
    meta: {
      consentVersion: parsed.data.consentVersion,
      trialGranted: trial.granted,
    },
  });

  const balance = await getCreditBalance(user.id);

  return NextResponse.json({
    ok: true,
    trial,
    creditBalance: balance,
  });
}
