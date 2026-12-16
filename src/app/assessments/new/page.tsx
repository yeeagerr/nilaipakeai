"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Navbar } from "@/components/Navbar";

export default function NewAssessmentPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState("SMA / MA");
  const [scale, setScale] = useState<"NUMERIC_100" | "DESCRIPTIVE">("NUMERIC_100");
  const [passingScore, setPassingScore] = useState("75");
  const [feedbackStyle, setFeedbackStyle] = useState<"ramah" | "formal">("ramah");
  const [feedbackLength, setFeedbackLength] = useState<"singkat" | "sedang">("sedang");
  const [retentionDays, setRetentionDays] = useState<7 | 30 | 60>(30);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          subject,
          level,
          scale,
          passingScore: passingScore.trim() ? Number(passingScore) : null,
          feedbackStyle,
          feedbackLength,
          retentionDays,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal membuat penilaian.");
        return;
      }
      router.push(`/assessments/${data.assessment.id}`);
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Dashboard
        </Link>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Buat Penilaian Baru
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Atur metadata penilaian sebelum menyusun soal dan rubrik.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Judul Penilaian
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: UTS Biologi Kelas XI IPA 2"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Mata Pelajaran / Mata Kuliah
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Contoh: Biologi / Pengantar Hukum"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Jenjang
                </label>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="SD / MI">SD / MI</option>
                  <option value="SMP / MTs">SMP / MTs</option>
                  <option value="SMA / MA">SMA / MA</option>
                  <option value="SMK">SMK</option>
                  <option value="Perguruan Tinggi (S1/D3)">
                    Perguruan Tinggi (S1/D3)
                  </option>
                  <option value="Bimbel / Tryout">Bimbel / Tryout</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Skala Penilaian
                </label>
                <select
                  value={scale}
                  onChange={(e) =>
                    setScale(e.target.value as "NUMERIC_100" | "DESCRIPTIVE")
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="NUMERIC_100">Numerik (0–100)</option>
                  <option value="DESCRIPTIVE">Deskriptif + Skor</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  KKM / Batas Lulus (opsional, untuk Flag Kuning ±3 poin)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={passingScore}
                  onChange={(e) => setPassingScore(e.target.value)}
                  placeholder="75"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Gaya Feedback
                </label>
                <select
                  value={feedbackStyle}
                  onChange={(e) =>
                    setFeedbackStyle(e.target.value as "ramah" | "formal")
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="ramah">Ramah & Suportif</option>
                  <option value="formal">Formal Akademik</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Panjang Feedback
                </label>
                <select
                  value={feedbackLength}
                  onChange={(e) =>
                    setFeedbackLength(e.target.value as "singkat" | "sedang")
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="singkat">Singkat (1–2 kalimat)</option>
                  <option value="sedang">Sedang (2–3 kalimat)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Auto-Purge Berkas
                </label>
                <select
                  value={retentionDays}
                  onChange={(e) =>
                    setRetentionDays(Number(e.target.value) as 7 | 30 | 60)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  <option value={7}>7 hari pasca-final</option>
                  <option value={30}>30 hari (Default)</option>
                  <option value={60}>60 hari pasca-final</option>
                </select>
              </div>
            </div>

            {error && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </p>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Lanjut ke Soal & Rubrik"}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
