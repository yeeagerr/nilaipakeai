"use client";

import { useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { AssessmentDto } from "./types";

type EditableQuestion = {
  id?: string;
  no: number;
  text: string;
  idealAnswer: string;
  maxScore: number;
};

type EditableCriterion = {
  name: string;
  description: string;
  maxPoints: number;
};

export function RubricTab({
  assessment,
  onReload,
  onNextTab,
}: {
  assessment: AssessmentDto;
  onReload: () => Promise<void>;
  onNextTab: () => void;
}) {
  const latestRubric = assessment.rubricVersions[0] ?? null;

  const [questions, setQuestions] = useState<EditableQuestion[]>(() =>
    assessment.questions.length > 0
      ? assessment.questions.map((q) => ({
          id: q.id,
          no: q.no,
          text: q.text,
          idealAnswer: q.idealAnswer,
          maxScore: q.maxScore,
        }))
      : [{ no: 1, text: "", idealAnswer: "", maxScore: 100 }]
  );

  const [criteriaByQId, setCriteriaByQId] = useState<
    Record<string, EditableCriterion[]>
  >(() => {
    const map: Record<string, EditableCriterion[]> = {};
    if (latestRubric) {
      for (const q of assessment.questions) {
        const list = latestRubric.criteria
          .filter((c) => c.questionId === q.id)
          .map((c) => ({
            name: c.name,
            description: c.description,
            maxPoints: c.maxPoints,
          }));
        if (list.length > 0) map[q.id] = list;
      }
    }
    return map;
  });

  const [libraryRubrics, setLibraryRubrics] = useState<
    Array<{
      id: string;
      version: number;
      assessment: { title: string; subject: string };
    }>
  >([]);
  const [showLibrary, setShowLibrary] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function addQuestion() {
    const nextNo =
      questions.length > 0 ? Math.max(...questions.map((q) => q.no)) + 1 : 1;
    setQuestions([
      ...questions,
      { no: nextNo, text: "", idealAnswer: "", maxScore: 20 },
    ]);
  }

  function removeQuestion(index: number) {
    if (questions.length <= 1) return;
    setQuestions(questions.filter((_, i) => i !== index));
  }

  async function saveQuestions(): Promise<boolean> {
    setBusy("questions");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/assessments/${assessment.id}/questions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questions: questions.map((q) => ({
            no: Number(q.no),
            text: q.text,
            idealAnswer: q.idealAnswer,
            maxScore: Number(q.maxScore),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan soal.");
        return false;
      }
      await onReload();
      setMessage("Daftar soal berhasil disimpan.");
      return true;
    } finally {
      setBusy(null);
    }
  }

  async function handleGenerateRubric() {
    const ok = await saveQuestions();
    if (!ok) return;

    setBusy("generate");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/assessments/${assessment.id}/rubric/generate`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal membuat rubrik otomatis.");
        return;
      }
      await onReload();
      const rv = data.rubricVersion;
      if (rv?.criteria) {
        const nextMap: Record<string, EditableCriterion[]> = {};
        for (const c of rv.criteria) {
          const list = nextMap[c.questionId] ?? [];
          list.push({
            name: c.name,
            description: c.description,
            maxPoints: c.maxPoints,
          });
          nextMap[c.questionId] = list;
        }
        setCriteriaByQId(nextMap);
      }
      setMessage("Draf rubrik berhasil dibuat oleh AI. Silakan tinjau & edit sebelum menyetujui.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveRubric() {
    setBusy("saveRubric");
    setError(null);
    setMessage(null);
    try {
      const payload = {
        questions: assessment.questions.map((q) => ({
          questionId: q.id,
          criteria: criteriaByQId[q.id] ?? [
            {
              name: "Ketepatan Jawaban",
              description: "Kesesuaian isi jawaban dengan rubrik/kunci",
              maxPoints: q.maxScore,
            },
          ],
        })),
      };
      const res = await fetch(`/api/assessments/${assessment.id}/rubric`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan rubrik.");
        return false;
      }
      await onReload();
      setMessage("Rubrik tersimpan sebagai draf.");
      return true;
    } finally {
      setBusy(null);
    }
  }

  async function handleApproveRubric() {
    const saved = await handleSaveRubric();
    if (!saved) return;

    setBusy("approve");
    setError(null);
    try {
      const res = await fetch(
        `/api/assessments/${assessment.id}/rubric/approve`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyetujui rubrik.");
        return;
      }
      await onReload();
      setMessage("Rubrik dikunci dan siap untuk koreksi!");
      onNextTab();
    } finally {
      setBusy(null);
    }
  }

  async function openLibrary() {
    const res = await fetch("/api/rubrics/library");
    if (res.ok) {
      const data = await res.json();
      setLibraryRubrics(data.rubrics ?? []);
      setShowLibrary(true);
    }
  }

  async function importFromLibrary(sourceRubricVersionId: string) {
    const res = await fetch("/api/rubrics/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceRubricVersionId,
        targetAssessmentId: assessment.id,
      }),
    });
    if (res.ok) {
      setShowLibrary(false);
      await onReload();
      setMessage("Rubrik berhasil diimpor dari pustaka pribadi.");
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {message}
        </div>
      )}

      {/* Questions Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              1. Daftar Soal & Kunci Jawaban
            </h2>
            <p className="text-xs text-slate-500">
              Susun soal dan skor maksimal masing-masing nomor soal.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openLibrary}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Pustaka Rubrik
            </button>
            <button
              type="button"
              onClick={addQuestion}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Soal
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {questions.map((q, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <label className="text-xs font-semibold text-slate-700">
                    No.
                    <input
                      type="number"
                      min={1}
                      value={q.no}
                      onChange={(e) => {
                        const copy = [...questions];
                        copy[idx].no = Number(e.target.value);
                        setQuestions(copy);
                      }}
                      className="ml-1.5 w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Skor Maks:
                    <input
                      type="number"
                      min={1}
                      value={q.maxScore}
                      onChange={(e) => {
                        const copy = [...questions];
                        copy[idx].maxScore = Number(e.target.value);
                        setQuestions(copy);
                      }}
                      className="ml-1.5 w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </label>
                </div>
                {questions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeQuestion(idx)}
                    className="text-xs text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Teks Pertanyaan
                  </label>
                  <textarea
                    rows={2}
                    value={q.text}
                    onChange={(e) => {
                      const copy = [...questions];
                      copy[idx].text = e.target.value;
                      setQuestions(copy);
                    }}
                    placeholder="Tulis soal esai/isian singkat..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Kunci / Jawaban Ideal (opsional, dapat diisi AI)
                  </label>
                  <textarea
                    rows={2}
                    value={q.idealAnswer}
                    onChange={(e) => {
                      const copy = [...questions];
                      copy[idx].idealAnswer = e.target.value;
                      setQuestions(copy);
                    }}
                    placeholder="Jawaban ideal sebagai acuan..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy !== null}
            onClick={saveQuestions}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {busy === "questions" ? "Menyimpan..." : "Simpan Daftar Soal"}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleGenerateRubric}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {busy === "generate"
              ? "Membuat Rubrik..."
              : "Generate Rubrik Otomatis"}
          </button>
        </div>
      </section>

      {/* Rubric Editor Section */}
      {assessment.questions.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  2. Kriteria Rubrik Penilaian
                </h2>
                {latestRubric && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      latestRubric.status === "APPROVED"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {latestRubric.status === "APPROVED" && (
                      <Lock className="h-3 w-3" />
                    )}
                    Versi {latestRubric.version} ·{" "}
                    {latestRubric.status === "APPROVED" ? "Terkunci" : "Draf"}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Total poin kriteria pada tiap soal harus tepat sama dengan skor maksimal soal. Mengubah rubrik terkunci akan membuat versi baru.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-5">
            {assessment.questions.map((q) => {
              const list = criteriaByQId[q.id] ?? [
                {
                  name: "Ketepatan & Kelengkapan Konsep",
                  description: "Kesesuaian dengan jawaban ideal",
                  maxPoints: q.maxScore,
                },
              ];
              const sum = list.reduce((s, c) => s + Number(c.maxPoints || 0), 0);
              const isValid = Math.abs(sum - q.maxScore) <= 0.05;

              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900">
                      Soal {q.no}{" "}
                      <span className="font-normal text-slate-500">
                        — {q.text.slice(0, 80)}
                        {q.text.length > 80 ? "..." : ""}
                      </span>
                    </div>
                    <div
                      className={`text-xs font-semibold ${
                        isValid ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      Total Kriteria: {sum} / {q.maxScore}
                    </div>
                  </div>

                  <div className="mt-3 space-y-2">
                    {list.map((c, cIdx) => (
                      <div
                        key={cIdx}
                        className="grid items-start gap-2 sm:grid-cols-12"
                      >
                        <input
                          type="text"
                          value={c.name}
                          onChange={(e) => {
                            const updated = [...list];
                            updated[cIdx] = { ...c, name: e.target.value };
                            setCriteriaByQId({ ...criteriaByQId, [q.id]: updated });
                          }}
                          placeholder="Nama kriteria"
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-4"
                        />
                        <input
                          type="text"
                          value={c.description}
                          onChange={(e) => {
                            const updated = [...list];
                            updated[cIdx] = {
                              ...c,
                              description: e.target.value,
                            };
                            setCriteriaByQId({ ...criteriaByQId, [q.id]: updated });
                          }}
                          placeholder="Deskripsi indikator penilaian"
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-6"
                        />
                        <div className="flex items-center gap-1 sm:col-span-2">
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={c.maxPoints}
                            onChange={(e) => {
                              const updated = [...list];
                              updated[cIdx] = {
                                ...c,
                                maxPoints: Number(e.target.value),
                              };
                              setCriteriaByQId({
                                ...criteriaByQId,
                                [q.id]: updated,
                              });
                            }}
                            className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                          />
                          {list.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const updated = list.filter(
                                  (_, i) => i !== cIdx
                                );
                                setCriteriaByQId({
                                  ...criteriaByQId,
                                  [q.id]: updated,
                                });
                              }}
                              className="p-1 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const updated = [
                        ...list,
                        { name: "", description: "", maxPoints: 10 },
                      ];
                      setCriteriaByQId({ ...criteriaByQId, [q.id]: updated });
                    }}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                  >
                    <Plus className="h-3 w-3" />
                    Tambah Kriteria
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleSaveRubric}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {busy === "saveRubric" ? "Menyimpan..." : "Simpan Draf Rubrik"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleApproveRubric}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busy === "approve"
                ? "Mengunci..."
                : "Setujui & Kunci Rubrik → Intake Jawaban"}
            </button>
          </div>
        </section>
      )}

      {showLibrary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Pustaka Rubrik Pribadi (FR-B6)
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Pilih rubrik yang pernah disetujui untuk disalin ke penilaian ini.
            </p>
            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {libraryRubrics.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Belum ada rubrik tersimpan di pustaka.
                </p>
              ) : (
                libraryRubrics.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {r.assessment.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {r.assessment.subject} · Versi {r.version}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => importFromLibrary(r.id)}
                      className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Pakai
                    </button>
                  </div>
                ))
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowLibrary(false)}
              className="mt-4 w-full rounded-xl border border-slate-300 py-2 text-xs font-semibold text-slate-700"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
