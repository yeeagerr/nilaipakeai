"use client";

import { useEffect, useState } from "react";
import { Download, FileSpreadsheet, Trash2 } from "lucide-react";
import type { AssessmentDto } from "./types";

export function ExportTab({
  assessment,
  onReload,
}: {
  assessment: AssessmentDto;
  onReload: () => Promise<void>;
}) {
  const [templates, setTemplates] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [purging, setPurging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/export-templates")
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((d) => setTemplates(d.templates ?? []))
      .catch(() => {});
  }, []);

  async function handleSyncSheets() {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/assessments/${assessment.id}/sync/sheets`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal write-back ke Google Sheets.");
        return;
      }
      setNotice(
        `Berhasil menulis ${data.rowsUpdated} baris ke tab "${data.targetTab}" (${data.columnsAdded} kolom baru).`
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handlePurgeNow() {
    if (
      !confirm(
        "Hapus seluruh berkas jawaban siswa (foto/PDF/DOCX) dari penyimpanan sekarang? Rekap skor tetap tersimpan."
      )
    ) {
      return;
    }
    setPurging(true);
    setError(null);
    try {
      const res = await fetch(`/api/assessments/${assessment.id}/purge`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok) {
        setNotice(`${data.purgedCount} berkas berhasil dihapus permanen.`);
        await onReload();
      }
    } finally {
      setPurging(false);
    }
  }

  const tplQuery = selectedTemplateId
    ? `&templateId=${encodeURIComponent(selectedTemplateId)}`
    : "";

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {/* Excel & CSV Export (FR-F1, FR-F2) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-slate-900">
            Ekspor Rekap Nilai (Excel / CSV)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Urutan baris mengikuti data sumber. CSV menggunakan encoding UTF-8 dengan BOM agar Excel Indonesia tidak merusak karakter.
          </p>

          {templates.length > 0 && (
            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Template Kolom Kustom (opsional):
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">Bawaan KoreksiAI</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <a
              href={`/api/assessments/${assessment.id}/export?format=xlsx${tplQuery}`}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              Unduh Excel (.xlsx)
            </a>
            <a
              href={`/api/assessments/${assessment.id}/export?format=csv${tplQuery}`}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Unduh CSV (UTF-8 BOM)
            </a>
          </div>
        </section>

        {/* Write-back Google Sheets (FR-F3) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-slate-900">
            Write-Back ke Google Sheets
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Menambahkan kolom baru (Skor Total, Flag, Feedback) di ujung sheet sumber tanpa menimpa data asli, atau membuat tab <code>KoreksiAI_Hasil</code> sebagai fallback.
          </p>

          <div className="mt-4 text-xs text-slate-600">
            Spreadsheet terhubung:{" "}
            <span className="font-mono font-semibold">
              {assessment.sheetSpreadsheetId || "Belum terhubung"}
            </span>
          </div>

          <button
            type="button"
            disabled={syncing || !assessment.sheetSpreadsheetId}
            onClick={handleSyncSheets}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            {syncing ? "Menulis ke Sheets..." : "Tulis Balik ke Google Sheets"}
          </button>
        </section>
      </div>

      {/* Retention & Purge (FR-H3) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Retensi & Penghapusan Berkas Siswa (UU PDP)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Kebijakan aktif: berkas jawaban dihapus otomatis{" "}
              <strong>{assessment.retentionDays} hari</strong> setelah finalisasi. Rekap nilai tetap tersimpan di dashboard Anda.
            </p>
          </div>
          <button
            type="button"
            disabled={purging}
            onClick={handlePurgeNow}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {purging ? "Menghapus..." : "Hapus Berkas Sekarang"}
          </button>
        </div>
      </section>
    </div>
  );
}
