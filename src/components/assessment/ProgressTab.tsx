"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Mail } from "lucide-react";

type ProgressState = {
  assessmentStatus: string;
  total: number;
  completedCount: number;
  percent: number;
  byStatus: Record<string, number>;
  byFlag: { GREEN: number; YELLOW: number; RED: number };
};

export function ProgressTab({
  assessmentId,
  onReadyForReview,
}: {
  assessmentId: string;
  onReadyForReview: () => void;
}) {
  const [progress, setProgress] = useState<ProgressState | null>(null);

  useEffect(() => {
    let active = true;
    async function poll() {
      const res = await fetch(`/api/assessments/${assessmentId}/progress`);
      if (!res.ok || !active) return;
      const data = (await res.json()) as ProgressState;
      setProgress(data);
    }
    void poll();
    const timer = setInterval(() => void poll(), 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [assessmentId]);

  const isDone =
    progress &&
    progress.total > 0 &&
    progress.completedCount >= progress.total;

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
      {isDone ? (
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
      ) : (
        <Loader2 className="mx-auto h-12 w-12 animate-spin text-emerald-600" />
      )}

      <h2 className="mt-4 text-xl font-bold text-slate-900">
        {isDone
          ? "Koreksi Batch Selesai!"
          : "AI Sedang Mengoreksi Jawaban di Latar Belakang"}
      </h2>
      <p className="mt-2 text-xs text-slate-500">
        <Mail className="mr-1 inline h-3.5 w-3.5" />
        Anda boleh menutup halaman ini; kami akan mengirimkan email tautan langsung ke layar Review saat selesai.
      </p>

      {progress && (
        <div className="mt-6 space-y-4">
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="text-sm font-semibold text-slate-800">
            {progress.completedCount} / {progress.total} siswa selesai (
            {progress.percent}%)
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-rose-50 p-3 text-rose-800">
              <div className="font-bold text-lg">{progress.byFlag.RED}</div>
              <div>Merah (Tinjau)</div>
            </div>
            <div className="rounded-xl bg-amber-50 p-3 text-amber-800">
              <div className="font-bold text-lg">{progress.byFlag.YELLOW}</div>
              <div>Kuning (Cek)</div>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3 text-emerald-800">
              <div className="font-bold text-lg">{progress.byFlag.GREEN}</div>
              <div>Hijau (Siap)</div>
            </div>
          </div>

          {isDone && (
            <button
              type="button"
              onClick={onReadyForReview}
              className="mt-4 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Buka Layar Review Split-Screen →
            </button>
          )}
        </div>
      )}
    </div>
  );
}
