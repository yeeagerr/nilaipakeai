import Link from "next/link";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 text-slate-800 sm:px-6">
      <Link href="/" className="text-sm font-medium text-emerald-700 hover:underline">
        ← Kembali ke Beranda
      </Link>
      <h1 className="mt-4 text-3xl font-bold text-slate-900">
        Kebijakan Privasi & Kepatuhan UU PDP
      </h1>
      <p className="mt-2 text-sm text-slate-500">
        Diperbarui: 15 Desember 2026 · KoreksiAI
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
        <section>
          <h2 className="text-lg font-semibold text-slate-900">
            1. Peran Pengendali dan Prosesor Data
          </h2>
          <p className="mt-2">
            Dalam konteks Undang-Undang Pelindungan Data Pribadi (UU No. 27 Tahun 2022), Pengajar atau Institusi Pendidikan bertindak sebagai <strong>Pengendali Data</strong> atas data siswa, sedangkan KoreksiAI bertindak sebagai <strong>Prosesor Data</strong> yang memproses jawaban semata-mata atas instruksi Pengajar untuk keperluan penilaian akademik.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-slate-900">
            2. Minimasi Data Siswa
          </h2>
          <p className="mt-2">
            KoreksiAI hanya memerlukan identitas minimal (nama dan NIS/NIM opsional) untuk mencocokkan rekap nilai. Mohon hindari mengunggah informasi sensitif yang tidak berkaitan dengan evaluasi akademik (seperti NIK, alamat rumah, atau nomor telepon siswa).
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-slate-900">
            3. Pemrosesan AI & Tanpa Pelatihan Model
          </h2>
          <p className="mt-2">
            Data jawaban siswa dikirim melalui API komersial dengan ketentuan tanpa pelatihan model (zero training on customer data) dan retensi minimal. Data siswa tidak pernah dijual atau digunakan untuk melatih model AI publik.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-slate-900">
            4. Retensi & Penghapusan Otomatis (Auto-Purge)
          </h2>
          <p className="mt-2">
            Berkas unggahan siswa (PDF, DOCX, foto) akan dihapus secara permanen dari penyimpanan dalam <strong>30 hari</strong> setelah penilaian difinalisasi (dapat diatur 7, 30, atau 60 hari). Pengajar juga dapat menekan tombol <em>Hapus Berkas Sekarang</em> kapan saja atau menghapus seluruh akun dan data di halaman Pengaturan.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-slate-900">
            5. Akses Google OAuth Minimal
          </h2>
          <p className="mt-2">
            Login Google hanya meminta informasi profil dan email dasar. Akses ke Google Drive/Sheets menggunakan scope sempit (<code>drive.file</code>) dan Google Picker sehingga aplikasi hanya mengakses berkas spreadsheet yang dipilih secara eksplisit oleh Pengajar.
          </p>
        </section>
      </div>
    </div>
  );
}
