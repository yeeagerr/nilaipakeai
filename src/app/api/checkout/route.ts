import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { createCheckoutSession } from "@/lib/payments";
import type { CreditPackageCode } from "@/lib/credits";

const CheckoutSchema = z.object({
  packageCode: z.enum(["STARTER", "PLUS", "PRO"]),
});

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const body = await req.json().catch(() => null);
  const parsed = CheckoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Pilih paket kredit yang valid." },
      { status: 400 }
    );
  }

  try {
    const payment = await createCheckoutSession({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      packageCode: parsed.data.packageCode as CreditPackageCode,
    });
    return NextResponse.json({ payment });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat transaksi pembayaran.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
