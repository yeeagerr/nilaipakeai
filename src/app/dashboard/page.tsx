"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Copy,
  FilePlus2,
  FolderOpen,
  Loader2,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConsentGate } from "@/components/ConsentGate";

type AssessmentSummary = {
  id: string;
  title: string;
  subject: string;
  level: string;
  scale: string;
  status: string;
  questionCount: number;
  submissionCount: number;
  flagCounts: { RED: number; YELLOW: number; GREEN: number };
  updatedAt: string;
};

type UserInfo = {
  id: string;
  email: string;
  name: string | null;
  role: string;
  consentAt: string | null;
};

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draf Soal/Rubrik", cls: "bg-slate-100 text-slate-700" },
  RUBRIC_APPROVED: { label: "Rubrik Terkunci", cls: "bg-sky-100 text-sky-800" },
  INTAKE: { label: "Siap Koreksi", cls: "bg-indigo-100 text-indigo-800" },
  GRADING: { label: "Sedang Dikoreksi", cls: "bg-amber-100 text-amber-800" },
  REVIEW: { label: "Menunggu Review", cls: "bg-purple-100 text-purple-800" },
  FINALIZED: { label: "Final", cls: "bg-emerald-100 text-emerald-800" },
  REOPENED: { label: "Dibuka Kembali", cls: "bg-amber-100 text-amber-800" },
};

export default function DashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [creditBalance, setCreditBalance] = useState<number>(0);
  const [assessments, setAssessments] = useState<AssessmentSummary[]>([]);
  const [showConsent, setShowConsent] = useState(false);

  async function loadAll() {
    try {
      const [userRes, listRes] = await Promise.all([
        fetch("/api/user/consent"),
        fetch("/api/assessments"),
      ]);
      if (userRes.status === 401 || listRes.status === 401) {
        router.push("/login");
        return;
      }
      const userData = await userRes.json();
      const listData = await listRes.json();
      setUser(userData.user);
      setCreditBalance(listData.creditBalance ?? userData.creditBalance ?? 0);
      setAssessments(listData.assessments ?? []);
      setShowConsent(!userData.user?.consentAt);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/user/consent"), fetch("/api/assessments")])
      .then(async ([userRes, listRes]) => {
        if (!active) return;
        if (userRes.status === 401 || listRes.status === 401) {
          router.push("/login");
          return;
        }
        const [userData, listData] = await Promise.all([
          userRes.json(),
          listRes.json(),
        ]);
        if (!active) return;
        setUser(userData.user);
        setCreditBalance(listData.creditBalance ?? userData.creditBalance ?? 0);
        setAssessments(listData.assessments ?? []);
        setShowConsent(!userData.user?.consentAt);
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

  async function handleDuplicate(id: string) {
    const res = await fetch(`/api/assessments/${id}/duplicate`, {
      method: "POST",
    });
    if (res.ok) {
      await loadAll();
    }
  }

  async function handleDelete(id: string, title: string) {
    if (!confirm(`Hapus penilaian "${title}" beserta seluruh data jawabannya?`)) {
      return;
    }
    const res = await fetch(`/api/assessments/${id}`, { method: "DELETE" });
    if (res.ok) {
      setAssessments((prev) => prev.filter((a) => a.id !== id));
    }
  }

  return (
    <AppShell
      userName={user?.name}
      userEmail={user?.email}
      creditBalance={creditBalance}
      isAdmin={user?.role === "ADMIN"}
      breadcrumb={
        <span className="font-semibold text-slate-800">Semua Penilaian</span>
      }
    >

      {showConsent && (
        <ConsentGate
          onAccepted={(newBalance) => {
            setShowConsent(false);
            setCreditBalance(newBalance);
          }}
        />
      )}

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {user?.role === "ADMIN" && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950 px-5 py-3 text-xs text-white">
            <span>
              Anda sedang melihat <strong>Mode Guru</strong> sebagai Admin SaaS.
            </span>
            <Link
              href="/admin"
              className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Buka SaaS Owner Console →
            </Link>
          </div>
        )}

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Daftar Penilaian
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Kelola rubrik, unggah jawaban massal, tinjau flag Merah/Kuning, dan ekspor nilai.
            </p>
          </div>
          <Link
            href="/assessments/new"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <FilePlus2 className="h-4 w-4" />
            Buat Penilaian Baru
          </Link>
        </div>

        {loading ? (
          <div className="mt-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat data penilaian...
          </div>
        ) : assessments.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              Belum ada penilaian
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
              Mulai dengan membuat penilaian baru, susun soal dan rubrik (bisa di-generate otomatis), lalu unggah jawaban siswa.
            </p>
            <Link
              href="/assessments/new"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <FilePlus2 className="h-4 w-4" />
              Buat Penilaian Pertama
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {assessments.map((a) => {
              const st = STATUS_LABELS[a.status] ?? {
                label: a.status,
                cls: "bg-slate-100 text-slate-700",
              };
              return (
                <div
                  key={a.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${st.cls}`}
                      >
                        {st.label}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(a.updatedAt).toLocaleDateString("id-ID")}
                      </span>
                    </div>

                    <Link
                      href={`/assessments/${a.id}`}
                      className="mt-3 block text-base font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      {a.title}
                    </Link>
                    <p className="mt-1 text-xs text-slate-500">
                      {a.subject} · {a.level}
                    </p>

                    <div className="mt-4 flex items-center gap-4 text-xs text-slate-600">
                      <span>{a.questionCount} soal</span>
                      <span>{a.submissionCount} siswa</span>
                    </div>

                    {a.submissionCount > 0 && (
                      <div className="mt-3 flex items-center gap-2 text-[11px] font-medium">
                        <span className="rounded bg-rose-50 px-2 py-0.5 text-rose-700">
                          Merah: {a.flagCounts.RED}
                        </span>
                        <span className="rounded bg-amber-50 px-2 py-0.5 text-amber-700">
                          Kuning: {a.flagCounts.YELLOW}
                        </span>
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700">
                          Hijau: {a.flagCounts.GREEN}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3">
                    <Link
                      href={`/assessments/${a.id}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Buka Ruang Kerja
                    </Link>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDuplicate(a.id)}
                        title="Duplikasi Penilaian"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(a.id, a.title)}
                        title="Hapus Penilaian"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </AppShell>
  );
}
