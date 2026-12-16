"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  FileSpreadsheet,
  Play,
  Upload,
  Users,
} from "lucide-react";
import type { AssessmentDto, SubmissionDto } from "./types";

type EstimateDto = {
  totalSubmissions: number;
  pendingCount: number;
  digitalCount: number;
  imageCount: number;
  lowQualityCount: number;
  estimatedCredits: number;
  creditBalance: number;
  sufficientCredits: boolean;
  rules: {
    digitalWordsPerCredit: number;
    imageCreditsPerPage: number;
  };
};

export function IntakeTab({
  assessment,
  onReload,
  onStartedGrading,
}: {
  assessment: AssessmentDto;
  onReload: () => Promise<void>;
  onStartedGrading: () => void;
}) {
  const [submissions, setSubmissions] = useState<SubmissionDto[]>([]);
  const [estimate, setEstimate] = useState<EstimateDto | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);

  // Google Sheets import state
  const [spreadsheetId, setSpreadsheetId] = useState(
    assessment.sheetSpreadsheetId ?? ""
  );
  const [sheetPreview, setSheetPreview] = useState<{
    spreadsheetTitle: string;
    sheetName: string;
    headers: string[];
    rowCount: number;
    mapping: {
      nameColumnIndex: number;
      refColumnIndex: number | null;
      questionColumns: Array<{ questionNo: number; columnIndex: number }>;
    };
  } | null>(null);

  // Roster CSV state
  const [rosterCsv, setRosterCsv] = useState("");
  const [confirmedEstimate, setConfirmedEstimate] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refreshIntakeData() {
    const [subRes, estRes] = await Promise.all([
      fetch(`/api/assessments/${assessment.id}/submissions`),
      fetch(`/api/assessments/${assessment.id}/estimate`),
    ]);
    if (subRes.ok) {
      const sData = await subRes.json();
      setSubmissions(sData.submissions ?? []);
    }
    if (estRes.ok) {
      setEstimate(await estRes.json());
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/assessments/${assessment.id}/submissions`),
      fetch(`/api/assessments/${assessment.id}/estimate`),
    ])
      .then(async ([subRes, estRes]) => {
        if (!active) return;
        if (subRes.ok) {
          const sData = await subRes.json();
          if (active) setSubmissions(sData.submissions ?? []);
        }
        if (estRes.ok) {
          const eData = await estRes.json();
          if (active) setEstimate(eData);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [assessment.id]);

  async function handleFileUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    setUploadProgress(`Mengunggah ${files.length} berkas...`);

    try {
      const formData = new FormData();
      for (let i = 0; i < files.length; i++) {
        formData.append("files", files[i]);
      }

      const res = await fetch(
        `/api/assessments/${assessment.id}/uploads/complete`,
        {
          method: "POST",
          body: formData,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengunggah berkas.");
        return;
      }
      setNotice(
        `${data.submissions?.length ?? 0} siswa berhasil diproses ke pratinjau.`
      );
      await Promise.all([refreshIntakeData(), onReload()]);
    } catch {
      setError("Terjadi kesalahan saat mengunggah berkas.");
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  async function handlePreviewSheet() {
    if (!spreadsheetId.trim()) return;
    setError(null);
    setNotice(null);
    // Accept full Google Sheets URL or raw ID
    const match = spreadsheetId.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const idClean = match?.[1] ?? spreadsheetId.trim();
    setSpreadsheetId(idClean);

    const res = await fetch(`/api/assessments/${assessment.id}/import/sheets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spreadsheetId: idClean, mode: "preview" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Gagal membaca Google Sheet.");
      return;
    }
    setSheetPreview(data);
  }

  async function handleImportSheet() {
    if (!sheetPreview) return;
    setError(null);
    const res = await fetch(`/api/assessments/${assessment.id}/import/sheets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        spreadsheetId,
        sheetName: sheetPreview.sheetName,
        mode: "import",
        mapping: sheetPreview.mapping,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Gagal mengimpor baris sheet.");
      return;
    }
    setNotice(`${data.importedCount} baris jawaban siswa berhasil diimpor.`);
    setSheetPreview(null);
    await Promise.all([refreshIntakeData(), onReload()]);
  }

  async function handleImportRoster() {
    if (!rosterCsv.trim()) return;
    setError(null);
    const res = await fetch(`/api/assessments/${assessment.id}/roster`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csvText: rosterCsv }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Gagal mengimpor daftar kelas.");
      return;
    }
    setNotice(
      `Daftar kelas (${data.importedCount} siswa) disimpan; ${data.matchedSubmissions} berkas cocok.`
    );
    await refreshIntakeData();
  }

  async function handleStartGrading() {
    if (!confirmedEstimate) {
      setError("Centang konfirmasi pemakaian kredit terlebih dahulu.");
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const res = await fetch(`/api/assessments/${assessment.id}/grade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal memulai proses koreksi.");
        return;
      }
      await onReload();
      onStartedGrading();
    } finally {
      setStarting(false);
    }
  }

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

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Path 1 & 2: File Upload PDF/DOCX + Handwritten Images */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Unggah Massal PDF / DOCX / Foto
            </h2>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
              Tulisan Tangan: Beta
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Maks 10 MB/gambar, 25 MB/PDF, 10 halaman/siswa, 200 siswa/batch. Penamaan file disarankan:{" "}
            <code>NIS_NamaSiswa_hal1.jpg</code> agar otomatis terkelompok.
          </p>

          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center transition hover:border-emerald-400 hover:bg-emerald-50/40">
            <Upload className="h-8 w-8 text-slate-400" />
            <span className="mt-2 text-xs font-semibold text-slate-800">
              {uploading
                ? uploadProgress
                : "Klik atau seret berkas PDF, DOCX, JPG, PNG, HEIC ke sini"}
            </span>
            <span className="mt-1 text-[11px] text-slate-500">
              Teks digital = 1 kredit/≤1.500 kata · Foto/Scan = 3 kredit/halaman
            </span>
            <input
              type="file"
              multiple
              accept=".pdf,.docx,.jpg,.jpeg,.png,.heic,.webp"
              disabled={uploading}
              onChange={(e) => handleFileUpload(e.target.files)}
              className="hidden"
            />
          </label>
        </section>

        {/* Path 3: Google Sheets Import */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Impor dari Google Sheets (Google Forms)
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Tempel URL atau ID Google Spreadsheet hasil Google Forms. Pastikan akun Google sudah terhubung di{" "}
            <Link href="/settings" className="font-semibold text-emerald-700 underline">
              Pengaturan
            </Link>
            .
          </p>

          <div className="mt-4 flex gap-2">
            <input
              type="text"
              value={spreadsheetId}
              onChange={(e) => setSpreadsheetId(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={handlePreviewSheet}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Pratinjau
            </button>
          </div>

          {sheetPreview && (
            <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="font-semibold text-slate-900">
                {sheetPreview.spreadsheetTitle} — Tab: {sheetPreview.sheetName} (
                {sheetPreview.rowCount} baris)
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <label>
                  Kolom Nama Siswa:
                  <select
                    value={sheetPreview.mapping.nameColumnIndex}
                    onChange={(e) =>
                      setSheetPreview({
                        ...sheetPreview,
                        mapping: {
                          ...sheetPreview.mapping,
                          nameColumnIndex: Number(e.target.value),
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1"
                  >
                    {sheetPreview.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Kolom ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Kolom NIS/NIM (opsional):
                  <select
                    value={sheetPreview.mapping.refColumnIndex ?? -1}
                    onChange={(e) =>
                      setSheetPreview({
                        ...sheetPreview,
                        mapping: {
                          ...sheetPreview.mapping,
                          refColumnIndex:
                            Number(e.target.value) >= 0
                              ? Number(e.target.value)
                              : null,
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1"
                  >
                    <option value={-1}>-- Tidak ada --</option>
                    {sheetPreview.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Kolom ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-1.5">
                <div className="font-medium text-slate-700">
                  Pemetaan Kolom Jawaban per Soal:
                </div>
                {assessment.questions.map((q) => {
                  const mapped = sheetPreview.mapping.questionColumns.find(
                    (qc) => qc.questionNo === q.no
                  );
                  return (
                    <div key={q.no} className="flex items-center gap-2">
                      <span className="w-16 font-semibold">Soal {q.no}:</span>
                      <select
                        value={mapped?.columnIndex ?? -1}
                        onChange={(e) => {
                          const colIdx = Number(e.target.value);
                          const others =
                            sheetPreview.mapping.questionColumns.filter(
                              (qc) => qc.questionNo !== q.no
                            );
                          if (colIdx >= 0) {
                            others.push({
                              questionNo: q.no,
                              columnIndex: colIdx,
                            });
                          }
                          setSheetPreview({
                            ...sheetPreview,
                            mapping: {
                              ...sheetPreview.mapping,
                              questionColumns: others,
                            },
                          });
                        }}
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1"
                      >
                        <option value={-1}>-- Pilih kolom --</option>
                        {sheetPreview.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h || `Kolom ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleImportSheet}
                className="w-full rounded-xl bg-emerald-600 py-2 font-semibold text-white hover:bg-emerald-700"
              >
                Impor {sheetPreview.rowCount} Jawaban Siswa
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Optional Class Roster CSV (FR-C6) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Opsional: Impor Daftar Kelas CSV (untuk Pencocokan Nama/NIS Otomatis)
          </h3>
        </div>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <textarea
            rows={2}
            value={rosterCsv}
            onChange={(e) => setRosterCsv(e.target.value)}
            placeholder={"nama,nis\nAlya Putri,2024001\nBima Pratama,2024002"}
            className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            onClick={handleImportRoster}
            className="shrink-0 self-end rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Simpan & Cocokkan ({assessment.rosterEntries.length} terdaftar)
          </button>
        </div>
      </section>

      {/* Preview & Credit Estimation (FR-D1 & FR-G1) */}
      {estimate && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h3 className="text-base font-bold text-slate-900">
            Pratinjau Batch & Estimasi Kredit
          </h3>

          <div className="mt-4 grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Siap Dikoreksi</div>
              <div className="text-lg font-bold text-slate-900">
                {estimate.pendingCount} siswa
              </div>
              <div className="text-[11px] text-slate-500">
                {estimate.digitalCount} digital · {estimate.imageCount} foto
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Estimasi Biaya</div>
              <div className="text-lg font-bold text-emerald-700">
                {estimate.estimatedCredits} kredit
              </div>
              <div className="text-[11px] text-slate-500">
                Digital 1 kr/1.500 kata · Foto 3 kr/hal
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Saldo Anda</div>
              <div
                className={`text-lg font-bold ${
                  estimate.sufficientCredits
                    ? "text-slate-900"
                    : "text-rose-700"
                }`}
              >
                {estimate.creditBalance} kredit
              </div>
              {!estimate.sufficientCredits && (
                <Link
                  href="/credits"
                  className="text-[11px] font-semibold text-emerald-700 underline"
                >
                  Top up kredit →
                </Link>
              )}
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Peringatan Foto</div>
              <div className="flex items-center gap-1.5 text-lg font-bold text-amber-700">
                {estimate.lowQualityCount > 0 && (
                  <AlertTriangle className="h-4 w-4" />
                )}
                {estimate.lowQualityCount} buram/gelap
              </div>
              <div className="text-[11px] text-slate-500">
                Foto kualitas &lt;45% ditandai Merah tanpa potong biaya OCR
              </div>
            </div>
          </div>

          {submissions.length > 0 && (
            <div className="mt-4 max-h-56 overflow-y-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Nama Siswa</th>
                    <th className="px-3 py-2">NIS/NIM</th>
                    <th className="px-3 py-2">Sumber</th>
                    <th className="px-3 py-2">Kualitas</th>
                    <th className="px-3 py-2">Kredit</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((s) => (
                    <tr key={s.id} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-medium">
                        {s.studentName || (
                          <span className="text-rose-600">Belum teridentifikasi</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-600">
                        {s.studentRef || "-"}
                      </td>
                      <td className="px-3 py-2">{s.source}</td>
                      <td className="px-3 py-2">
                        {s.imageQuality !== null
                          ? `${Math.round(s.imageQuality * 100)}%`
                          : "Teks"}
                      </td>
                      <td className="px-3 py-2 font-mono">{s.creditCost}</td>
                      <td className="px-3 py-2 font-mono">{s.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {estimate.pendingCount > 0 && (
            <div className="mt-5 flex flex-col items-start justify-between gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={confirmedEstimate}
                  onChange={(e) => setConfirmedEstimate(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                <span>
                  Saya menyetujui reservasi{" "}
                  <strong>{estimate.estimatedCredits} kredit</strong> untuk
                  memproses {estimate.pendingCount} siswa.
                </span>
              </label>

              <button
                type="button"
                disabled={
                  starting ||
                  !estimate.sufficientCredits ||
                  !assessment.rubricVersionId
                }
                onClick={handleStartGrading}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {starting ? "Memulai Antrean..." : "Mulai Koreksi AI"}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
