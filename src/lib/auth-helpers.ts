import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function getAuthenticatedUser() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      consentVersion: true,
      consentAt: true,
      isTrialClaimed: true,
      retentionDaysDefault: true,
    },
  });
  return user;
}

export function unauthorizedResponse() {
  return NextResponse.json(
    { error: "Silakan masuk terlebih dahulu." },
    { status: 401 }
  );
}

export function forbiddenResponse(message = "Anda tidak memiliki akses.") {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function isUserAdmin(user: { role: string; email: string }): boolean {
  if (user.role === "ADMIN") return true;
  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return adminEmails.includes(user.email.toLowerCase());
}
