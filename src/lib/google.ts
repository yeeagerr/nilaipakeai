import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

export type SheetColumnMapping = {
  nameColumnIndex: number;
  refColumnIndex: number | null;
  questionColumns: Array<{ questionNo: number; columnIndex: number }>;
};

export async function saveGoogleIntegration(params: {
  userId: string;
  refreshToken: string;
  scopes: string;
}) {
  const encryptedRefreshToken = encryptSecret(params.refreshToken);
  await prisma.integration.upsert({
    where: {
      userId_provider: { userId: params.userId, provider: "google" },
    },
    update: {
      encryptedRefreshToken,
      scopes: params.scopes,
    },
    create: {
      userId: params.userId,
      provider: "google",
      encryptedRefreshToken,
      scopes: params.scopes,
    },
  });
}

export async function getGoogleAccessToken(userId: string): Promise<string> {
  // Prefer encrypted refresh token in Integration table, fallback to Auth.js Account row
  const integration = await prisma.integration.findUnique({
    where: { userId_provider: { userId, provider: "google" } },
  });

  let refreshToken: string | null = null;
  if (integration) {
    refreshToken = decryptSecret(integration.encryptedRefreshToken);
  } else {
    const account = await prisma.account.findFirst({
      where: { userId, provider: "google" },
      select: { refresh_token: true, access_token: true, expires_at: true },
    });
    if (account?.access_token && account.expires_at && account.expires_at * 1000 > Date.now() + 60_000) {
      return account.access_token;
    }
    refreshToken = account?.refresh_token ?? null;
  }

  if (!refreshToken) {
    throw new Error(
      "Akun Google belum terhubung dengan izin Google Sheets/Drive. Silakan hubungkan ulang akun Google Anda."
    );
  }

  const clientId = process.env.AUTH_GOOGLE_ID;
  const clientSecret = process.env.AUTH_GOOGLE_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET belum dikonfigurasi.");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gagal memperbarui token Google: ${body}`);
  }

  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

export async function readGoogleSheetValues(params: {
  accessToken: string;
  spreadsheetId: string;
  sheetName?: string;
}): Promise<{
  spreadsheetTitle: string;
  sheetName: string;
  headers: string[];
  rows: string[][];
}> {
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(params.spreadsheetId)}?fields=properties.title,sheets.properties`,
    {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    }
  );
  if (!metaRes.ok) {
    throw new Error(
      `Gagal membaca metadata Google Sheet (${metaRes.status}): ${await metaRes.text()}`
    );
  }

  const meta = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const targetSheet =
    params.sheetName ||
    meta.sheets?.[0]?.properties?.title ||
    "Form Responses 1";

  const valuesRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(params.spreadsheetId)}/values/${encodeURIComponent(targetSheet)}`,
    {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    }
  );

  if (!valuesRes.ok) {
    throw new Error(
      `Gagal membaca isi Google Sheet (${valuesRes.status}): ${await valuesRes.text()}`
    );
  }

  const valuesJson = (await valuesRes.json()) as { values?: string[][] };
  const allRows = valuesJson.values ?? [];
  const headers = allRows[0] ?? [];
  const rows = allRows.slice(1);

  return {
    spreadsheetTitle: meta.properties?.title ?? params.spreadsheetId,
    sheetName: targetSheet,
    headers,
    rows,
  };
}

export function autoDetectSheetMapping(
  headers: string[],
  questionCount: number
): SheetColumnMapping {
  let nameColumnIndex = 0;
  let refColumnIndex: number | null = null;
  const used = new Set<number>();

  headers.forEach((h, idx) => {
    const lower = h.toLowerCase();
    if (
      nameColumnIndex === 0 &&
      (lower.includes("nama") || lower.includes("name"))
    ) {
      nameColumnIndex = idx;
      used.add(idx);
    } else if (
      refColumnIndex === null &&
      (lower.includes("nis") ||
        lower.includes("nim") ||
        lower.includes("nomor induk") ||
        lower.includes("email"))
    ) {
      refColumnIndex = idx;
      used.add(idx);
    } else if (lower.includes("timestamp") || lower.includes("skor") || lower.includes("score")) {
      used.add(idx);
    }
  });

  used.add(nameColumnIndex);
  const candidateCols = headers
    .map((h, idx) => ({ h, idx }))
    .filter(({ idx }) => !used.has(idx));

  const questionColumns = Array.from({ length: questionCount }, (_, i) => ({
    questionNo: i + 1,
    columnIndex: candidateCols[i]?.idx ?? -1,
  })).filter((qc) => qc.columnIndex >= 0);

  return {
    nameColumnIndex,
    refColumnIndex,
    questionColumns,
  };
}

function columnIndexToLetter(colIndex: number): string {
  let temp = colIndex + 1;
  let letter = "";
  while (temp > 0) {
    const rem = (temp - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter;
}

/**
 * FR-F3: Write-back scores and feedback to source sheet by appending new columns
 * without overwriting existing columns, falling back to a new tab `KoreksiAI_Hasil` if needed.
 */
export async function writeBackToGoogleSheet(params: {
  accessToken: string;
  spreadsheetId: string;
  sheetName: string;
  rows: Array<{
    sourceRow: number; // 1-based sheet row (>= 2)
    studentName: string;
    studentRef: string;
    totalScore: number;
    maxTotalScore: number;
    flag: string;
    overallFeedback: string;
  }>;
}): Promise<{ targetTab: string; columnsAdded: number; rowsUpdated: number }> {
  const sheetData = await readGoogleSheetValues({
    accessToken: params.accessToken,
    spreadsheetId: params.spreadsheetId,
    sheetName: params.sheetName,
  });

  const existingColCount = sheetData.headers.length;
  const maxRow = Math.max(
    sheetData.rows.length + 1,
    ...params.rows.map((r) => r.sourceRow)
  );

  // Append 3 new columns after the last existing header so no existing data is overwritten
  const startColLetter = columnIndexToLetter(existingColCount);
  const endColLetter = columnIndexToLetter(existingColCount + 2);

  const grid: (string | number)[][] = Array.from({ length: maxRow }, () => [
    "",
    "",
    "",
  ]);
  grid[0] = ["KoreksiAI_Skor_Total", "KoreksiAI_Flag", "KoreksiAI_Feedback"];

  for (const r of params.rows) {
    if (r.sourceRow >= 2 && r.sourceRow <= maxRow) {
      grid[r.sourceRow - 1] = [r.totalScore, r.flag, r.overallFeedback];
    }
  }

  const range = `${params.sheetName}!${startColLetter}1:${endColLetter}${maxRow}`;
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(params.spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ values: grid }),
    }
  );

  if (updateRes.ok) {
    return {
      targetTab: params.sheetName,
      columnsAdded: 3,
      rowsUpdated: params.rows.length,
    };
  }

  // Fallback: create or write to tab KoreksiAI_Hasil
  const fallbackTab = "KoreksiAI_Hasil";
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(params.spreadsheetId)}:batchUpdate`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        requests: [{ addSheet: { properties: { title: fallbackTab } } }],
      }),
    }
  );

  const fallbackRows: (string | number)[][] = [
    ["Nama Siswa", "NIS/NIM", "Total Skor", "Skor Maks", "Flag", "Feedback"],
    ...params.rows.map((r) => [
      r.studentName,
      r.studentRef,
      r.totalScore,
      r.maxTotalScore,
      r.flag,
      r.overallFeedback,
    ]),
  ];

  const fbRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(params.spreadsheetId)}/values/${encodeURIComponent(`${fallbackTab}!A1`)}?valueInputOption=USER_ENTERED`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ values: fallbackRows }),
    }
  );

  if (!fbRes.ok) {
    throw new Error(`Gagal menulis hasil ke Google Sheets: ${await fbRes.text()}`);
  }

  return {
    targetTab: fallbackTab,
    columnsAdded: 6,
    rowsUpdated: params.rows.length,
  };
}
