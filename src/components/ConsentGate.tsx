"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

type ConsentGateProps = {
  onAccepted: (newBalance: number) => void;
};

function getClientFingerprint(): string {
  if (typeof window === "undefined") return "ssr";
  const raw = `${navigator.userAgent}|${screen.width}x${screen.height}|${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash << 5) - hash + raw.charCodeAt(i);
    hash |= 0;
  }
  return `fp_${Math.abs(hash).toString(36)}`;
}

export function ConsentGate({ onAccepted }: ConsentGateProps) {
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!checked) {
      setError("Anda harus menyetujui pernyataan di atas untuk melanjutkan.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/user/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consentVersion: "2026-12-v1",
          acceptedStudentDataAuthority: true,
          deviceFingerprint: getClientFingerprint(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan persetujuan.");
        return;
      }
      onAccepted(data.creditBalance ?? 0);
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Persetujuan Privasi & Pemrosesan Data Siswa
            </h2>
            <p className="text-xs text-slate-500">
              Kepatuhan UU Pelindungan Data Pribadi (UU PDP)
            </p>
          </div>
        </div>

        <div className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          <p>
            Sebelum menggunakan KoreksiAI dan mengklaim <strong>150 kredit trial gratis</strong>, mohon konfirmasi hal berikut:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
            <li>
              Anda bertindak sebagai Pengendali Data (guru/institusi) dan berwenang mengunggah jawaban siswa untuk keperluan evaluasi akademik.
            </li>
            <li>
              KoreksiAI bertindak sebagai Prosesor Data. Berkas jawaban siswa tidak digunakan untuk melatih model AI dan akan dihapus otomatis setelah 30 hari pasca-finalisasi (dapat diatur 7/30/60 hari atau dihapus langsung).
            </li>
            <li>
              Nilai AI berstatus <em>usulan</em>; keputusan nilai final tetap berada di tangan pengajar.
            </li>
          </ul>
        </div>

        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          <span className="text-xs leading-relaxed text-slate-700">
            Saya menyetujui{" "}
            <Link href="/terms" className="font-medium text-emerald-700 underline" target="_blank">
              Ketentuan Layanan & DPA
            </Link>{" "}
            serta{" "}
            <Link href="/privacy" className="font-medium text-emerald-700 underline" target="_blank">
              Kebijakan Privasi
            </Link>
            , dan menyatakan berwenang memproses data jawaban siswa yang saya unggah.
          </span>
        </label>

        {error && (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-5 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
        >
          {loading ? "Menyimpan..." : "Setujui & Aktifkan 150 Kredit Trial"}
        </button>
      </form>
    </div>
  );
}
