"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { Download, Link2, Trash2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";

export default function SettingsPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [retentionDays, setRetentionDays] = useState(30);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const [uRes, gRes] = await Promise.all([
        fetch("/api/user/consent"),
        fetch("/api/google/connect"),
      ]);
      if (uRes.status === 401) {
        router.push("/login");
        return;
      }
      const uData = await uRes.json();
      setName(uData.user?.name ?? "");
      setEmail(uData.user?.email ?? "");
      setRetentionDays(uData.user?.retentionDaysDefault ?? 30);

      if (gRes.ok) {
        const gData = await gRes.json();
        setGoogleConnected(Boolean(gData.connected));
      }
    }
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const res = await fetch("/api/user/export-delete", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, retentionDaysDefault: retentionDays }),
    });
    setSaving(false);
    if (res.ok) {
      setNotice("Pengaturan berhasil disimpan.");
    }
  }

  async function handleConnectGoogle() {
    const res = await fetch("/api/google/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnTo: "/settings" }),
    });
    const data = await res.json();
    if (data.authUrl) {
      window.location.href = data.authUrl;
    } else {
      setNotice(data.error || "Gagal memulai koneksi Google.");
    }
  }

  async function handleDeleteAccount() {
    if (
      !confirm(
        "PERINGATAN: Seluruh penilaian, rubrik, jawaban siswa, dan berkas Anda akan dihapus permanen. Lanjutkan?"
      )
    ) {
      return;
    }
    const res = await fetch("/api/user/export-delete", { method: "DELETE" });
    if (res.ok) {
      await signOut({ callbackUrl: "/" });
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar userName={name} userEmail={email} />
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Pengaturan Akun & Privasi (UU PDP)
        </h1>

        {notice && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {notice}
          </div>
        )}

        <form
          onSubmit={handleSave}
          className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Pengajar
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Email
            </label>
            <input
              type="text"
              disabled
              value={email}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Retensi Default Auto-Purge Berkas Siswa
            </label>
            <select
              value={retentionDays}
              onChange={(e) => setRetentionDays(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
            >
              <option value={7}>7 hari setelah finalisasi</option>
              <option value={30}>30 hari setelah finalisasi (Default)</option>
              <option value={60}>60 hari setelah finalisasi</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "Simpan Pengaturan"}
          </button>
        </form>

        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-bold text-slate-900">
            Integrasi Google Sheets & Picker (Scope Minimal `drive.file`)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Status:{" "}
            <strong className={googleConnected ? "text-emerald-700" : "text-slate-700"}>
              {googleConnected ? "Terhubung" : "Belum Terhubung"}
            </strong>
          </p>
          <button
            type="button"
            onClick={handleConnectGoogle}
            className="mt-3 inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Link2 className="h-3.5 w-3.5" />
            {googleConnected ? "Hubungkan Ulang Google" : "Hubungkan Google Sheets"}
          </button>
        </div>

        <div className="mt-6 rounded-2xl border border-rose-200 bg-white p-6">
          <h2 className="text-sm font-bold text-slate-900">
            Hak Subjek Data: Ekspor & Hapus Akun (FR-H4)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Unduh salinan seluruh data Anda dalam format JSON atau hapus akun beserta seluruh berkas siswa secara permanen.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href="/api/user/export-delete"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor Seluruh Data (JSON)
            </a>
            <button
              type="button"
              onClick={handleDeleteAccount}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Akun & Semua Data
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
