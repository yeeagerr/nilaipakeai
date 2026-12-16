import { prisma } from "@/lib/prisma";

export const TRIAL_CREDITS = 150;
export const TRIAL_VALID_DAYS = 30;
export const DIGITAL_WORDS_PER_CREDIT = 1500;
export const IMAGE_CREDITS_PER_PAGE = 3;

export type CreditPackageCode = "STARTER" | "PLUS" | "PRO";

export const CREDIT_PACKAGES: Record<
  CreditPackageCode,
  {
    code: CreditPackageCode;
    name: string;
    priceIdr: number;
    credits: number;
    validDays: number;
    description: string;
    isSubscription: boolean;
  }
> = {
  STARTER: {
    code: "STARTER",
    name: "Kredit Starter",
    priceIdr: 79_000,
    credits: 300,
    validDays: 180,
    description: "300 kredit aktif 6 bulan (~300 jawaban digital atau ~100 halaman foto)",
    isSubscription: false,
  },
  PLUS: {
    code: "PLUS",
    name: "Kredit Plus",
    priceIdr: 199_000,
    credits: 900,
    validDays: 180,
    description: "900 kredit aktif 6 bulan (~Rp221/kredit, hemat untuk UTS/UAS)",
    isSubscription: false,
  },
  PRO: {
    code: "PRO",
    name: "Pro / Bimbel",
    priceIdr: 399_000,
    credits: 2500,
    validDays: 30,
    description: "2.500 kredit/bulan, rollover 1 bulan, prioritas antrean & template ekspor",
    isSubscription: true,
  },
};

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * FR-G1:
 * - Digital text answer (<= 1,500 words) = 1 credit; excess counted by multiples of 1,500 words.
 * - Photo/scan page = 3 credits per page.
 */
export function estimateSubmissionCredits(params: {
  source: "PDF" | "DOCX" | "IMAGE" | "SHEET";
  wordCount?: number;
  pageCount?: number;
  isScannedPdf?: boolean;
}): number {
  if (params.source === "IMAGE" || params.isScannedPdf) {
    const pages = Math.max(1, params.pageCount ?? 1);
    return pages * IMAGE_CREDITS_PER_PAGE;
  }
  const words = Math.max(0, params.wordCount ?? 0);
  return Math.max(1, Math.ceil(Math.max(1, words) / DIGITAL_WORDS_PER_CREDIT));
}

export async function getCreditBalance(userId: string): Promise<number> {
  const now = new Date();
  const entries = await prisma.creditLedger.findMany({
    where: {
      userId,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: { amount: true },
  });
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  return Math.max(0, total);
}

/**
 * FR-A3 & FR-G5: Grant 150 free trial credits (30 days) once per verified account,
 * blocked if same deviceFingerprint already claimed trial.
 */
export async function grantTrialCreditsIfEligible(params: {
  userId: string;
  deviceFingerprint?: string | null;
  ipAddress?: string | null;
}): Promise<{ granted: boolean; reason?: string; credits: number }> {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: params.userId },
      select: { id: true, isTrialClaimed: true },
    });

    if (!user) {
      return { granted: false, reason: "Pengguna tidak ditemukan", credits: 0 };
    }
    if (user.isTrialClaimed) {
      return { granted: false, reason: "Trial sudah pernah diklaim", credits: 0 };
    }

    if (params.deviceFingerprint) {
      const existingSameDevice = await tx.user.findFirst({
        where: {
          id: { not: params.userId },
          deviceFingerprint: params.deviceFingerprint,
          isTrialClaimed: true,
        },
        select: { id: true },
      });
      if (existingSameDevice) {
        return {
          granted: false,
          reason: "Perangkat ini sudah pernah menerima kuota trial",
          credits: 0,
        };
      }
    }

    const expiresAt = new Date(
      Date.now() + TRIAL_VALID_DAYS * 24 * 60 * 60 * 1000
    );

    await tx.creditLedger.create({
      data: {
        userId: params.userId,
        type: "TRIAL",
        amount: TRIAL_CREDITS,
        description: `Kuota trial gratis ${TRIAL_CREDITS} kredit (berlaku ${TRIAL_VALID_DAYS} hari)`,
        idempotencyKey: `trial:${params.userId}`,
        expiresAt,
      },
    });

    await tx.user.update({
      where: { id: params.userId },
      data: {
        isTrialClaimed: true,
        deviceFingerprint: params.deviceFingerprint ?? undefined,
        lastLoginIp: params.ipAddress ?? undefined,
      },
    });

    return { granted: true, credits: TRIAL_CREDITS };
  });
}

export async function reserveCredits(params: {
  userId: string;
  amount: number;
  refId: string;
  idempotencyKey: string;
  description?: string;
}): Promise<{ ok: true; balanceAfter: number } | { ok: false; balance: number }> {
  if (params.amount <= 0) {
    const balance = await getCreditBalance(params.userId);
    return { ok: true, balanceAfter: balance };
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.creditLedger.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });

    const now = new Date();
    const entries = await tx.creditLedger.findMany({
      where: {
        userId: params.userId,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { amount: true },
    });
    const balance = Math.max(
      0,
      entries.reduce((sum, e) => sum + e.amount, 0)
    );

    if (existing) {
      return { ok: true, balanceAfter: balance };
    }

    if (balance < params.amount) {
      return { ok: false, balance };
    }

    await tx.creditLedger.create({
      data: {
        userId: params.userId,
        type: "RESERVE",
        amount: -params.amount,
        refId: params.refId,
        idempotencyKey: params.idempotencyKey,
        description:
          params.description ?? `Reservasi kredit untuk batch ${params.refId}`,
      },
    });

    return { ok: true, balanceAfter: balance - params.amount };
  });
}

export async function refundCredits(params: {
  userId: string;
  amount: number;
  refId: string;
  idempotencyKey: string;
  description?: string;
}): Promise<void> {
  if (params.amount <= 0) return;

  await prisma.$transaction(async (tx) => {
    const existing = await tx.creditLedger.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });
    if (existing) return;

    await tx.creditLedger.create({
      data: {
        userId: params.userId,
        type: "REFUND",
        amount: params.amount,
        refId: params.refId,
        idempotencyKey: params.idempotencyKey,
        description:
          params.description ?? `Refund otomatis untuk kegagalan sistem (${params.refId})`,
      },
    });
  });
}

export async function adjustCreditsByAdmin(params: {
  userId: string;
  adminId: string;
  amount: number;
  reason: string;
}): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const entries = await tx.creditLedger.findMany({
      where: {
        userId: params.userId,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { amount: true },
    });
    const current = Math.max(
      0,
      entries.reduce((sum, e) => sum + e.amount, 0)
    );

    if (current + params.amount < 0) {
      throw new Error("Penyesuaian akan menyebabkan saldo kredit negatif.");
    }

    await tx.creditLedger.create({
      data: {
        userId: params.userId,
        type: "ADJUST",
        amount: params.amount,
        refId: params.adminId,
        description: `Penyesuaian admin: ${params.reason}`,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.adminId,
        action: "CREDIT_ADJUST",
        entity: "user",
        entityId: params.userId,
        meta: { amount: params.amount, reason: params.reason },
      },
    });

    return current + params.amount;
  });
}
