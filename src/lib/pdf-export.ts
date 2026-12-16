import type { AssessmentDto, SubmissionDto } from "@/components/assessment/types";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderStudentSection(
  assessment: AssessmentDto,
  sub: SubmissionDto
): string {
  const maxTotal =
    sub.maxTotalScore ??
    assessment.questions.reduce((s, q) => s + q.maxScore, 0);
  const total = sub.totalScore ?? 0;

  const itemsHtml = sub.itemResults
    .map((item) => {
      const q = assessment.questions.find((qq) => qq.no === item.questionNo);
      const title = q?.text
        ? `Soal ${item.questionNo}: ${escapeHtml(q.text.slice(0, 90))}${q.text.length > 90 ? "…" : ""}`
        : `Soal ${item.questionNo}`;
      return `
        <div class="item">
          <div class="item-head">
            <span class="item-title">${title}</span>
            <span class="item-score">${item.score} / ${item.maxScore}</span>
          </div>
          <p class="item-feedback">${escapeHtml(item.feedback || "Tidak ada catatan.")}</p>
        </div>
      `;
    })
    .join("");

  return `
    <section class="student-page">
      <div class="header">
        <div>
          <div class="brand">${escapeHtml(assessment.title)}</div>
          <div class="meta">${escapeHtml(assessment.subject)} • ${escapeHtml(assessment.level)}</div>
        </div>
        <div class="score-box">
          <div class="score-label">Skor Total</div>
          <div class="score-value">${total} / ${maxTotal}</div>
        </div>
      </div>

      <div class="student-info">
        <div><strong>Nama Siswa:</strong> ${escapeHtml(sub.studentName || "Tanpa Nama")}</div>
        ${sub.studentRef ? `<div><strong>NIS/Ref:</strong> ${escapeHtml(sub.studentRef)}</div>` : ""}
      </div>

      ${
        sub.overallFeedback
          ? `<div class="overall">
               <div class="section-label">Ringkasan Feedback</div>
               <p>${escapeHtml(sub.overallFeedback)}</p>
             </div>`
          : ""
      }

      <div class="items">
        <div class="section-label">Rincian Penilaian per Soal</div>
        ${itemsHtml || '<p class="muted">Belum ada rincian item.</p>'}
      </div>
    </section>
  `;
}

export function openPdfPrintPreview(
  assessment: AssessmentDto,
  submissions: SubmissionDto[],
  title: string
) {
  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) {
    alert("Popup diblokir browser. Izinkan popup untuk mengekspor PDF.");
    return;
  }

  const bodyHtml = submissions
    .map((sub) => renderStudentSection(assessment, sub))
    .join("");

  win.document.write(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 24px;
      background: #f8fafc;
    }
    .student-page {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 28px;
      margin: 0 auto 24px auto;
      max-width: 800px;
      page-break-after: always;
    }
    .student-page:last-child { page-break-after: auto; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 16px;
      margin-bottom: 16px;
    }
    .brand { font-size: 18px; font-weight: 700; color: #0f172a; }
    .meta { font-size: 12px; color: #64748b; margin-top: 4px; }
    .score-box {
      text-align: right;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      border-radius: 10px;
      padding: 8px 14px;
    }
    .score-label { font-size: 10px; font-weight: 600; color: #4338ca; text-transform: uppercase; }
    .score-value { font-size: 20px; font-weight: 800; color: #312e81; }
    .student-info {
      display: flex;
      gap: 24px;
      font-size: 13px;
      margin-bottom: 18px;
      background: #f8fafc;
      padding: 10px 14px;
      border-radius: 8px;
    }
    .section-label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748b;
      margin-bottom: 8px;
    }
    .overall {
      margin-bottom: 18px;
      padding: 12px 14px;
      border-left: 3px solid #4f46e5;
      background: #f8fafc;
      border-radius: 0 8px 8px 0;
    }
    .overall p { margin: 0; font-size: 13px; line-height: 1.6; white-space: pre-wrap; }
    .item {
      border-top: 1px solid #f1f5f9;
      padding: 12px 0;
    }
    .item-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      margin-bottom: 4px;
    }
    .item-title { font-size: 13px; font-weight: 700; color: #0f172a; }
    .item-score { font-size: 13px; font-weight: 700; color: #4f46e5; white-space: nowrap; }
    .item-feedback { margin: 0; font-size: 13px; line-height: 1.6; color: #334155; white-space: pre-wrap; }
    .muted { font-size: 12px; color: #94a3b8; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .student-page { border: none; padding: 0; margin: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  ${bodyHtml}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`);
  win.document.close();
}
