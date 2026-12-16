import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  forbiddenResponse,
  getAuthenticatedUser,
  isUserAdmin,
  unauthorizedResponse,
} from "@/lib/auth-helpers";
import { adjustCreditsByAdmin } from "@/lib/credits";

const AdjustSchema = z.object({
  userId: z.string().min(1),
  amount: z.number().int().refine((n) => n !== 0, "Jumlah tidak boleh 0"),
  reason: z.string().min(3, "Alasan penyesuaian wajib dicatat").max(300),
});

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();
  if (!isUserAdmin(user)) return forbiddenResponse();

  const body = await req.json().catch(() => null);
  const parsed = AdjustSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Input tidak valid" },
      { status: 400 }
    );
  }

  try {
    const newBalance = await adjustCreditsByAdmin({
      userId: parsed.data.userId,
      adminId: user.id,
      amount: parsed.data.amount,
      reason: parsed.data.reason.trim(),
    });
    return NextResponse.json({ ok: true, newBalance });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal menyesuaikan kredit.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
