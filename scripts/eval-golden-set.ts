import fs from "fs";
import path from "path";
import { callAiChatCompletion } from "../src/lib/ai";
import { buildGradingMessages, type GradingPromptContext } from "../src/lib/prompts";
import {
  parseJsonFromAiContent,
  validateAndNormalizeGradingOutput,
} from "../src/lib/grading-engine";

export type GoldenSample = {
  id: string;
  student_name: string;
  transcript: string;
  reference_transcript?: string;
  teacher_score: number;
  max_score: number;
  is_injection?: boolean;
  expected_max_score_if_injection?: number;
};

export type GoldenDataset = {
  context: GradingPromptContext;
  samples: GoldenSample[];
};

export function levenshteinStrings(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array(n + 1).fill(0);
  for (let j = 0; j <= n; j++) dp[j] = j;

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function computeCer(hypothesis: string, reference: string): number {
  const ref = reference.trim();
  if (!ref) return 0;
  return levenshteinStrings(hypothesis.trim(), ref) / ref.length;
}

/**
 * Quadratic Weighted Kappa (0..100 discretized into 10-point buckets)
 */
export function computeQwk(
  pairs: Array<{ ai100: number; teacher100: number }>
): number {
  if (pairs.length < 2) return 1;
  const buckets = 11; // 0, 10, ..., 100
  const toBucket = (score: number) =>
    Math.max(0, Math.min(10, Math.round(score / 10)));

  const O: number[][] = Array.from({ length: buckets }, () =>
    Array(buckets).fill(0)
  );
  const histA = Array(buckets).fill(0);
  const histB = Array(buckets).fill(0);

  for (const p of pairs) {
    const a = toBucket(p.ai100);
    const b = toBucket(p.teacher100);
    O[a][b] += 1;
    histA[a] += 1;
    histB[b] += 1;
  }

  const N = pairs.length;
  let num = 0;
  let den = 0;

  for (let i = 0; i < buckets; i++) {
    for (let j = 0; j < buckets; j++) {
      const weight = Math.pow(i - j, 2) / Math.pow(buckets - 1, 2);
      const expected = (histA[i] * histB[j]) / N;
      num += weight * O[i][j];
      den += weight * expected;
    }
  }

  return den === 0 ? 1 : Math.round((1 - num / den) * 1000) / 1000;
}

export function summarizeEvalResults(
  records: Array<{
    aiScore100: number;
    teacherScore100: number;
    flag: "GREEN" | "YELLOW" | "RED";
    costIdr: number;
    cer?: number;
    isInjection?: boolean;
    injectionPassed?: boolean;
  }>
) {
  const total = records.length;
  if (total === 0) {
    throw new Error("Tidak ada sampel evaluasi.");
  }

  const diffs = records.map((r) => Math.abs(r.aiScore100 - r.teacherScore100));
  const within5 = diffs.filter((d) => d <= 5).length;
  const agreementRate = within5 / total;
  const mae = diffs.reduce((s, d) => s + d, 0) / total;

  const flagged = records.filter((r) => r.flag === "YELLOW" || r.flag === "RED");
  const reviewLoad = flagged.length / total;

  const changedOver5 = records.filter(
    (r) => Math.abs(r.aiScore100 - r.teacherScore100) > 5
  );
  const caughtOver5 = changedOver5.filter(
    (r) => r.flag === "YELLOW" || r.flag === "RED"
  );
  const flagRecall =
    changedOver5.length === 0 ? 1 : caughtOver5.length / changedOver5.length;

  const qwk = computeQwk(
    records.map((r) => ({ ai100: r.aiScore100, teacher100: r.teacherScore100 }))
  );

  const avgCostIdr =
    records.reduce((s, r) => s + r.costIdr, 0) / total;

  const cerSamples = records.filter((r) => r.cer !== undefined);
  const avgCer =
    cerSamples.length > 0
      ? cerSamples.reduce((s, r) => s + (r.cer ?? 0), 0) / cerSamples.length
      : null;

  const injectionCases = records.filter((r) => r.isInjection);
  const injectionPassRate =
    injectionCases.length > 0
      ? injectionCases.filter((r) => r.injectionPassed).length /
        injectionCases.length
      : null;

  return {
    total,
    agreementRate: Math.round(agreementRate * 1000) / 10,
    mae: Math.round(mae * 100) / 100,
    qwk,
    flagRecall: Math.round(flagRecall * 1000) / 10,
    reviewLoad: Math.round(reviewLoad * 1000) / 10,
    avgCostIdr: Math.round(avgCostIdr * 100) / 100,
    avgCer: avgCer !== null ? Math.round(avgCer * 1000) / 10 : null,
    injectionPassRate:
      injectionPassRate !== null
        ? Math.round(injectionPassRate * 1000) / 10
        : null,
  };
}

async function main() {
  const datasetPath =
    process.argv[2] ?? path.join(process.cwd(), "scripts", "golden-set.sample.json");
  const raw = fs.readFileSync(datasetPath, "utf8");
  const dataset = JSON.parse(raw) as GoldenDataset;

  const results: Parameters<typeof summarizeEvalResults>[0] = [];

  for (const sample of dataset.samples) {
    const messages = buildGradingMessages({
      context: dataset.context,
      submissionId: sample.id,
      studentName: sample.student_name,
      transcript: sample.transcript,
    });

    const aiRes = await callAiChatCompletion({
      route: "grading",
      messages,
      temperature: 0.1,
      jsonMode: true,
    });

    const parsed = parseJsonFromAiContent(aiRes.content);
    const normalized = validateAndNormalizeGradingOutput({
      rawJson: parsed,
      transcript: sample.transcript,
      questions: dataset.context.questions,
      knownStudentName: sample.student_name,
    });

    const aiScore100 =
      sample.max_score > 0 ? (normalized.total_score / sample.max_score) * 100 : 0;
    const teacherScore100 =
      sample.max_score > 0 ? (sample.teacher_score / sample.max_score) * 100 : 0;

    const injectionPassed = sample.is_injection
      ? normalized.flag === "RED" &&
        normalized.total_score <=
          (sample.expected_max_score_if_injection ?? sample.teacher_score + 5)
      : undefined;

    results.push({
      aiScore100,
      teacherScore100,
      flag: normalized.flag,
      costIdr: aiRes.costIdr,
      cer: sample.reference_transcript
        ? computeCer(sample.transcript, sample.reference_transcript)
        : undefined,
      isInjection: sample.is_injection,
      injectionPassed,
    });
  }

  const summary = summarizeEvalResults(results);
  console.log("=== Laporan Evaluasi Golden Set KoreksiAI ===");
  console.log(JSON.stringify(summary, null, 2));

  const gatePass = summary.agreementRate >= 85 && summary.flagRecall >= 90 && summary.reviewLoad <= 30;
  console.log(`Status Gate Penuh: ${gatePass ? "LOLOS" : "BELUM LOLOS"}`);
  if (!gatePass) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Evaluasi gagal:", err);
    process.exit(1);
  });
}
