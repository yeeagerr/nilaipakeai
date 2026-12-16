"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  Activity,
  Bot,
  CheckCircle2,
  Coins,
  ExternalLink,
  Loader2,
  LogOut,
  Save,
  Shield,
  ShieldAlert,
  Users,
  Zap,
} from "lucide-react";

type AdminTab = "overview" | "ai" | "users";

type AdminOverview = {
  metrics: {
    totalUsers: number;
    totalAssessments: number;
    totalJobs: number;
    failedJobs: number;
    errorRate: number;
    totalRevenueIdr: number;
    totalCogsIdr: number;
    grossMarginPercent: number | null;
  };
  batches: Array<{
    id: string;
    title: string;
    ownerEmail: string;
    status: string;
    submissionCount: number;
    costIdr: number;
  }>;
  users: Array<{
    id: string;
    email: string;
    name: string | null;
    role: string;
    isTrialClaimed: boolean;
    creditBalance: number;
  }>;
  payments: Array<{
    id: string;
    gateway: string;
    gatewayRef: string;
    packageCode: string;
    amountIdr: number;
    credits: number;
    status: string;
    user: { email: string };
  }>;
};

type AiRouteRow = {
  route: "default" | "ocr" | "grading" | "escalation" | "rubric";
  source: "database" | "env" | "unconfigured";
  providerName: string;
  baseUrl: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  model: string;
  inputPriceIdrPer1M: number;
  cachedPriceIdrPer1M: number;
  outputPriceIdrPer1M: number;
};

const ROUTE_META: Record<
  AiRouteRow["route"],
  { title: string; desc: string }
> = {
  default: {
    title: "Default / Fallback Utama",
    desc: "Digunakan otomatis jika rute spesifik di bawah belum diatur.",
  },
  grading: {
    title: "Rute Grading (Penilaian Rubrik)",
    desc: "Model teks cepat & hemat untuk menilai jawaban terhadap rubrik.",
  },
  ocr: {
    title: "Rute OCR (Transkripsi Tulisan Tangan)",
    desc: "Model vision multimodal untuk membaca foto/scan lembar jawaban.",
  },
  rubric: {
    title: "Rute Generate Rubrik",
    desc: "Model untuk menyusun kriteria rubrik otomatis dari soal.",
  },
  escalation: {
    title: "Rute Escalation (Item Kuning)",
    desc: "Opsional: model lebih kuat untuk cek ulang skor perbatasan (maks 1x).",
  },
};

export default function AdminPage() {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [data, setData] = useState<AdminOverview | null>(null);

  // AI settings state
  const [aiRoutes, setAiRoutes] = useState<AiRouteRow[]>([]);
  const [aiLoadError, setAiLoadError] = useState<string | null>(null);
  const [apiKeysDraft, setApiKeysDraft] = useState<Record<string, string>>({});
  const [savingRoute, setSavingRoute] = useState<string | null>(null);
  const [testingRoute, setTestingRoute] = useState<string | null>(null);
  const [aiMessage, setAiMessage] = useState<Record<string, { ok: boolean; text: string }>>({});

  // Credit adjustment state
  const [targetUserId, setTargetUserId] = useState("");
  const [adjustAmount, setAdjustAmount] = useState("50");
  const [adjustReason, setAdjustReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  async function refreshAll() {
    const [ovRes, aiRes] = await Promise.all([
      fetch("/api/admin/overview"),
      fetch("/api/admin/ai-settings"),
    ]);
    if (ovRes.status === 401) {
      router.push("/login");
      return;
    }
    if (ovRes.status === 403) {
      setForbidden(true);
      setLoading(false);
      return;
    }
    const ovJson = await ovRes.json();
    setData(ovJson);
    if (ovJson.users?.[0]?.id) {
      setTargetUserId((prev) => prev || ovJson.users[0].id);
    }
    if (aiRes.ok) {
      const aiJson = await aiRes.json();
      setAiRoutes(aiJson.routes ?? []);
      setAiLoadError(null);
    } else {
      const errJson = await aiRes.json().catch(() => null);
      setAiLoadError(
        errJson?.error ??
          `Gagal memuat pengaturan AI (HTTP ${aiRes.status}). Jika baru memperbarui schema database, restart server dev (npm run dev).`
      );
    }
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/admin/overview"),
      fetch("/api/admin/ai-settings"),
    ])
      .then(async ([ovRes, aiRes]) => {
        if (!active) return;
        if (ovRes.status === 401) {
          router.push("/login");
          return;
        }
        if (ovRes.status === 403) {
          setForbidden(true);
          setLoading(false);
          return;
        }
        const ovJson = await ovRes.json();
        if (!active) return;
        setData(ovJson);
        if (ovJson.users?.[0]?.id) {
          setTargetUserId((prev) => prev || ovJson.users[0].id);
        }
        if (aiRes.ok) {
          const aiJson = await aiRes.json();
          if (active) {
            setAiRoutes(aiJson.routes ?? []);
            setAiLoadError(null);
          }
        } else if (active) {
          const errJson = await aiRes.json().catch(() => null);
          setAiLoadError(
            errJson?.error ??
              `Gagal memuat pengaturan AI (HTTP ${aiRes.status}). Jika baru memperbarui schema database, restart server dev (npm run dev).`
          );
        }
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

  async function handleSaveAiRoute(row: AiRouteRow) {
    setSavingRoute(row.route);
    setAiMessage((prev) => {
      const copy = { ...prev };
      delete copy[row.route];
      return copy;
    });

    try {
      const res = await fetch("/api/admin/ai-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          route: row.route,
          providerName: row.providerName || "9router",
          baseUrl: row.baseUrl,
          apiKey: apiKeysDraft[row.route] || undefined,
          model: row.model,
          inputPriceIdrPer1M: Number(row.inputPriceIdrPer1M),
          cachedPriceIdrPer1M: Number(row.cachedPriceIdrPer1M),
          outputPriceIdrPer1M: Number(row.outputPriceIdrPer1M),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiMessage((prev) => ({
          ...prev,
          [row.route]: { ok: false, text: json.error || "Gagal menyimpan." },
        }));
        return;
      }
      setApiKeysDraft((prev) => ({ ...prev, [row.route]: "" }));
      setAiMessage((prev) => ({
        ...prev,
        [row.route]: {
          ok: true,
          text: `Tersimpan (${json.model} @ ${json.baseUrl})`,
        },
      }));
      await refreshAll();
    } finally {
      setSavingRoute(null);
    }
  }

  async function handleTestAiRoute(row: AiRouteRow) {
    setTestingRoute(row.route);
    setAiMessage((prev) => {
      const copy = { ...prev };
      delete copy[row.route];
      return copy;
    });
    try {
      const res = await fetch("/api/admin/ai-settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          route: row.route,
          baseUrl: row.baseUrl || undefined,
          apiKey: apiKeysDraft[row.route] || undefined,
          model: row.model || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setAiMessage((prev) => ({
          ...prev,
          [row.route]: { ok: false, text: json.error || "Koneksi gagal." },
        }));
        return;
      }
      setAiMessage((prev) => ({
        ...prev,
        [row.route]: {
          ok: true,
          text: `Koneksi OK (${json.latencyMs}ms · model: ${json.model}): "${json.reply}"`,
        },
      }));
    } finally {
      setTestingRoute(null);
    }
  }

  function apply9RouterPreset(route: AiRouteRow["route"]) {
    setAiRoutes((prev) =>
      prev.map((r) =>
        r.route === route
          ? {
              ...r,
              providerName: "9router",
              baseUrl: r.baseUrl || "http://localhost:20128/v1",
              model: r.model || "gpt-4o-mini",
            }
          : r
      )
    );
  }

  async function handleAdjustCredits(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const res = await fetch("/api/admin/credits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: targetUserId,
        amount: Number(adjustAmount),
        reason: adjustReason,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice(json.error || "Gagal menyesuaikan kredit.");
      return;
    }
    setNotice(`Kredit berhasil disesuaikan. Saldo baru: ${json.newBalance}`);
    setAdjustReason("");
    await refreshAll();
  }

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Dedicated SaaS Owner Console Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950 text-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
              <Shield className="h-4 w-4" />
            </span>
            <div>
              <span className="text-sm font-bold tracking-tight">
                KoreksiAI SaaS Owner Console
              </span>
              <span className="ml-2 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                ADMIN
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Mode Guru
            </Link>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/" })}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {loading ? (
          <div className="mt-10 flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat konsol pemilik SaaS...
          </div>
        ) : forbidden ? (
          <div className="mt-6 flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
            <ShieldAlert className="h-5 w-5" />
            <span>
              Akses ditolak. Halaman ini khusus pemilik SaaS (role ADMIN).
            </span>
          </div>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
              {[
                { key: "overview" as const, label: "Ringkasan Bisnis & Job", icon: Activity },
                { key: "ai" as const, label: "Pengaturan AI (9router / Custom)", icon: Bot },
                { key: "users" as const, label: "Pengguna, Kredit & Pembayaran", icon: Users },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                      tab === t.key
                        ? "bg-slate-900 text-white shadow-sm"
                        : "bg-white text-slate-700 hover:bg-slate-200/70"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: SaaS Overview */}
            {tab === "overview" && data && (
              <div className="mt-6 space-y-6">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <div className="text-xs font-medium text-slate-500">
                      Pendapatan Terkonfirmasi
                    </div>
                    <div className="mt-1 text-2xl font-bold text-emerald-700">
                      Rp{data.metrics.totalRevenueIdr.toLocaleString("id-ID")}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Dari {data.payments.filter((p) => p.status === "PAID").length} transaksi lunas
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <div className="text-xs font-medium text-slate-500">
                      Total COGS AI
                    </div>
                    <div className="mt-1 text-2xl font-bold text-slate-900">
                      Rp{data.metrics.totalCogsIdr.toLocaleString("id-ID")}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Margin Kotor:{" "}
                      {data.metrics.grossMarginPercent !== null
                        ? `${data.metrics.grossMarginPercent}% (target ≥60%)`
                        : "Belum ada transaksi berbayar"}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <div className="text-xs font-medium text-slate-500">
                      Pengguna & Penilaian
                    </div>
                    <div className="mt-1 text-2xl font-bold text-slate-900">
                      {data.metrics.totalUsers} guru
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {data.metrics.totalAssessments} penilaian dibuat
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-5">
                    <div className="text-xs font-medium text-slate-500">
                      Antrean Job & Error Rate
                    </div>
                    <div className="mt-1 text-2xl font-bold text-slate-900">
                      {data.metrics.totalJobs} job
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Gagal: {data.metrics.failedJobs} ({data.metrics.errorRate}%)
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h2 className="text-sm font-bold text-slate-900">
                    Biaya AI per Batch (Monitoring COGS)
                  </h2>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-4">Penilaian</th>
                          <th className="py-2 pr-4">Pengajar</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 pr-4">Siswa</th>
                          <th className="py-2">COGS AI (IDR)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.batches.map((b) => (
                          <tr key={b.id} className="border-b border-slate-100">
                            <td className="py-2.5 pr-4 font-medium">{b.title}</td>
                            <td className="py-2.5 pr-4 text-slate-500">{b.ownerEmail}</td>
                            <td className="py-2.5 pr-4 font-mono">{b.status}</td>
                            <td className="py-2.5 pr-4">{b.submissionCount}</td>
                            <td className="py-2.5 font-mono">
                              Rp{b.costIdr.toLocaleString("id-ID")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: AI Provider Settings (9router / Custom OpenAI-Compatible) */}
            {tab === "ai" && (
              <div className="mt-6 space-y-5">
                <div className="rounded-2xl border border-sky-200 bg-sky-50 p-5 text-xs text-sky-900">
                  <div className="font-bold text-sm">
                    Konfigurasi Custom AI Provider (9router / OpenAI-Compatible)
                  </div>
                  <p className="mt-1 leading-relaxed">
                    Semua rute AI (<code>default</code>, <code>grading</code>, <code>ocr</code>, <code>rubric</code>, <code>escalation</code>) mendukung endpoint OpenAI-compatible seperti <strong>9router</strong> (misalnya <code>http://localhost:20128/v1</code> atau URL deployment 9router Anda). API Key dienkripsi AES-256-GCM sebelum disimpan ke database.
                  </p>
                </div>

                {aiLoadError && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
                    <span>{aiLoadError}</span>
                    <button
                      type="button"
                      onClick={() => void refreshAll()}
                      className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      Muat Ulang
                    </button>
                  </div>
                )}

                {!aiLoadError && aiRoutes.length === 0 && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                    Tidak ada rute AI yang dimuat. Klik Muat Ulang atau periksa endpoint <code>/api/admin/ai-settings</code>.
                  </div>
                )}

                {aiRoutes.map((row) => {
                  const meta = ROUTE_META[row.route];
                  const msg = aiMessage[row.route];
                  return (
                    <div
                      key={row.route}
                      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-slate-900">
                              {meta.title}
                            </h3>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                row.source === "database"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : row.source === "env"
                                    ? "bg-sky-100 text-sky-800"
                                    : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {row.source === "database"
                                ? "Aktif (DB)"
                                : row.source === "env"
                                  ? "Dari .env"
                                  : "Belum Diatur"}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {meta.desc}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => apply9RouterPreset(row.route)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Zap className="h-3 w-3 text-amber-500" />
                          Preset 9router
                        </button>
                      </div>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            Nama Provider
                          </label>
                          <input
                            type="text"
                            value={row.providerName}
                            onChange={(e) =>
                              setAiRoutes((prev) =>
                                prev.map((r) =>
                                  r.route === row.route
                                    ? { ...r, providerName: e.target.value }
                                    : r
                                )
                              )
                            }
                            placeholder="9router"
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                          />
                        </div>

                        <div className="lg:col-span-2">
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            Base URL (OpenAI-Compatible)
                          </label>
                          <input
                            type="url"
                            value={row.baseUrl}
                            onChange={(e) =>
                              setAiRoutes((prev) =>
                                prev.map((r) =>
                                  r.route === row.route
                                    ? { ...r, baseUrl: e.target.value }
                                    : r
                                )
                              )
                            }
                            placeholder="http://localhost:20128/v1"
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            Model ID
                          </label>
                          <input
                            type="text"
                            value={row.model}
                            onChange={(e) =>
                              setAiRoutes((prev) =>
                                prev.map((r) =>
                                  r.route === row.route
                                    ? { ...r, model: e.target.value }
                                    : r
                                )
                              )
                            }
                            placeholder="gpt-4o-mini / gemini-2.5-flash"
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                          />
                        </div>
                      </div>

                      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            API Key{" "}
                            {row.hasApiKey && (
                              <span className="font-mono font-normal text-slate-400">
                                ({row.apiKeyMasked})
                              </span>
                            )}
                          </label>
                          <input
                            type="password"
                            value={apiKeysDraft[row.route] ?? ""}
                            onChange={(e) =>
                              setApiKeysDraft((prev) => ({
                                ...prev,
                                [row.route]: e.target.value,
                              }))
                            }
                            placeholder={
                              row.hasApiKey
                                ? "Kosongkan jika tidak diubah"
                                : "Masukkan API Key 9router"
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            Tarif Input (Rp / 1M token)
                          </label>
                          <input
                            type="number"
                            value={row.inputPriceIdrPer1M}
                            onChange={(e) =>
                              setAiRoutes((prev) =>
                                prev.map((r) =>
                                  r.route === row.route
                                    ? {
                                        ...r,
                                        inputPriceIdrPer1M: Number(e.target.value),
                                      }
                                    : r
                                )
                              )
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            Tarif Cached (Rp / 1M token)
                          </label>
                          <input
                            type="number"
                            value={row.cachedPriceIdrPer1M}
                            onChange={(e) =>
                              setAiRoutes((prev) =>
                                prev.map((r) =>
                                  r.route === row.route
                                    ? {
                                        ...r,
                                        cachedPriceIdrPer1M: Number(e.target.value),
                                      }
                                    : r
                                )
                              )
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                            Tarif Output (Rp / 1M token)
                          </label>
                          <input
                            type="number"
                            value={row.outputPriceIdrPer1M}
                            onChange={(e) =>
                              setAiRoutes((prev) =>
                                prev.map((r) =>
                                  r.route === row.route
                                    ? {
                                        ...r,
                                        outputPriceIdrPer1M: Number(e.target.value),
                                      }
                                    : r
                                )
                              )
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                          />
                        </div>
                      </div>

                      {msg && (
                        <div
                          className={`mt-3 rounded-xl px-3 py-2 text-xs font-medium ${
                            msg.ok
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-rose-50 text-rose-800"
                          }`}
                        >
                          {msg.ok && (
                            <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                          )}
                          {msg.text}
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          disabled={testingRoute === row.route}
                          onClick={() => handleTestAiRoute(row)}
                          className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {testingRoute === row.route
                            ? "Menguji..."
                            : "Uji Koneksi"}
                        </button>
                        <button
                          type="button"
                          disabled={savingRoute === row.route}
                          onClick={() => handleSaveAiRoute(row)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingRoute === row.route ? "Menyimpan..." : "Simpan Rute"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB 3: Users, Credits & Payments */}
            {tab === "users" && data && (
              <div className="mt-6 space-y-6">
                <form
                  onSubmit={handleAdjustCredits}
                  className="rounded-2xl border border-slate-200 bg-white p-6"
                >
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Coins className="h-4 w-4 text-emerald-600" />
                    Penyesuaian Kredit Manual (Tercatat di Audit Log)
                  </div>
                  {notice && (
                    <p className="mt-2 text-xs font-medium text-emerald-700">
                      {notice}
                    </p>
                  )}
                  <div className="mt-4 grid gap-3 sm:grid-cols-4">
                    <select
                      value={targetUserId}
                      onChange={(e) => setTargetUserId(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {data.users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.email} ({u.creditBalance} kr)
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      required
                      value={adjustAmount}
                      onChange={(e) => setAdjustAmount(e.target.value)}
                      placeholder="+50 atau -20"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="Alasan penyesuaian wajib diisi"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Terapkan
                    </button>
                  </div>
                </form>

                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h2 className="text-sm font-bold text-slate-900">
                    Daftar Pengguna ({data.users.length})
                  </h2>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-4">Email</th>
                          <th className="py-2 pr-4">Nama</th>
                          <th className="py-2 pr-4">Role</th>
                          <th className="py-2 pr-4">Trial</th>
                          <th className="py-2">Saldo Kredit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.users.map((u) => (
                          <tr key={u.id} className="border-b border-slate-100">
                            <td className="py-2.5 pr-4 font-medium">{u.email}</td>
                            <td className="py-2.5 pr-4 text-slate-600">{u.name || "-"}</td>
                            <td className="py-2.5 pr-4 font-mono">{u.role}</td>
                            <td className="py-2.5 pr-4">
                              {u.isTrialClaimed ? "Sudah" : "Belum"}
                            </td>
                            <td className="py-2.5 font-mono font-semibold">
                              {u.creditBalance.toLocaleString("id-ID")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h2 className="text-sm font-bold text-slate-900">
                    Riwayat Transaksi Pembayaran ({data.payments.length})
                  </h2>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-4">Referensi</th>
                          <th className="py-2 pr-4">Pengguna</th>
                          <th className="py-2 pr-4">Paket</th>
                          <th className="py-2 pr-4">Nominal</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.payments.map((p) => (
                          <tr key={p.id} className="border-b border-slate-100">
                            <td className="py-2.5 pr-4 font-mono">{p.gatewayRef}</td>
                            <td className="py-2.5 pr-4">{p.user.email}</td>
                            <td className="py-2.5 pr-4">
                              {p.packageCode} ({p.credits} kr)
                            </td>
                            <td className="py-2.5 pr-4">
                              Rp{p.amountIdr.toLocaleString("id-ID")}
                            </td>
                            <td className="py-2.5 font-semibold">{p.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
