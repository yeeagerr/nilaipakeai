import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB (FR-C5)
export const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB (FR-C5)
export const MAX_PAGES_PER_STUDENT = 10; // (FR-C5)
export const MAX_SUBMISSIONS_PER_BATCH = 200; // (FR-C5)

export const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/heic",
  "image/heif",
  "image/webp",
]);

export const ALLOWED_DOC_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export function validateUploadFile(params: {
  filename: string;
  mime: string;
  bytes: number;
}): { ok: true; kind: "IMAGE" | "PDF" | "DOCX" } | { ok: false; error: string } {
  const lower = params.filename.toLowerCase();
  const mime = params.mime.toLowerCase();

  if (
    ALLOWED_IMAGE_MIMES.has(mime) ||
    /\.(jpe?g|png|heic|heif|webp)$/.test(lower)
  ) {
    if (params.bytes > MAX_IMAGE_BYTES) {
      return {
        ok: false,
        error: `Ukuran gambar "${params.filename}" melebihi batas maksimal 10 MB.`,
      };
    }
    return { ok: true, kind: "IMAGE" };
  }

  if (mime === "application/pdf" || lower.endsWith(".pdf")) {
    if (params.bytes > MAX_PDF_BYTES) {
      return {
        ok: false,
        error: `Ukuran PDF "${params.filename}" melebihi batas maksimal 25 MB.`,
      };
    }
    return { ok: true, kind: "PDF" };
  }

  if (
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    lower.endsWith(".docx")
  ) {
    if (params.bytes > MAX_PDF_BYTES) {
      return {
        ok: false,
        error: `Ukuran DOCX "${params.filename}" melebihi batas maksimal 25 MB.`,
      };
    }
    return { ok: true, kind: "DOCX" };
  }

  return {
    ok: false,
    error: `Format berkas "${params.filename}" tidak didukung. Gunakan PDF, DOCX, JPG, PNG, atau HEIC.`,
  };
}

export async function extractPdfContent(buffer: Buffer): Promise<{
  text: string;
  pageCount: number;
  isScanned: boolean;
  pageImages: Buffer[];
}> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const textResult = await parser.getText();
    const cleaned = textResult.text.trim();
    const pageCount = Math.max(1, textResult.total || textResult.pages.length || 1);
    // If average extracted characters per page is < 40, treat as scanned PDF needing OCR
    const isScanned = cleaned.length / pageCount < 40;

    const pageImages: Buffer[] = [];
    if (isScanned) {
      const shotResult = await parser.getScreenshot({
        scale: 1.5,
        imageBuffer: true,
        first: Math.min(pageCount, MAX_PAGES_PER_STUDENT),
      });
      for (const p of shotResult.pages) {
        if (p.data) {
          pageImages.push(Buffer.from(p.data));
        }
      }
    }

    return {
      text: cleaned,
      pageCount,
      isScanned,
      pageImages,
    };
  } finally {
    await parser.destroy();
  }
}

export async function extractDocxText(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value.trim();
}

export function inferStudentFromFilename(filename: string): {
  studentName: string;
  studentRef: string;
  pageOrderHint: number | null;
} {
  const base = filename.replace(/\.[^.]+$/, "");
  // Extract trailing page hint like _p1, _page2, -hal2, (1)
  let pageOrderHint: number | null = null;
  const pageMatch = base.match(/(?:_|-|\s)(?:p|page|hal|halaman)?(\d{1,2})$/i);
  let cleanBase = base;
  if (pageMatch?.[1] && /p|page|hal/i.test(pageMatch[0])) {
    pageOrderHint = Number(pageMatch[1]);
    cleanBase = base.slice(0, pageMatch.index);
  }

  const tokens = cleanBase
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  let studentRef = "";
  const nameTokens: string[] = [];

  for (const tok of tokens) {
    if (!studentRef && /^\d{4,}$/.test(tok)) {
      studentRef = tok;
    } else {
      nameTokens.push(tok);
    }
  }

  return {
    studentName: nameTokens.join(" "),
    studentRef,
    pageOrderHint,
  };
}

export type RosterEntry = {
  studentName: string;
  studentRef: string;
};

export function parseClassRosterCsv(csvText: string): RosterEntry[] {
  const clean = csvText.replace(/^\uFEFF/, "").trim();
  if (!clean) return [];

  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const splitRow = (line: string) => {
    const sep = line.includes(";") && !line.includes(",") ? ";" : ",";
    return line.split(sep).map((cell) => cell.replace(/^"|"$/g, "").trim());
  };

  const firstCells = splitRow(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCells.some((c) => c.includes("nama") || c.includes("name")) ||
    firstCells.some((c) => c.includes("nis") || c.includes("nim") || c.includes("id"));

  let nameCol = 0;
  let refCol = 1;
  let startIdx = 0;

  if (hasHeader) {
    startIdx = 1;
    const foundName = firstCells.findIndex(
      (c) => c.includes("nama") || c.includes("name")
    );
    const foundRef = firstCells.findIndex(
      (c) => c.includes("nis") || c.includes("nim") || c.includes("id")
    );
    if (foundName >= 0) nameCol = foundName;
    if (foundRef >= 0) refCol = foundRef;
  }

  const entries: RosterEntry[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cells = splitRow(lines[i]);
    const studentName = (cells[nameCol] ?? "").trim();
    const studentRef = (cells[refCol] ?? "").trim();
    if (studentName || studentRef) {
      entries.push({ studentName, studentRef });
    }
  }
  return entries;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array(n + 1).fill(0)
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

export function fuzzyMatchRoster(
  name: string,
  ref: string,
  roster: RosterEntry[]
): { entry: RosterEntry; confidence: number } | null {
  if (roster.length === 0) return null;

  const cleanRef = ref.trim().toLowerCase();
  if (cleanRef) {
    const exactRef = roster.find(
      (r) => r.studentRef.trim().toLowerCase() === cleanRef
    );
    if (exactRef) return { entry: exactRef, confidence: 1.0 };
  }

  const cleanName = name.trim().toLowerCase();
  if (!cleanName) return null;

  let best: { entry: RosterEntry; confidence: number } | null = null;
  for (const entry of roster) {
    const candidate = entry.studentName.trim().toLowerCase();
    if (!candidate) continue;
    const maxLen = Math.max(cleanName.length, candidate.length);
    const dist = levenshtein(cleanName, candidate);
    const sim = maxLen === 0 ? 0 : 1 - dist / maxLen;
    if (sim >= 0.72 && (!best || sim > best.confidence)) {
      best = { entry, confidence: Math.round(sim * 100) / 100 };
    }
  }

  return best;
}
