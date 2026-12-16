import Link from "next/link";

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 text-slate-800 sm:px-6">
      <Link href="/" className="text-sm font-medium text-emerald-700 hover:underline">
        ← Kembali ke Beranda
      </Link>
      <h1 className="mt-4 text-3xl font-bold text-slate-900">
        Ketentuan Layanan & Perjanjian Pemrosesan Data (DPA)
      </h1>
      <p className="mt-2 text-sm text-slate-500">
        Versi 2026-12-v1 · KoreksiAI
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
        <section>
          <h2 className="text-lg font-semibold text-slate-900">
            1. Tanggung Jawab Nilai Akhir (Human-in-the-Loop)
          </h2>
          <p className="mt-2">
            Seluruh skor, alasan pengurangan poin, dan umpan balik yang dihasilkan KoreksiAI berstatus <strong>usulan AI</strong>. Pengajar bertanggung jawab meninjau hasil koreksi (khususnya item bertanda Merah dan Kuning) serta melakukan finalisasi sebelum nilai dibagikan kepada siswa atau diinput ke sistem rapor/SIAKAD.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-slate-900">
            2. Kewenangan Data Siswa
          </h2>
          <p className="mt-2">
            Dengan menggunakan layanan ini, Pengajar menyatakan memiliki kewenangan yang sah dari sekolah, perguruan tinggi, atau lembaga bimbel untuk memproses lembar jawaban siswa yang diunggah.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-slate-900">
            3. Kredit & Pengembalian Otomatis
          </h2>
          <p className="mt-2">
            Pemakaian kredit dihitung berdasarkan jenis input: 1 kredit per jawaban teks digital (≤ 1.500 kata) dan 3 kredit per halaman foto/scan tulisan tangan. Jika terjadi kegagalan sistem permanen atau kualitas gambar ditolak sebelum pemanggilan model OCR, kredit yang direservasi dikembalikan otomatis ke saldo Anda.
          </p>
        </section>
      </div>
    </div>
  );
}
