"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Coins, CreditCard, Loader2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";

type CreditPackage = {
  code: "STARTER" | "PLUS" | "PRO";
  name: string;
  priceIdr: number;
  credits: number;
  validDays: number;
  description: string;
};

type LedgerEntry = {
  id: string;
  type: string;
  amount: number;
  description: string | null;
  expiresAt: string | null;
  createdAt: string;
};

type PaymentRow = {
  id: string;
  gateway: string;
  gatewayRef: string;
  packageCode: string;
  credits: number;
  amountIdr: number;
  status: string;
  checkoutUrl: string | null;
  createdAt: string;
};

export default function CreditsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [balance, setBalance] = useState(0);
  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [buyingCode, setBuyingCode] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function loadCredits() {
    try {
      const res = await fetch("/api/credits");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      setBalance(data.balance ?? 0);
      setPackages(data.packages ?? []);
      setLedger(data.ledger ?? []);
      setPayments(data.payments ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/credits")
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        const data = await res.json();
        if (!active) return;
        setBalance(data.balance ?? 0);
        setPackages(data.packages ?? []);
        setLedger(data.ledger ?? []);
        setPayments(data.payments ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleBuy(code: string) {
    setBuyingCode(code);
    setMessage(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageCode: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Gagal membuat transaksi.");
        return;
      }
      const payment = data.payment as PaymentRow;
      if (payment.gateway === "sandbox") {
        setMessage(
          `Transaksi sandbox ${payment.gatewayRef} dibuat. Klik "Konfirmasi Bayar (Sandbox)" pada riwayat transaksi di bawah untuk simulasi webhook.`
        );
        await loadCredits();
      } else if (payment.checkoutUrl) {
        window.location.href = payment.checkoutUrl;
      }
    } finally {
      setBuyingCode(null);
    }
  }

  async function handleSandboxConfirm(gatewayRef: string) {
    const res = await fetch("/api/webhooks/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gatewayRef }),
    });
    if (res.ok) {
      setMessage(`Pembayaran ${gatewayRef} berhasil dikonfirmasi!`);
      await loadCredits();
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar creditBalance={balance} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 sm:flex-row sm:items-center">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Saldo Kredit Aktif
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-slate-900">
                {balance.toLocaleString("id-ID")}
              </span>
              <span className="text-sm text-slate-600">kredit</span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Aturan kredit: 1 kredit = 1 jawaban teks digital (≤ 1.500 kata); 3 kredit = 1 halaman foto/scan tulisan tangan.
            </p>
          </div>
          <Coins className="h-12 w-12 text-emerald-600" />
        </div>

        {message && (
          <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-medium text-sky-900">
            {message}
          </div>
        )}

        <h2 className="mt-8 text-lg font-bold text-slate-900">
          Beli Paket Kredit
        </h2>

        {loading ? (
          <div className="mt-6 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat paket kredit...
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {packages.map((pkg) => (
              <div
                key={pkg.code}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div>
                  <div className="text-base font-bold text-slate-900">
                    {pkg.name}
                  </div>
                  <div className="mt-2 text-2xl font-bold text-emerald-700">
                    Rp{pkg.priceIdr.toLocaleString("id-ID")}
                  </div>
                  <div className="text-xs font-medium text-slate-500">
                    {pkg.credits.toLocaleString("id-ID")} kredit · aktif{" "}
                    {pkg.validDays} hari
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    {pkg.description}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={buyingCode === pkg.code}
                  onClick={() => handleBuy(pkg.code)}
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
                >
                  <CreditCard className="h-4 w-4" />
                  {buyingCode === pkg.code ? "Memproses..." : "Beli Paket"}
                </button>
              </div>
            ))}
          </div>
        )}

        {payments.length > 0 && (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-sm font-bold text-slate-900">
              Riwayat Pembayaran
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4">Referensi</th>
                    <th className="py-2 pr-4">Paket</th>
                    <th className="py-2 pr-4">Nominal</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100">
                      <td className="py-2.5 pr-4 font-mono">{p.gatewayRef}</td>
                      <td className="py-2.5 pr-4">
                        {p.packageCode} ({p.credits} kredit)
                      </td>
                      <td className="py-2.5 pr-4">
                        Rp{p.amountIdr.toLocaleString("id-ID")}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold">{p.status}</td>
                      <td className="py-2.5">
                        {p.status === "PENDING" && p.gateway === "sandbox" && (
                          <button
                            type="button"
                            onClick={() => handleSandboxConfirm(p.gatewayRef)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            Konfirmasi Bayar (Sandbox)
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
          <h3 className="text-sm font-bold text-slate-900">
            Buku Besar Kredit (Append-Only Ledger)
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4">Waktu</th>
                  <th className="py-2 pr-4">Tipe</th>
                  <th className="py-2 pr-4">Perubahan</th>
                  <th className="py-2">Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((l) => (
                  <tr key={l.id} className="border-b border-slate-100">
                    <td className="py-2.5 pr-4 text-slate-500">
                      {new Date(l.createdAt).toLocaleString("id-ID")}
                    </td>
                    <td className="py-2.5 pr-4 font-mono">{l.type}</td>
                    <td
                      className={`py-2.5 pr-4 font-mono font-semibold ${
                        l.amount >= 0 ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {l.amount >= 0 ? `+${l.amount}` : l.amount}
                    </td>
                    <td className="py-2.5 text-slate-700">{l.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
