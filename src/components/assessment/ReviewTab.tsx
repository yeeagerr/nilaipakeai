"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { openPdfPrintPreview } from "@/lib/pdf-export";
import type { AssessmentDto, ItemResultDto, SubmissionDto } from "./types";

type FlagFilter = "ALL" | "RED" | "YELLOW" | "GREEN" | "REVIEWED";

const FLAG_BADGE = {
  RED: "bg-rose-50 text-rose-700 border-rose-200",
  YELLOW: "bg-amber-50 text-amber-700 border-amber-200",
  GREEN: "bg-emerald-50 text-emerald-700 border-emerald-200",
} as const;

const FLAG_LABEL = {
  RED: "Perlu Cek",
  YELLOW: "Perbatasan",
  GREEN: "Sesuai",
} as const;

export function ReviewTab({
  assessment,
  onReloadAssessment,
}: {
  assessment: AssessmentDto;
  onReloadAssessment: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<FlagFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [submissions, setSubmissions] = useState<SubmissionDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  // Split-screen & viewer controls
  const [showSubmissionPane, setShowSubmissionPane] = useState(true);
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [showTranscript, setShowTranscript] = useState(false);

  // Inline click-to-edit states
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [editingOverall, setEditingOverall] = useState(false);
  const [overallDraft, setOverallDraft] = useState("");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemScoreDraft, setItemScoreDraft] = useState("");
  const [itemFeedbackDraft, setItemFeedbackDraft] = useState("");

  // Action states
  const [saving, setSaving] = useState(false);
  const [regrading, setRegrading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showReviseBox, setShowReviseBox] = useState(false);
  const [reviseInstruction, setReviseInstruction] = useState("");
  const [revisingAi, setRevisingAi] = useState(false);

  async function loadSubmissions(trackOpen = false) {
    setLoading(true);
    const params = new URLSearchParams();
    if (filter !== "ALL") params.set("flag", filter);
    if (trackOpen) params.set("trackOpen", "1");

    try {
      const res = await fetch(
        `/api/assessments/${assessment.id}/submissions?${params.toString()}`
      );
      if (res.ok) {
        const data = await res.json();
        const list = (data.submissions ?? []) as SubmissionDto[];
        setSubmissions(list);
        setSelectedId((prev) =>
          prev && list.some((s) => s.id === prev) ? prev : list[0]?.id ?? null
        );
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSubmissions(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessment.id, filter]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return submissions;
    return submissions.filter(
      (s) =>
        (s.studentName || "").toLowerCase().includes(q) ||
        (s.studentRef || "").toLowerCase().includes(q) ||
        (s.sourceFilename || "").toLowerCase().includes(q)
    );
  }, [submissions, searchQuery]);

  const selectedIndex = useMemo(() => {
    if (!selectedId) return 0;
    const idx = filteredSubmissions.findIndex((s) => s.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [filteredSubmissions, selectedId]);

  const activeSub = filteredSubmissions[selectedIndex] ?? null;

  // Reset per-student UI state when switching student
  useEffect(() => {
    setActiveFileIdx(0);
    setZoom(1);
    setRotation(0);
    setEditingName(false);
    setEditingOverall(false);
    setEditingItemId(null);
    setShowReviseBox(false);
    setReviseInstruction("");
  }, [activeSub?.id]);

  const activeFile = activeSub?.files?.[activeFileIdx] ?? null;
  const maxTotal =
    activeSub?.maxTotalScore ??
    assessment.questions.reduce((sum, q) => sum + q.maxScore, 0);

  function goToIndex(idx: number) {
    const target = filteredSubmissions[idx];
    if (target) setSelectedId(target.id);
  }

  async function saveStudentName() {
    if (!activeSub) return;
    const trimmed = nameDraft.trim();
    setEditingName(false);
    if (!trimmed || trimmed === activeSub.studentName) return;

    setSaving(true);
    try {
      const res = await fetch(`/api/submissions/${activeSub.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentName: trimmed }),
      });
      if (res.ok) {
        setSubmissions((prev) =>
          prev.map((s) =>
            s.id === activeSub.id ? { ...s, studentName: trimmed } : s
          )
        );
        setNotice({ ok: true, text: "Nama siswa diperbarui." });
      }
    } finally {
      setSaving(false);
    }
  }

  async function saveOverallFeedback() {
    if (!activeSub) return;
    setEditingOverall(false);
    if (overallDraft === (activeSub.overallFeedback ?? "")) return;

    setSaving(true);
    try {
      const res = await fetch(`/api/submissions/${activeSub.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ overallFeedback: overallDraft }),
      });
      if (res.ok) {
        setSubmissions((prev) =>
          prev.map((s) =>
            s.id === activeSub.id
              ? { ...s, overallFeedback: overallDraft }
              : s
          )
        );
        setNotice({ ok: true, text: "Ringkasan feedback disimpan." });
      }
    } finally {
      setSaving(false);
    }
  }

  function startEditItem(item: ItemResultDto) {
    setEditingItemId(item.id);
    setItemScoreDraft(String(item.score));
    setItemFeedbackDraft(item.feedback ?? "");
  }

  async function saveItemEdit(item: ItemResultDto) {
    if (!activeSub) return;
    const parsedScore = Number(itemScoreDraft);
    const safeScore = Number.isFinite(parsedScore)
      ? Math.max(0, Math.min(item.maxScore, parsedScore))
      : item.score;

    setSaving(true);
    try {
      const res = await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          score: safeScore,
          feedback: itemFeedbackDraft,
          reviewStatus: "EDITED",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ ok: false, text: json.error || "Gagal menyimpan item." });
        return;
      }
      setEditingItemId(null);
      setSubmissions((prev) =>
        prev.map((s) => {
          if (s.id !== activeSub.id) return s;
          const nextItems = s.itemResults.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  score: safeScore,
                  feedback: itemFeedbackDraft,
                  reviewStatus: "EDITED" as const,
                }
              : it
          );
          const nextTotal =
            json.totalScore ??
            Math.round(nextItems.reduce((sum, it) => sum + it.score, 0) * 100) /
              100;
          return { ...s, totalScore: nextTotal, itemResults: nextItems };
        })
      );
      setNotice({ ok: true, text: `Soal ${item.questionNo} diperbarui.` });
    } finally {
      setSaving(false);
    }
  }

  async function handleApproveItem(item: ItemResultDto) {
    if (!activeSub) return;
    const res = await fetch(`/api/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewStatus: "APPROVED" }),
    });
    if (res.ok) {
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === activeSub.id
            ? {
                ...s,
                itemResults: s.itemResults.map((it) =>
                  it.id === item.id ? { ...it, reviewStatus: "APPROVED" } : it
                ),
              }
            : s
        )
      );
    }
  }

  async function handleRegradeStudent() {
    if (!activeSub) return;
    setRegrading(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/submissions/${activeSub.id}/regrade`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ ok: false, text: json.error || "Gagal mengoreksi ulang." });
        return;
      }
      setNotice({
        ok: true,
        text: `Siswa ${activeSub.studentName || "ini"} masuk antrean koreksi ulang AI.`,
      });
      await loadSubmissions();
    } finally {
      setRegrading(false);
    }
  }

  async function handleRequestChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSub || !reviseInstruction.trim()) return;
    setRevisingAi(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/submissions/${activeSub.id}/revise-feedback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ instruction: reviseInstruction.trim() }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setNotice({
          ok: false,
          text: json.error || "Gagal merevisi feedback dengan AI.",
        });
        return;
      }
      const updatedMap = new Map<string, string>(
        (json.items ?? []).map((it: { id: string; feedback: string }) => [
          it.id,
          it.feedback,
        ])
      );
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id !== activeSub.id
            ? s
            : {
                ...s,
                overallFeedback: json.overallFeedback ?? s.overallFeedback,
                itemResults: s.itemResults.map((it) =>
                  updatedMap.has(it.id)
                    ? {
                        ...it,
                        feedback: updatedMap.get(it.id)!,
                        reviewStatus: "EDITED",
                      }
                    : it
                ),
              }
        )
      );
      setShowReviseBox(false);
      setReviseInstruction("");
      setNotice({ ok: true, text: "Feedback berhasil direvisi oleh AI." });
    } finally {
      setRevisingAi(false);
    }
  }

  async function handleCopyFeedback() {
    if (!activeSub) return;
    const lines: string[] = [
      `${activeSub.studentName || "Siswa"} — Skor: ${activeSub.totalScore ?? 0} / ${maxTotal}`,
    ];
    if (activeSub.overallFeedback) {
      lines.push("", activeSub.overallFeedback);
    }
    for (const it of activeSub.itemResults) {
      lines.push(
        "",
        `Soal ${it.questionNo} (${it.score}/${it.maxScore}):`,
        it.feedback || "-"
      );
    }
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleBatchApprove(kind: "green" | "yellow") {
    const res = await fetch(`/api/assessments/${assessment.id}/approve-${kind}`, {
      method: "POST",
    });
    if (res.ok) {
      const json = await res.json();
      setNotice({
        ok: true,
        text: `${json.approvedCount ?? 0} item ${kind === "green" ? "Hijau" : "Kuning"} disetujui.`,
      });
      await Promise.all([loadSubmissions(), onReloadAssessment()]);
    }
  }

  const gradedCount = submissions.filter((s) => s.totalScore !== null).length;

  return (
    <div className="space-y-4">
      {/* Top Batch Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-900">
            {gradedCount} dari {submissions.length} siswa dinilai
          </span>
          {notice && (
            <span
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                notice.ok
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-rose-50 text-rose-700"
              }`}
            >
              {notice.text}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleBatchApprove("green")}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Setujui Hijau
          </button>
          <button
            type="button"
            onClick={() => void handleBatchApprove("yellow")}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
          >
            <Check className="h-3.5 w-3.5" />
            Setujui Kuning
          </button>
        </div>
      </div>

      {/* Main GradeWithAI 3-Pane / Split-Screen Layout */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* LEFT: Students List */}
        <aside className="flex flex-col rounded-2xl border border-slate-200/80 bg-white shadow-2xs lg:col-span-3 lg:max-h-[calc(100vh-220px)]">
          <div className="border-b border-slate-100 p-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Students</h2>
              <span className="text-[11px] text-slate-400">
                {filteredSubmissions.length} siswa
              </span>
            </div>

            <div className="relative mt-2.5">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari siswa..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as FlagFilter)}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-400 focus:outline-none"
            >
              <option value="ALL">Semua Status</option>
              <option value="RED">Merah (Perlu Cek)</option>
              <option value="YELLOW">Kuning (Perbatasan)</option>
              <option value="GREEN">Hijau (Sesuai)</option>
              <option value="REVIEWED">Sudah Direview</option>
            </select>
          </div>

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto p-1.5">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat...
              </div>
            ) : filteredSubmissions.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">
                Tidak ada siswa yang cocok.
              </p>
            ) : (
              filteredSubmissions.map((sub) => {
                const isSelected = activeSub?.id === sub.id;
                const isGraded = sub.totalScore !== null;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSelectedId(sub.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition ${
                      isSelected
                        ? "bg-slate-100 font-semibold text-slate-900"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {!isGraded ? (
                        <Circle className="h-4 w-4 shrink-0 text-slate-300" />
                      ) : sub.flag === "RED" ? (
                        <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                      ) : sub.flag === "YELLOW" ? (
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                      )}
                      <span className="truncate text-xs">
                        {sub.studentName || "Tanpa Nama"}
                      </span>
                    </div>

                    {isGraded && (
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold ${
                          sub.flag === "RED"
                            ? "text-rose-600"
                            : sub.flag === "YELLOW"
                              ? "text-amber-600"
                              : "text-emerald-600"
                        }`}
                      >
                        {sub.totalScore}/{sub.maxTotalScore ?? maxTotal}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* CENTER + RIGHT: Submission Viewer & Grading Feedback */}
        {!activeSub ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200/80 bg-white p-12 text-sm text-slate-400 lg:col-span-9">
            Pilih siswa dari daftar di sebelah kiri untuk melihat hasil penilaian.
          </div>
        ) : (
          <div
            className={`grid gap-4 lg:col-span-9 ${
              showSubmissionPane ? "lg:grid-cols-12" : "lg:grid-cols-1"
            }`}
          >
            {/* SUBMISSION VIEWER (Left of Split-Screen) */}
            {showSubmissionPane && (
              <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs lg:col-span-5 lg:max-h-[calc(100vh-220px)]">
                {/* Viewer Toolbar */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
                  <span className="truncate font-mono text-[11px] font-medium text-slate-600">
                    {activeSub.sourceFilename ||
                      (activeFile
                        ? `Halaman ${activeFile.pageNo}`
                        : "Lembar Jawaban")}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}
                      className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                      title="Perkecil"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[40px] text-center font-mono text-[11px] text-slate-600">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(2.5, z + 0.15))}
                      className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                      title="Perbesar"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                      className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                      title="Putar 90°"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSubmissionPane(false)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title="Sembunyikan lembar jawaban"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Multi-page tabs if > 1 file */}
                {activeSub.files.length > 1 && (
                  <div className="flex gap-1 border-b border-slate-100 bg-slate-50 px-3 py-1.5">
                    {activeSub.files.map((f, idx) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setActiveFileIdx(idx)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          idx === activeFileIdx
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        Hal {f.pageNo}
                      </button>
                    ))}
                  </div>
                )}

                {/* Document Body */}
                <div className="flex-1 overflow-auto bg-slate-100/70 p-3">
                  {activeFile && !activeFile.purgedAt ? (
                    activeFile.mime.startsWith("image/") ? (
                      <div className="flex justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/files/${activeFile.id}`}
                          alt={`Jawaban ${activeSub.studentName}`}
                          style={{
                            transform: `scale(${zoom}) rotate(${rotation}deg)`,
                            transformOrigin: "top center",
                          }}
                          className="max-w-full rounded-lg shadow-sm transition-transform"
                        />
                      </div>
                    ) : (
                      <iframe
                        src={`/api/files/${activeFile.id}`}
                        title="Dokumen Siswa"
                        className="h-[520px] w-full rounded-lg bg-white"
                      />
                    )
                  ) : activeSub.rawText || activeSub.transcript ? (
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                        {activeSub.rawText || activeSub.transcript}
                      </pre>
                    </div>
                  ) : (
                    <div className="py-16 text-center text-xs text-slate-400">
                      Berkas lembar jawaban tidak tersedia atau sudah dibersihkan.
                    </div>
                  )}
                </div>

                {/* Optional Transcript Drawer */}
                {activeSub.transcript && (
                  <div className="border-t border-slate-100 bg-white px-3.5 py-2">
                    <button
                      type="button"
                      onClick={() => setShowTranscript((v) => !v)}
                      className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      {showTranscript
                        ? "Sembunyikan Transkrip OCR"
                        : "Lihat Transkrip OCR"}
                    </button>
                    {showTranscript && (
                      <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2.5 font-sans text-[11px] leading-relaxed text-slate-700">
                        {activeSub.transcript}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* GRADING FEEDBACK PANEL (Right of Split-Screen) */}
            <div
              className={`flex flex-col rounded-2xl border border-slate-200/80 bg-white shadow-2xs lg:max-h-[calc(100vh-220px)] ${
                showSubmissionPane ? "lg:col-span-7" : "lg:col-span-1"
              }`}
            >
              {/* Student Header Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Student Submission
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {selectedIndex + 1} of {filteredSubmissions.length} siswa
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={selectedIndex <= 0}
                    onClick={() => goToIndex(selectedIndex - 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={selectedIndex >= filteredSubmissions.length - 1}
                    onClick={() => goToIndex(selectedIndex + 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={regrading}
                    onClick={() => void handleRegradeStudent()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {regrading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Grade Student
                  </button>
                </div>
              </div>

              {/* Scrollable Feedback Body */}
              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                {/* Top Card Header: Grading Feedback + Export PDF + Hide Submission */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-3">
                    <h3 className="text-base font-bold text-slate-900">
                      Grading Feedback
                    </h3>

                    {/* Student Name (click to edit) */}
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">
                        Student Name:{" "}
                        <span className="text-slate-400">(klik untuk edit)</span>
                      </div>
                      {editingName ? (
                        <input
                          type="text"
                          autoFocus
                          value={nameDraft}
                          onChange={(e) => setNameDraft(e.target.value)}
                          onBlur={() => void saveStudentName()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void saveStudentName();
                            if (e.key === "Escape") setEditingName(false);
                          }}
                          className="mt-0.5 rounded-lg border border-indigo-400 px-2.5 py-1 text-sm font-semibold text-slate-900 focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setNameDraft(activeSub.studentName || "");
                            setEditingName(true);
                          }}
                          className="-ml-1 mt-0.5 rounded-md px-1 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100"
                        >
                          {activeSub.studentName || "Tanpa Nama"}
                        </button>
                      )}
                    </div>

                    {/* Total Score */}
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">
                        Score:
                      </div>
                      <div className="mt-0.5 text-xl font-extrabold text-slate-900">
                        {activeSub.totalScore ?? 0}{" "}
                        <span className="text-sm font-semibold text-slate-400">
                          / {maxTotal}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right utility buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        openPdfPrintPreview(
                          assessment,
                          [activeSub],
                          `${assessment.title} - ${activeSub.studentName || "Siswa"}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <FileText className="h-3.5 w-3.5 text-slate-500" />
                      Export PDF
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowSubmissionPane((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {showSubmissionPane ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                          Hide Submission
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5 text-slate-500" />
                          Show Submission
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Overall Feedback + Copy & Request Changes */}
                <div className="border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-500">
                      Feedback:{" "}
                      <span className="text-slate-400">(klik untuk edit)</span>
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyFeedback()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-slate-500" />
                            Copy Feedback
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowReviseBox((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                        Request Changes
                      </button>
                    </div>
                  </div>

                  {/* Request Changes Inline Prompt */}
                  {showReviseBox && (
                    <form
                      onSubmit={handleRequestChanges}
                      className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3"
                    >
                      <label className="block text-[11px] font-semibold text-indigo-900">
                        Instruksi Revisi AI untuk Siswa Ini
                      </label>
                      <div className="mt-1.5 flex gap-2">
                        <input
                          type="text"
                          value={reviseInstruction}
                          onChange={(e) => setReviseInstruction(e.target.value)}
                          placeholder="Contoh: Buat feedback lebih suportif dan jelaskan langkah yang keliru"
                          className="flex-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-400 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={revisingAi || !reviseInstruction.trim()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          {revisingAi && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          Revisi
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Overall Feedback click-to-edit */}
                  {editingOverall ? (
                    <div className="mt-2 space-y-2">
                      <textarea
                        autoFocus
                        rows={3}
                        value={overallDraft}
                        onChange={(e) => setOverallDraft(e.target.value)}
                        className="w-full rounded-xl border border-indigo-400 p-3 text-sm leading-relaxed text-slate-800 focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingOverall(false)}
                          className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void saveOverallFeedback()}
                          className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => {
                        setOverallDraft(activeSub.overallFeedback ?? "");
                        setEditingOverall(true);
                      }}
                      className="-mx-2 mt-2 cursor-pointer rounded-xl p-2 text-sm leading-relaxed text-slate-700 transition hover:bg-slate-50"
                    >
                      {activeSub.overallFeedback || (
                        <span className="italic text-slate-400">
                          Klik untuk menambahkan ringkasan feedback...
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Per-Question / Item Breakdown */}
                <div className="space-y-4">
                  {activeSub.itemResults.map((item) => {
                    const q = assessment.questions.find(
                      (qq) => qq.no === item.questionNo
                    );
                    const isEditing = editingItemId === item.id;

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-100 bg-slate-50/40 p-4 transition hover:border-slate-200"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-slate-900">
                              Soal {item.questionNo}
                              {q?.text
                                ? `: ${q.text.slice(0, 55)}${q.text.length > 55 ? "…" : ""}`
                                : ""}
                              :{" "}
                              <span className="text-indigo-700">
                                {item.score}/{item.maxScore}
                              </span>
                            </h4>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                FLAG_BADGE[item.flag]
                              }`}
                            >
                              {FLAG_LABEL[item.flag]}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {item.reviewStatus !== "APPROVED" && (
                              <button
                                type="button"
                                onClick={() => void handleApproveItem(item)}
                                className="rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                              >
                                Setujui
                              </button>
                            )}
                            {!isEditing && (
                              <button
                                type="button"
                                onClick={() => startEditItem(item)}
                                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                              >
                                Edit
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="mt-3 space-y-2.5">
                            <div className="flex items-center gap-2">
                              <label className="text-xs font-semibold text-slate-700">
                                Skor (maks {item.maxScore}):
                              </label>
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                max={item.maxScore}
                                value={itemScoreDraft}
                                onChange={(e) =>
                                  setItemScoreDraft(e.target.value)
                                }
                                className="w-24 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 focus:outline-none"
                              />
                            </div>
                            <textarea
                              rows={3}
                              value={itemFeedbackDraft}
                              onChange={(e) =>
                                setItemFeedbackDraft(e.target.value)
                              }
                              className="w-full rounded-xl border border-indigo-300 bg-white p-2.5 text-sm leading-relaxed text-slate-800 focus:outline-none"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingItemId(null)}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void saveItemEdit(item)}
                                className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                              >
                                Simpan
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div
                            onClick={() => startEditItem(item)}
                            className="mt-2 cursor-pointer text-sm leading-relaxed text-slate-700"
                            title="Klik untuk mengedit skor atau feedback"
                          >
                            {item.feedback || (
                              <span className="italic text-slate-400">
                                Tidak ada feedback. Klik untuk menambahkan.
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
