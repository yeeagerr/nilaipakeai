"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  CheckSquare,
  Coins,
  LayoutDashboard,
  LogOut,
  Settings,
  Shield,
} from "lucide-react";

type NavbarProps = {
  userName?: string | null;
  userEmail?: string | null;
  creditBalance?: number;
  isAdmin?: boolean;
};

export function Navbar({
  userName,
  userEmail,
  creditBalance,
  isAdmin,
}: NavbarProps) {
  const pathname = usePathname();

  const navItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/credits", label: "Kredit", icon: Coins },
    { href: "/settings", label: "Pengaturan", icon: Settings },
  ];

  if (isAdmin) {
    navItems.push({ href: "/admin", label: "Admin", icon: Shield });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 font-semibold tracking-tight text-slate-900"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <CheckSquare className="h-4 w-4" />
            </span>
            <span>KoreksiAI</span>
          </Link>

          <nav className="hidden items-center gap-1 sm:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-emerald-50 text-emerald-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {typeof creditBalance === "number" && (
            <Link
              href="/credits"
              className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Coins className="h-3.5 w-3.5" />
              <span>{creditBalance.toLocaleString("id-ID")} Kredit</span>
            </Link>
          )}

          {userEmail && (
            <div className="hidden text-right md:block">
              <div className="text-xs font-medium text-slate-900">
                {userName || "Pengajar"}
              </div>
              <div className="text-[11px] text-slate-500">{userEmail}</div>
            </div>
          )}

          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/" })}
            className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            title="Keluar"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </div>
    </header>
  );
}
