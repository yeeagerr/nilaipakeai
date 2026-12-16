import nodemailer from "nodemailer";

function getTransporter() {
  const server = process.env.EMAIL_SERVER;
  if (!server) return null;
  return nodemailer.createTransport(server);
}

export async function sendBatchCompletedEmail(params: {
  to: string;
  teacherName?: string | null;
  assessmentId: string;
  assessmentTitle: string;
  totalSubmissions: number;
  redCount: number;
  yellowCount: number;
  greenCount: number;
  failedCount: number;
}) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const reviewUrl = `${appUrl}/assessments/${params.assessmentId}?tab=review`;
  const transporter = getTransporter();

  const subject =
    params.failedCount > 0
      ? `[KoreksiAI] Koreksi selesai sebagian: ${params.assessmentTitle}`
      : `[KoreksiAI] Koreksi selesai: ${params.assessmentTitle}`;

  const text = [
    `Halo ${params.teacherName || "Pengajar"},`,
    "",
    `Proses koreksi otomatis untuk penilaian "${params.assessmentTitle}" telah selesai.`,
    "",
    `Ringkasan (${params.totalSubmissions} siswa):`,
    `- Perlu Tinjauan Wajib (Merah): ${params.redCount}`,
    `- Perlu Cek Singkat (Kuning): ${params.yellowCount}`,
    `- Siap Disetujui (Hijau): ${params.greenCount}`,
    params.failedCount > 0
      ? `- Gagal Permanen (kredit sudah di-refund otomatis): ${params.failedCount}`
      : "",
    "",
    `Buka layar Review sekarang: ${reviewUrl}`,
    "",
    "Catatan: Nilai yang dihasilkan AI adalah usulan dan tetap memerlukan konfirmasi Anda sebelum finalisasi.",
  ]
    .filter(Boolean)
    .join("\n");

  if (!transporter) {
    console.log(`[email:dry-run] To=${params.to} Subject="${subject}"\n${text}`);
    return;
  }

  await transporter.sendMail({
    from: process.env.EMAIL_FROM ?? "noreply@koreksiai.local",
    to: params.to,
    subject,
    text,
  });
}

export async function sendPaymentInvoiceEmail(params: {
  to: string;
  name?: string | null;
  packageCode: string;
  credits: number;
  amountIdr: number;
  gatewayRef: string;
}) {
  const transporter = getTransporter();
  const subject = `[KoreksiAI] Pembayaran berhasil (${params.gatewayRef})`;
  const text = [
    `Halo ${params.name || "Pengajar"},`,
    "",
    `Terima kasih! Pembayaran Anda untuk paket ${params.packageCode} sebesar Rp${params.amountIdr.toLocaleString("id-ID")} telah berhasil dikonfirmasi.`,
    `${params.credits} kredit telah ditambahkan ke akun Anda.`,
    `Nomor referensi: ${params.gatewayRef}`,
  ].join("\n");

  if (!transporter) {
    console.log(`[email:dry-run] To=${params.to} Subject="${subject}"\n${text}`);
    return;
  }

  await transporter.sendMail({
    from: process.env.EMAIL_FROM ?? "noreply@koreksiai.local",
    to: params.to,
    subject,
    text,
  });
}
