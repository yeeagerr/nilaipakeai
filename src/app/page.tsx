import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  FileSpreadsheet,
  FileText,
  ScanLine,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <CheckSquare className="h-4 w-4" />
            </span>
            <span className="text-lg tracking-tight">KoreksiAI</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/privacy"
              className="hidden text-sm text-slate-600 hover:text-slate-900 sm:inline"
            >
              Privasi UU PDP
            </Link>
            <Link
              href="/login"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Masuk / Daftar Gratis
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              <Sparkles className="h-3.5 w-3.5" />
              Platform AI Grading Human-in-the-Loop untuk Pengajar Indonesia
            </span>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
              Koreksi Ratusan Esai & Lembar Jawaban{" "}
              <span className="text-emerald-600">70% Lebih Cepat</span>
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate-600 sm:text-lg">
              Unggah soal dan rubrik, masukkan jawaban siswa (Google Forms/Sheets, PDF, DOCX, atau foto tulisan tangan), AI menilai massal lengkap dengan kutipan bukti. Anda cukup meninjau yang ditandai Kuning/Merah, lalu ekspor ke Excel atau tulis balik ke Google Sheets.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/login"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 sm:w-auto"
              >
                Coba Gratis 150 Kredit
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#harga"
                className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 sm:w-auto"
              >
                Lihat Skema Kredit & Harga
              </a>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              150 kredit trial cukup untuk ~150 jawaban teks digital atau ~25 lembar foto 2 halaman.
            </p>
          </div>
        </section>

        {/* 3 Jalur Intake */}
        <section className="border-y border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-2xl font-bold text-slate-900">
              3 Jalur Intake Massal, Satu Layar Review
            </h2>
            <p className="mx-auto mt-2 max-w-2xl text-center text-sm text-slate-600">
              Dirancang khusus untuk alur kerja dosen, asisten dosen, penyelenggara tryout/bimbel, dan guru sekolah di Indonesia.
            </p>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
                <FileSpreadsheet className="h-8 w-8 text-emerald-600" />
                <h3 className="mt-4 font-semibold text-slate-900">
                  Google Sheets / Forms
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Pilih file via Google Picker, petakan kolom jawaban otomatis, dan tulis balik nilai + feedback tanpa menimpa kolom asli. (1 kredit / jawaban)
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
                <FileText className="h-8 w-8 text-emerald-600" />
                <h3 className="mt-4 font-semibold text-slate-900">
                  Unggah Massal PDF & DOCX
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Tarik puluhan file tugas atau laporan mahasiswa sekaligus. Ekstraksi teks otomatis dan pencocokan daftar kelas CSV. (1 kredit / ≤1.500 kata)
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
                <div className="flex items-center justify-between">
                  <ScanLine className="h-8 w-8 text-amber-600" />
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                    Beta
                  </span>
                </div>
                <h3 className="mt-4 font-semibold text-slate-900">
                  Foto / Scan Tulisan Tangan
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Pra-pemrosesan rotasi & kualitas gambar sebelum biaya terpakai, transkrip dapat diaudit, serta anti-tebak `[tidak terbaca]`. (3 kredit / halaman)
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Review Split-Screen & Confidence */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid items-center gap-10 md:grid-cols-2">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Fokus Hanya pada Jawaban yang Ragu-Ragu
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Setiap jawaban diklasifikasikan secara deterministik menjadi Hijau, Kuning, atau Merah. Anda tidak perlu memeriksa ulang jawaban Hijau yang sudah jelas dan didukung kutipan bukti persis dari transkrip siswa.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 h-3 w-3 shrink-0 rounded-full bg-rose-500" />
                  <span>
                    <strong>Merah (Tinjau Wajib):</strong> foto buram, tulisan tidak terbaca, siswa tak terkenali, atau indikasi prompt injection.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 h-3 w-3 shrink-0 rounded-full bg-amber-500" />
                  <span>
                    <strong>Kuning (Cek Singkat):</strong> jawaban ambigu, skor di batas lulus (±3 poin), atau bukti kutipan tidak cocok.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 h-3 w-3 shrink-0 rounded-full bg-emerald-500" />
                  <span>
                    <strong>Hijau (Siap Setujui):</strong> didukung kutipan bukti valid dan keyakinan tinggi. Bisa disetujui massal dengan 1 klik.
                  </span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <span className="text-xs font-semibold text-slate-500">
                  CONTOH KARTU PENILAIAN
                </span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  Hijau · Usulan AI
                </span>
              </div>
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex items-baseline justify-between">
                  <span className="font-semibold text-slate-900">
                    Soal 1: Proses Fotosintesis
                  </span>
                  <span className="font-mono text-base font-bold text-emerald-700">
                    90 / 100
                  </span>
                </div>
                <div className="rounded-lg bg-amber-50/80 p-3 text-xs text-slate-700">
                  <div className="font-semibold text-amber-900">
                    Kutipan Bukti (Evidence Snippet):
                  </div>
                  <p className="mt-1 italic">
                    &ldquo;Reaksi terang berlangsung di tilakoid menghasilkan ATP dan NADPH, sedangkan reaksi gelap terjadi di stroma...&rdquo;
                  </p>
                </div>
                <p className="text-xs text-slate-600">
                  <strong>Alasan pengurangan (-10):</strong> Belum menyebutkan produk sampingan oksigen (O2) pada reaksi terang.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="harga" className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-2xl font-bold text-slate-900">
              Harga Kredit Transparan & Berbobot Adil
            </h2>
            <p className="mx-auto mt-2 max-w-2xl text-center text-sm text-slate-600">
              Teks digital (Google Forms/PDF/DOCX ≤ 1.500 kata) = <strong>1 kredit</strong>. Foto/scan tulisan tangan = <strong>3 kredit/halaman</strong>. Kredit otomatis di-refund jika sistem gagal.
            </p>

            <div className="mt-10 grid gap-6 md:grid-cols-4">
              {[
                {
                  name: "Trial Gratis",
                  price: "Rp0",
                  sub: "150 kredit · aktif 30 hari",
                  items: [
                    "~150 jawaban digital atau ~25 foto 2 hal.",
                    "Generate rubrik AI otomatis",
                    "Ekspor XLSX & CSV (UTF-8 BOM)",
                  ],
                },
                {
                  name: "Kredit Starter",
                  price: "Rp79.000",
                  sub: "300 kredit · aktif 6 bulan",
                  items: [
                    "≈ Rp263 per kredit",
                    "Cocok untuk 1–2 mata kuliah",
                    "Write-back ke Google Sheets",
                  ],
                },
                {
                  name: "Kredit Plus",
                  price: "Rp199.000",
                  sub: "900 kredit · aktif 6 bulan",
                  featured: true,
                  items: [
                    "≈ Rp221 per kredit (hemat 16%)",
                    "Cocok untuk UTS/UAS satu angkatan",
                    "Semua fitur review & audit log",
                  ],
                },
                {
                  name: "Pro / Bimbel",
                  price: "Rp399.000",
                  sub: "2.500 kredit / bulan",
                  items: [
                    "Rollover sisa kredit 1 bulan",
                    "Prioritas antrean batch",
                    "Template ekspor kustom SIAKAD/e-Rapor",
                  ],
                },
              ].map((plan) => (
                <div
                  key={plan.name}
                  className={`flex flex-col rounded-2xl border p-6 ${
                    plan.featured
                      ? "border-emerald-500 bg-emerald-50/40 shadow-sm"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">
                    {plan.name}
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {plan.price}
                  </div>
                  <div className="text-xs text-slate-500">{plan.sub}</div>
                  <ul className="mt-5 flex-1 space-y-2.5 text-xs text-slate-700">
                    {plan.items.map((it) => (
                      <li key={it} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href="/login"
                    className={`mt-6 block rounded-xl px-4 py-2 text-center text-xs font-semibold transition ${
                      plan.featured
                        ? "bg-emerald-600 text-white hover:bg-emerald-700"
                        : "border border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Mulai Sekarang
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Privacy */}
        <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
          <div className="flex flex-col items-start gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
            <ShieldCheck className="h-10 w-10 shrink-0 text-emerald-600" />
            <div className="flex-1 text-sm text-slate-600">
              <strong className="text-slate-900">
                Kepatuhan UU PDP & Keamanan Data Siswa:
              </strong>{" "}
              Data jawaban siswa tidak dipakai untuk melatih model AI, disimpan terenkripsi, dan berkas unggahan dihapus otomatis dalam 30 hari setelah finalisasi (atau dapat dihapus seketika oleh pengajar).
            </div>
            <Link
              href="/privacy"
              className="shrink-0 text-xs font-semibold text-emerald-700 underline"
            >
              Baca Kebijakan
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
