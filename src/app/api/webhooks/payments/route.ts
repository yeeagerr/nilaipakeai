import { NextRequest, NextResponse } from "next/server";
import {
  fulfillPaymentWebhook,
  verifyMidtransSignature,
} from "@/lib/payments";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  // 1. Midtrans webhook format
  if (typeof body.order_id === "string" && typeof body.transaction_status === "string") {
    if (process.env.MIDTRANS_SERVER_KEY) {
      const valid = verifyMidtransSignature({
        orderId: body.order_id,
        statusCode: String(body.status_code ?? ""),
        grossAmount: String(body.gross_amount ?? ""),
        signatureKey: String(body.signature_key ?? ""),
      });
      if (!valid) {
        return NextResponse.json({ error: "Signature tidak valid" }, { status: 403 });
      }
    }

    const txStatus = body.transaction_status;
    const status =
      txStatus === "settlement" || txStatus === "capture"
        ? "PAID"
        : txStatus === "expire"
          ? "EXPIRED"
          : txStatus === "deny" || txStatus === "cancel"
            ? "FAILED"
            : null;

    if (!status) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    await fulfillPaymentWebhook({ gatewayRef: body.order_id, status });
    return NextResponse.json({ ok: true });
  }

  // 2. Xendit invoice webhook format
  if (typeof body.external_id === "string" && typeof body.status === "string") {
    const callbackToken = req.headers.get("x-callback-token");
    if (
      process.env.XENDIT_CALLBACK_TOKEN &&
      callbackToken !== process.env.XENDIT_CALLBACK_TOKEN
    ) {
      return NextResponse.json({ error: "Token callback tidak valid" }, { status: 403 });
    }

    const status =
      body.status === "PAID" || body.status === "SETTLED"
        ? "PAID"
        : body.status === "EXPIRED"
          ? "EXPIRED"
          : "FAILED";

    await fulfillPaymentWebhook({ gatewayRef: body.external_id, status });
    return NextResponse.json({ ok: true });
  }

  // 3. Sandbox confirmation (only when PAYMENT_GATEWAY=sandbox)
  if (
    (process.env.PAYMENT_GATEWAY ?? "sandbox").toLowerCase() === "sandbox" &&
    typeof body.gatewayRef === "string"
  ) {
    const res = await fulfillPaymentWebhook({
      gatewayRef: body.gatewayRef,
      status: "PAID",
    });
    if (!res.found) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, sandbox: true });
  }

  return NextResponse.json({ error: "Payload webhook tidak dikenali" }, { status: 400 });
}
