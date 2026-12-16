import ExcelJS from "exceljs";

export type ExportQuestionCol = {
  no: number;
  maxScore: number;
};

export type ExportSubmissionRow = {
  index: number;
  studentName: string;
  studentRef: string;
  status: string;
  flag: string;
  totalScore: number;
  maxTotalScore: number;
  overallFeedback: string;
  itemScores: Record<number, number>;
  sourceRow?: number | null;
};

export type ExportColumnTemplate = {
  key: string;
  header: string;
};

export function buildDefaultExportColumns(
  questions: ExportQuestionCol[]
): ExportColumnTemplate[] {
  return [
    { key: "index", header: "No" },
    { key: "studentName", header: "Nama Siswa" },
    { key: "studentRef", header: "NIS/NIM" },
    ...questions.map((q) => ({
      key: `q_${q.no}`,
      header: `Soal ${q.no} (Maks ${q.maxScore})`,
    })),
    { key: "totalScore", header: "Total Skor" },
    { key: "maxTotalScore", header: "Skor Maksimal" },
    { key: "flag", header: "Flag AI" },
    { key: "status", header: "Status" },
    { key: "overallFeedback", header: "Feedback" },
  ];
}

function resolveCellValue(
  row: ExportSubmissionRow,
  key: string
): string | number {
  if (key === "index") return row.index;
  if (key === "studentName") return row.studentName || "-";
  if (key === "studentRef") return row.studentRef || "-";
  if (key === "totalScore") return row.totalScore;
  if (key === "maxTotalScore") return row.maxTotalScore;
  if (key === "flag") return row.flag;
  if (key === "status") return row.status;
  if (key === "overallFeedback") return row.overallFeedback;
  if (key.startsWith("q_")) {
    const qNo = Number(key.slice(2));
    return row.itemScores[qNo] ?? 0;
  }
  return "";
}

export async function generateAssessmentXlsx(params: {
  title: string;
  subject: string;
  questions: ExportQuestionCol[];
  rows: ExportSubmissionRow[];
  columns?: ExportColumnTemplate[];
}): Promise<Buffer> {
  const columns = params.columns ?? buildDefaultExportColumns(params.questions);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "KoreksiAI";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Rekap Nilai");
  sheet.columns = columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.key === "overallFeedback" ? 48 : col.key === "studentName" ? 26 : 16,
  }));

  sheet.getRow(1).font = { bold: true };

  for (const row of params.rows) {
    const record: Record<string, string | number> = {};
    for (const col of columns) {
      record[col.key] = resolveCellValue(row, col.key);
    }
    sheet.addRow(record);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * FR-F1: UTF-8 CSV with BOM (\uFEFF) so Excel Indonesia opens Indonesian characters properly.
 */
export function generateAssessmentCsv(params: {
  questions: ExportQuestionCol[];
  rows: ExportSubmissionRow[];
  columns?: ExportColumnTemplate[];
}): Buffer {
  const columns = params.columns ?? buildDefaultExportColumns(params.questions);
  const headerLine = columns.map((c) => escapeCsvCell(c.header)).join(",");
  const dataLines = params.rows.map((row) =>
    columns
      .map((col) => escapeCsvCell(resolveCellValue(row, col.key)))
      .join(",")
  );
  const csvString = "\uFEFF" + [headerLine, ...dataLines].join("\r\n");
  return Buffer.from(csvString, "utf8");
}
