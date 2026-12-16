"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { openPdfPrintPreview } from "@/lib/pdf-export";
import type { AssessmentDto } from "@/components/assessment/types";
import { RubricTab } from "@/components/assessment/RubricTab";
import { IntakeTab } from "@/components/assessment/IntakeTab";
import { ProgressTab } from "@/components/assessment/ProgressTab";
import { ReviewTab } from "@/components/assessment/ReviewTab";
import { ExportTab } from "@/components/assessment/ExportTab";

type TabKey = "rubric" | "intake" | "progress" | "review" | "export";

export function AssessmentWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const [assessment, setAssessment] = useState<AssessmentDto | null>(null);
  const [creditBalance, setCreditBalance] = useState<number>(0);
  const [userInfo, setUserInfo] = useState<{
    name?: string | null;
    email?: string | null;
    role?: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [gradingAll, setGradingAll] = useState(false);
  const [tab, setTab] = useState<TabKey>("rubric");

  async function loadAssessment() {
    const [aRes, cRes] = await Promise.all([
      fetch(`/api/assessments/${id}`),
      fetch("/api/user/consent"),
    ]);

    if (aRes.status === 401 || cRes.status === 401) {
      router.push("/login");
      return;
    }

    if (aRes.ok) {
      const data = await aRes.json();
      setAssessment(data.assessment);
    }
    if (cRes.ok) {
      const cData = await cRes.json();
      setCreditBalance(cData.creditBalance ?? 0);
      setUserInfo(cData.user ?? null);
    }
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetch(`/api/assessments/${id}`), fetch("/api/user/consent")])
      .then(async ([aRes, cRes]) => {
        if (!active) return;
        if (aRes.status === 401 || cRes.status === 401) {
          router.push("/login");
          return;
        }
        if (aRes.ok) {
          const data = await aRes.json();
          if (!active) return;
          setAssessment(data.assessment);
          if (data.assessment) {
            const st = data.assessment.status;
            if (st === "GRADING") setTab("progress");
            else if (st === "REVIEW" || st === "REOPENED") setTab("review");
            else if (st === "FINALIZED") setTab("export");
            else if (st === "RUBRIC_APPROVED" || st === "INTAKE") setTab("intake");
            else setTab("rubric");
          }
        }
        if (cRes.ok) {
          const cData = await cRes.json();
          if (active) {
            setCreditBalance(cData.creditBalance ?? 0);
            setUserInfo(cData.user ?? null);
          }
        }
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "rubric", label: "1. Soal & Rubrik" },
    { key: "intake", label: "2. Intake Jawaban" },
    { key: "progress", label: "3. Progres" },
    { key: "review", label: "4. Review & Feedback" },
    { key: "export", label: "5. Ekspor & Sync" },
  ];

  async function handleExportAllPdfs() {
    if (!assessment) return;
    const res = await fetch(`/api/assessments/${assessment.id}/submissions`);
    if (!res.ok) return;
    const data = await res.json();
    const subs = data.submissions ?? [];
    if (subs.length === 0) {
      alert("Belum ada jawaban siswa untuk diekspor.");
      return;
    }
    openPdfPrintPreview(assessment, subs, `${assessment.title} - Semua Siswa`);
  }

  async function handleGradeAll() {
    if (!assessment) return;
    if (assessment._count.submissions === 0) {
      setTab("intake");
      return;
    }
    setGradingAll(true);
    try {
      const res = await fetch(`/api/assessments/${assessment.id}/grade`, {
        method: "POST",
      });
      if (res.ok) {
        setTab("progress");
      } else {
        setTab("intake");
      }
    } finally {
      setGradingAll(false);
    }
  }

  const breadcrumb = (
    <div className="flex items-center gap-1.5 text-xs">
      <Link href="/dashboard" className="text-slate-500 hover:text-slate-900">
        Dashboard
      </Link>
      {assessment && (
        <>
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          <span className="hidden text-slate-500 sm:inline">
            {assessment.subject}
          </span>
          <ChevronRight className="hidden h-3.5 w-3.5 text-slate-400 sm:inline" />
          <span className="truncate font-semibold text-slate-800">
            {assessment.title}
          </span>
        </>
      )}
    </div>
  );

  return (
    <AppShell
      userName={userInfo?.name}
      userEmail={userInfo?.email}
      creditBalance={creditBalance}
      isAdmin={userInfo?.role === "ADMIN"}
      breadcrumb={breadcrumb}
    >
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {/* GradeWithAI-style Assignment Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900"
              title="Kembali ke Dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              {assessment ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                      {assessment.title}
                    </h1>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      {assessment.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {assessment.subject} · {assessment.level} ·{" "}
                    {assessment._count.submissions} siswa
                  </p>
                </>
              ) : (
                <h1 className="text-lg font-bold text-slate-900">
                  Memuat Penilaian...
                </h1>
              )}
            </div>
          </div>

          {assessment && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportAllPdfs}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5 text-slate-500" />
                Export PDFs
              </button>

              <a
                href={`/api/assessments/${assessment.id}/export?format=csv`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                Export CSV
              </a>

              <button
                type="button"
                disabled={gradingAll}
                onClick={handleGradeAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {gradingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Grade All
              </button>
            </div>
          )}
        </div>

        {/* Workspace Tabs */}
        <div className="mt-5 flex gap-1.5 overflow-x-auto border-b border-slate-200/80 pb-2.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === t.key
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-6">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat ruang kerja penilaian...
            </div>
          ) : !assessment ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              Penilaian tidak ditemukan.
            </div>
          ) : tab === "rubric" ? (
            <RubricTab
              assessment={assessment}
              onReload={loadAssessment}
              onNextTab={() => setTab("intake")}
            />
          ) : tab === "intake" ? (
            <IntakeTab
              assessment={assessment}
              onReload={loadAssessment}
              onStartedGrading={() => setTab("progress")}
            />
          ) : tab === "progress" ? (
            <ProgressTab
              assessmentId={assessment.id}
              onReadyForReview={() => {
                void loadAssessment();
                setTab("review");
              }}
            />
          ) : tab === "review" ? (
            <ReviewTab
              assessment={assessment}
              onReloadAssessment={loadAssessment}
            />
          ) : (
            <ExportTab
              assessment={assessment}
              onReload={loadAssessment}
            />
          )}
        </div>
      </main>
    </AppShell>
  );
}
