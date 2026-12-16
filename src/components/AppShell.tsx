"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Coins,
  FilePlus2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  Sparkles,
  X,
} from "lucide-react";

type SidebarAssessment = {
  id: string;
  title: string;
  subject: string;
  status: string;
};

type AppShellProps = {
  children: React.ReactNode;
  userName?: string | null;
  userEmail?: string | null;
  creditBalance?: number;
  isAdmin?: boolean;
  breadcrumb?: React.ReactNode;
};

export function AppShell({
  children,
  userName,
  userEmail,
  creditBalance,
  isAdmin,
  breadcrumb,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [assessmentsOpen, setAssessmentsOpen] = useState(true);
  const [recentAssessments, setRecentAssessments] = useState<
    SidebarAssessment[]
  >([]);

  useEffect(() => {
    let active = true;
    fetch("/api/assessments")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.assessments) return;
        setRecentAssessments(data.assessments.slice(0, 8));
      })
      .catch(() => {
        // ignore sidebar fetch errors
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const initial = (userName || userEmail || "G").charAt(0).toUpperCase();

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#f8fafc] text-slate-700">
      {/* Brand */}
      <div className="flex h-14 items-center justify-between border-b border-slate-200/80 px-4">
        <Link
          href="/dashboard"
          className="flex items-center gap-2.5 font-bold tracking-tight text-slate-900"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="text-base leading-none">
            Koreksi<span className="text-indigo-600">AI</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {/* Primary CTA & Dashboard */}
        <div className="space-y-1">
          <Link
            href="/assessments/new"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <FilePlus2 className="h-4 w-4" />
            Penilaian Baru
          </Link>

          <Link
            href="/dashboard"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              pathname === "/dashboard"
                ? "bg-white text-indigo-700 shadow-xs ring-1 ring-slate-200/80"
                : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            Semua Penilaian
          </Link>
        </div>

        {/* Recent Assessments (Classrooms / Assignments style) */}
        <div>
          <button
            type="button"
            onClick={() => setAssessmentsOpen((v) => !v)}
            className="flex w-full items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-600"
          >
            <span className="flex items-center gap-1.5">
              <FolderKanban className="h-3.5 w-3.5" />
              Penilaian Terbaru
            </span>
            {assessmentsOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {assessmentsOpen && (
            <div className="mt-1.5 space-y-0.5">
              {recentAssessments.length === 0 ? (
                <p className="px-3 py-2 text-[11px] text-slate-400">
                  Belum ada penilaian.
                </p>
              ) : (
                recentAssessments.map((a) => {
                  const active = pathname === `/assessments/${a.id}`;
                  return (
                    <Link
                      key={a.id}
                      href={`/assessments/${a.id}`}
                      onClick={() => setMobileOpen(false)}
                      className={`block truncate rounded-lg px-3 py-1.5 text-xs transition ${
                        active
                          ? "bg-indigo-50 font-semibold text-indigo-700"
                          : "text-slate-600 hover:bg-slate-200/50 hover:text-slate-900"
                      }`}
                      title={`${a.title} (${a.subject})`}
                    >
                      {a.title}
                    </Link>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Account & Content */}
        <div>
          <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Akun & Pengaturan
          </div>
          <div className="mt-1 space-y-0.5">
            <Link
              href="/credits"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                pathname.startsWith("/credits")
                  ? "bg-white text-indigo-700 shadow-xs ring-1 ring-slate-200/80"
                  : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Coins className="h-4 w-4" />
                Kredit AI
              </span>
              {typeof creditBalance === "number" && (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                  {creditBalance.toLocaleString("id-ID")}
                </span>
              )}
            </Link>

            <Link
              href="/settings"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                pathname.startsWith("/settings")
                  ? "bg-white text-indigo-700 shadow-xs ring-1 ring-slate-200/80"
                  : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
              }`}
            >
              <Settings className="h-4 w-4" />
              Integrasi & Privasi
            </Link>

            <Link
              href="/dashboard"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-200/60 hover:text-slate-900"
            >
              <BookOpen className="h-4 w-4" />
              Perpustakaan Rubrik
            </Link>

            {isAdmin && (
              <Link
                href="/admin"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                  pathname.startsWith("/admin")
                    ? "bg-white text-indigo-700 shadow-xs ring-1 ring-slate-200/80"
                    : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
                }`}
              >
                <Shield className="h-4 w-4" />
                Admin Console
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Bottom User Card */}
      <div className="border-t border-slate-200/80 p-3">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-white p-2.5 ring-1 ring-slate-200/80">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-xs font-bold text-indigo-700">
              {initial}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900">
                {userName || "Pengajar"}
              </div>
              {userEmail && (
                <div className="truncate text-[10px] text-slate-500">
                  {userEmail}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/" })}
            title="Keluar"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f6f8fc]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200/80 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-slate-200 bg-[#f8fafc] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Breadcrumb / Mobile Header */}
        <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 truncate text-xs text-slate-500">
              {breadcrumb ?? (
                <span className="font-medium text-slate-700">Dashboard</span>
              )}
            </div>
          </div>

          {typeof creditBalance === "number" && (
            <Link
              href="/credits"
              className="flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Coins className="h-3 w-3" />
              <span>{creditBalance.toLocaleString("id-ID")} Kredit</span>
            </Link>
          )}
        </header>

        <div className="flex-1">{children}</div>
      </div>
    </div>
  );
}
