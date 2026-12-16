import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { CREDIT_PACKAGES, type CreditPackageCode } from "@/lib/credits";
import { sendPaymentInvoiceEmail } from "@/lib/email";
import { trackEvent } from "@/lib/analytics";

export async function createCheckoutSession(params: {
  userId: string;
  userEmail: string;
  userName?: string | null;
  packageCode: CreditPackageCode;
}) {
  const pkg = CREDIT_PACKAGES[params.packageCode];
  if (!pkg) {
    throw new Error("Paket kredit tidak valid.");
  }

  const gateway = (process.env.PAYMENT_GATEWAY ?? "sandbox").toLowerCase();
  const gatewayRef = `KAI-${pkg.code}-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  let checkoutUrl = `${appUrl}/credits?sandboxRef=${gatewayRef}`;

  if (gateway === "midtrans" && process.env.MIDTRANS_SERVER_KEY) {
    const auth = Buffer.from(`${process.env.MIDTRANS_SERVER_KEY}:`).toString(
      "base64"
    );
    const snapBase =
      process.env.MIDTRANS_IS_PRODUCTION === "true"
        ? "https://app.midtrans.com"
        : "https://app.sandbox.midtrans.com";

    const res = await fetch(`${snapBase}/snap/v1/transactions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        transaction_details: {
          order_id: gatewayRef,
          gross_amount: pkg.priceIdr,
        },
        item_details: [
          {
            id: pkg.code,
            price: pkg.priceIdr,
            quantity: 1,
            name: pkg.name,
          },
        ],
        customer_details: {
          first_name: params.userName ?? "Pengajar",
          email: params.userEmail,
        },
        callbacks: {
          finish: `${appUrl}/credits?status=success`,
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Midtrans checkout gagal: ${await res.text()}`);
    }
    const snap = (await res.json()) as { redirect_url: string };
    checkoutUrl = snap.redirect_url;
  } else if (gateway === "xendit" && process.env.XENDIT_SECRET_KEY) {
    const auth = Buffer.from(`${process.env.XENDIT_SECRET_KEY}:`).toString(
      "base64"
    );
    const res = await fetch("https://api.xendit.co/v2/invoices", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        external_id: gatewayRef,
        amount: pkg.priceIdr,
        payer_email: params.userEmail,
        description: `${pkg.name} - ${pkg.credits} kredit KoreksiAI`,
        currency: "IDR",
        success_redirect_url: `${appUrl}/credits?status=success`,
      }),
    });
    if (!res.ok) {
      throw new Error(`Xendit checkout gagal: ${await res.text()}`);
    }
    const invoice = (await res.json()) as { invoice_url: string };
    checkoutUrl = invoice.invoice_url;
  }

  const payment = await prisma.payment.create({
    data: {
      userId: params.userId,
      gateway,
      gatewayRef,
      packageCode: pkg.code,
      credits: pkg.credits,
      amountIdr: pkg.priceIdr,
      status: "PENDING",
      checkoutUrl,
    },
  });

  await trackEvent({
    userId: params.userId,
    event: "checkout_started",
    properties: { packageCode: pkg.code, amountIdr: pkg.priceIdr, gateway },
  });

  return payment;
}

export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
}): boolean {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) return false;
  const expected = crypto
    .createHash("sha512")
    .update(`${params.orderId}${params.statusCode}${params.grossAmount}${serverKey}`)
    .digest("hex");
  return expected === params.signatureKey;
}

/**
 * Idempotent payment settlement: updates Payment status to PAID and appends PURCHASE credit ledger.
 */
export async function fulfillPaymentWebhook(params: {
  gatewayRef: string;
  status: "PAID" | "FAILED" | "EXPIRED";
}) {
  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { gatewayRef: params.gatewayRef },
      include: { user: { select: { email: true, name: true } } },
    });

    if (!payment) {
      return { found: false as const };
    }

    if (payment.status === "PAID") {
      // Idempotent repeat webhook
      return { found: true as const, alreadyProcessed: true, payment };
    }

    if (params.status !== "PAID") {
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data: { status: params.status },
      });
      return { found: true as const, alreadyProcessed: false, payment: { ...updated, user: payment.user } };
    }

    const pkg = CREDIT_PACKAGES[payment.packageCode as CreditPackageCode];
    const validDays = pkg?.validDays ?? 180;
    const expiresAt = new Date(Date.now() + validDays * 24 * 60 * 60 * 1000);

    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: { status: "PAID", paidAt: new Date() },
    });

    await tx.creditLedger.create({
      data: {
        userId: payment.userId,
        type: "PURCHASE",
        amount: payment.credits,
        refId: payment.id,
        idempotencyKey: `payment:${payment.gatewayRef}`,
        description: `Pembelian ${pkg?.name ?? payment.packageCode} (${payment.credits} kredit)`,
        expiresAt,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: payment.userId,
        action: "PAYMENT_SUCCEEDED",
        entity: "payment",
        entityId: payment.id,
        meta: {
          gatewayRef: payment.gatewayRef,
          credits: payment.credits,
          amountIdr: payment.amountIdr,
        },
      },
    });

    return {
      found: true as const,
      alreadyProcessed: false,
      payment: { ...updated, user: payment.user },
    };
  });

  if (result.found && !result.alreadyProcessed && result.payment.status === "PAID") {
    await trackEvent({
      userId: result.payment.userId,
      event: "payment_succeeded",
      properties: {
        packageCode: result.payment.packageCode,
        credits: result.payment.credits,
        amountIdr: result.payment.amountIdr,
      },
    });

    await sendPaymentInvoiceEmail({
      to: result.payment.user.email,
      name: result.payment.user.name,
      packageCode: result.payment.packageCode,
      credits: result.payment.credits,
      amountIdr: result.payment.amountIdr,
      gatewayRef: result.payment.gatewayRef,
    }).catch((err) => {
      console.error("[email] Failed to send invoice email:", err);
    });
  }

  return result;
}
