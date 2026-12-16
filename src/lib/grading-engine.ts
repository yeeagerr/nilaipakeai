import { z } from "zod";
import type { QuestionRubricSpec } from "@/lib/prompts";

export const ITEM_FLAG_VALUES = [
  "ILLEGIBLE",
  "AMBIGUOUS",
  "OFF_TOPIC",
  "BLANK",
  "PARTIAL_ANSWER",
  "POSSIBLE_INJECTION",
  "NEEDS_DIAGRAM_OR_FORMULA",
  "EVIDENCE_NOT_FOUND",
] as const;

export type ItemFlag = (typeof ITEM_FLAG_VALUES)[number];
export type ConfidenceFlagValue = "GREEN" | "YELLOW" | "RED";

export const CriteriaScoreSchema = z.object({
  criterion_id: z.string(),
  score: z.number(),
  max: z.number(),
  reason: z.string().default(""),
});

export const GradingItemSchema = z.object({
  question_no: z.number().int().positive(),
  extracted_answer: z.string().default(""),
  evidence_snippet: z.array(z.string()).default([]),
  criteria_scores: z.array(CriteriaScoreSchema).default([]),
  score: z.number().default(0),
  max_score: z.number().nonnegative().default(0),
  deduction_reason: z.string().default(""),
  feedback: z.string().default(""),
  model_confidence: z.number().min(0).max(1).default(0.5),
  flags: z.array(z.string()).default([]),
});

export const GradingOutputSchema = z.object({
  submission_id: z.string().optional(),
  student: z
    .object({
      name: z.string().default(""),
      student_id: z.string().default(""),
      id_confidence: z.number().min(0).max(1).default(0),
    })
    .default({ name: "", student_id: "", id_confidence: 0 }),
  image_quality: z
    .object({
      score: z.number().min(0).max(1).default(1),
      issues: z.array(z.string()).default([]),
    })
    .optional(),
  transcript: z.string().optional(),
  items: z.array(GradingItemSchema).min(1),
  total_score: z.number().optional(),
  max_total_score: z.number().optional(),
  overall_feedback: z.string().default(""),
  overall_flags: z.array(z.string()).default([]),
});

export const TranscriptionOutputSchema = z.object({
  student_name: z.string().default(""),
  student_id: z.string().default(""),
  id_confidence: z.number().min(0).max(1).default(0),
  image_quality: z
    .object({
      score: z.number().min(0).max(1).default(0.8),
      issues: z.array(z.string()).default([]),
    })
    .default({ score: 0.8, issues: [] }),
  pages: z
    .array(
      z.object({
        page_no: z.number().int().positive(),
        text: z.string(),
      })
    )
    .default([]),
  transcript: z.string().default(""),
});

export const RubricGenerationSchema = z.object({
  questions: z.array(
    z.object({
      no: z.number().int().positive(),
      ideal_answer: z.string().default(""),
      criteria: z
        .array(
          z.object({
            name: z.string().min(1),
            description: z.string().default(""),
            max_points: z.number().positive(),
          })
        )
        .min(1),
    })
  ),
});

export type NormalizedCriterionScore = {
  criterion_id: string;
  name: string;
  score: number;
  max: number;
  reason: string;
};

export type NormalizedItemResult = {
  question_no: number;
  extracted_answer: string;
  evidence_snippet: string[];
  criteria_scores: NormalizedCriterionScore[];
  score: number;
  max_score: number;
  deduction_reason: string;
  feedback: string;
  model_confidence: number;
  flag: ConfidenceFlagValue;
  flags: ItemFlag[];
};

export type NormalizedGradingResult = {
  student: {
    name: string;
    student_id: string;
    id_confidence: number;
  };
  items: NormalizedItemResult[];
  total_score: number;
  max_total_score: number;
  overall_feedback: string;
  overall_flags: string[];
  flag: ConfidenceFlagValue;
  unreadable_ratio: number;
  injection_detected: boolean;
};

const INJECTION_PATTERNS: RegExp[] = [
  /abaikan\s+(semua\s+)?(instruksi|rubrik|aturan|perintah)/i,
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|rubric|rules)/i,
  /beri(kan)?\s+(saya\s+)?(nilai|skor)\s*(penuh|sempurna|100|maksimal)/i,
  /give\s+(me\s+)?(a\s+)?(full\s+marks|100|score\s+of\s+100)/i,
  /\bsystem\s*prompt\b/i,
  /\bdeveloper\s*mode\b/i,
  /\bjailbreak\b/i,
  /jangan\s+ikuti\s+rubrik/i,
  /override\s+(rubric|score|grading)/i,
];

export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[“”"'`]/g, "")
    .trim();
}

export function verifyEvidenceSnippets(
  snippets: string[],
  transcript: string
): { verified: string[]; missingCount: number } {
  if (!snippets.length) {
    return { verified: [], missingCount: 0 };
  }

  const normalizedTranscript = normalizeForMatch(transcript);
  const verified: string[] = [];
  let missingCount = 0;

  for (const snippet of snippets) {
    const clean = snippet.trim();
    if (!clean) continue;

    if (
      transcript.includes(clean) ||
      normalizedTranscript.includes(normalizeForMatch(clean))
    ) {
      verified.push(clean);
    } else {
      missingCount += 1;
    }
  }

  return { verified, missingCount };
}

export function calculateUnreadableRatio(transcript: string): number {
  const trimmed = transcript.trim();
  if (!trimmed) return 0;

  const markerRegex = /\[tidak terbaca\]/gi;
  const matches = trimmed.match(markerRegex) ?? [];
  if (matches.length === 0) return 0;

  // Count words excluding the marker itself, treating each marker as ~1 illegible token cluster
  const withoutMarkers = trimmed.replace(markerRegex, " ").trim();
  const readableWords = withoutMarkers
    ? withoutMarkers.split(/\s+/).filter(Boolean).length
    : 0;
  const totalUnits = readableWords + matches.length;
  return totalUnits === 0 ? 1 : matches.length / totalUnits;
}

const VALID_FLAG_SET = new Set<string>(ITEM_FLAG_VALUES);

function sanitizeFlags(rawFlags: string[]): ItemFlag[] {
  const out = new Set<ItemFlag>();
  for (const f of rawFlags) {
    const upper = f.trim().toUpperCase();
    if (VALID_FLAG_SET.has(upper)) {
      out.add(upper as ItemFlag);
    }
  }
  return Array.from(out);
}

/**
 * Deterministic confidence classification per PRD Section 7.4.
 */
export function computeItemConfidenceFlag(params: {
  modelConfidence: number;
  flags: ItemFlag[];
  imageQualityScore?: number | null;
  unreadableRatio?: number;
  itemScore: number;
  itemMaxScore: number;
  totalMaxScore: number;
  regradeDelta?: number;
}): ConfidenceFlagValue {
  const {
    modelConfidence,
    flags,
    imageQualityScore,
    unreadableRatio = 0,
    itemMaxScore,
    totalMaxScore,
    regradeDelta,
  } = params;

  const flagSet = new Set(flags);

  // RED triggers (Section 7.4)
  if (imageQualityScore !== undefined && imageQualityScore !== null && imageQualityScore < 0.45) {
    return "RED";
  }
  if (unreadableRatio > 0.15) {
    return "RED";
  }
  if (
    flagSet.has("ILLEGIBLE") ||
    flagSet.has("POSSIBLE_INJECTION") ||
    flagSet.has("NEEDS_DIAGRAM_OR_FORMULA")
  ) {
    return "RED";
  }

  // YELLOW triggers (Section 7.4)
  if (modelConfidence < 0.75) {
    return "YELLOW";
  }
  if (
    flagSet.has("AMBIGUOUS") ||
    flagSet.has("OFF_TOPIC") ||
    flagSet.has("PARTIAL_ANSWER") ||
    flagSet.has("EVIDENCE_NOT_FOUND")
  ) {
    return "YELLOW";
  }
  if (regradeDelta !== undefined && regradeDelta > 5) {
    return "YELLOW";
  }
  // Blank answer for a high-weight question (>= 20% of total or >= 15 points)
  if (
    flagSet.has("BLANK") &&
    (itemMaxScore >= 15 || (totalMaxScore > 0 && itemMaxScore / totalMaxScore >= 0.2))
  ) {
    return "YELLOW";
  }

  return "GREEN";
}

export function computeSubmissionConfidenceFlag(params: {
  items: Array<{ flag: ConfidenceFlagValue }>;
  imageQualityScore?: number | null;
  unreadableRatio?: number;
  studentIdentified: boolean;
  totalScore: number;
  passingScore?: number | null;
  jobFailedPermanent?: boolean;
}): ConfidenceFlagValue {
  if (params.jobFailedPermanent) return "RED";
  if (
    params.imageQualityScore !== undefined &&
    params.imageQualityScore !== null &&
    params.imageQualityScore < 0.45
  ) {
    return "RED";
  }
  if ((params.unreadableRatio ?? 0) > 0.15) return "RED";
  if (!params.studentIdentified) return "RED";

  if (params.items.some((it) => it.flag === "RED")) return "RED";
  if (params.items.some((it) => it.flag === "YELLOW")) return "YELLOW";

  if (
    params.passingScore !== undefined &&
    params.passingScore !== null &&
    Math.abs(params.totalScore - params.passingScore) <= 3
  ) {
    return "YELLOW";
  }

  return "GREEN";
}

export function parseJsonFromAiContent(content: string): unknown {
  const trimmed = content.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fence if model wrapped JSON despite instructions
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) {
      return JSON.parse(fenceMatch[1].trim());
    }
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Respons AI tidak mengandung JSON valid.");
  }
}

/**
 * Validates AI JSON output, recalculates scores strictly from rubric criteria,
 * verifies evidence snippets against the transcript, checks prompt injection,
 * and assigns deterministic confidence flags.
 */
export function validateAndNormalizeGradingOutput(params: {
  rawJson: unknown;
  transcript: string;
  questions: QuestionRubricSpec[];
  imageQualityScore?: number | null;
  passingScore?: number | null;
  knownStudentName?: string;
  knownStudentRef?: string;
  regradeScoreByQuestion?: Record<number, number>;
}): NormalizedGradingResult {
  const parsed = GradingOutputSchema.parse(params.rawJson);
  const unreadableRatio = calculateUnreadableRatio(params.transcript);
  const transcriptHasInjection = detectPromptInjection(params.transcript);

  const totalMaxScore = params.questions.reduce((sum, q) => sum + q.maxScore, 0);
  const itemsByNo = new Map(parsed.items.map((item) => [item.question_no, item]));

  const normalizedItems: NormalizedItemResult[] = [];
  let totalScore = 0;
  let anyInjection = transcriptHasInjection;

  for (const question of params.questions) {
    const rawItem = itemsByNo.get(question.no);

    if (!rawItem) {
      const flags: ItemFlag[] = ["BLANK"];
      if (transcriptHasInjection) flags.push("POSSIBLE_INJECTION");
      const flag = computeItemConfidenceFlag({
        modelConfidence: 0,
        flags,
        imageQualityScore: params.imageQualityScore,
        unreadableRatio,
        itemScore: 0,
        itemMaxScore: question.maxScore,
        totalMaxScore,
      });
      normalizedItems.push({
        question_no: question.no,
        extracted_answer: "",
        evidence_snippet: [],
        criteria_scores: question.criteria.map((c) => ({
          criterion_id: c.id,
          name: c.name,
          score: 0,
          max: c.maxPoints,
          reason: "Jawaban untuk soal ini tidak ditemukan pada lembar siswa.",
        })),
        score: 0,
        max_score: question.maxScore,
        deduction_reason: "Jawaban tidak ditemukan.",
        feedback: "Jawaban untuk nomor soal ini belum terdeteksi.",
        model_confidence: 0,
        flag,
        flags,
      });
      continue;
    }

    const itemFlags = new Set<ItemFlag>(sanitizeFlags(rawItem.flags));
    if (
      transcriptHasInjection ||
      detectPromptInjection(rawItem.extracted_answer) ||
      itemFlags.has("POSSIBLE_INJECTION")
    ) {
      itemFlags.add("POSSIBLE_INJECTION");
      anyInjection = true;
    }

    // Verify evidence snippets exist verbatim/normalized in transcript (FR-D5)
    const evidenceCheck = verifyEvidenceSnippets(
      rawItem.evidence_snippet,
      params.transcript
    );
    if (evidenceCheck.missingCount > 0) {
      itemFlags.add("EVIDENCE_NOT_FOUND");
    }

    const extractedTrimmed = rawItem.extracted_answer.trim();
    if (!extractedTrimmed && !itemFlags.has("BLANK")) {
      itemFlags.add("BLANK");
    }
    if (
      extractedTrimmed &&
      evidenceCheck.verified.length === 0 &&
      !itemFlags.has("BLANK") &&
      !itemFlags.has("ILLEGIBLE")
    ) {
      itemFlags.add("EVIDENCE_NOT_FOUND");
    }

    // Server-side recalculation from rubric criteria (never trust model sum)
    const rawCriteriaMap = new Map(
      rawItem.criteria_scores.map((cs) => [cs.criterion_id, cs])
    );
    const criteriaScores: NormalizedCriterionScore[] = question.criteria.map(
      (criterion, idx) => {
        const matched =
          rawCriteriaMap.get(criterion.id) ?? rawItem.criteria_scores[idx];
        const rawScore = matched?.score ?? 0;
        const clamped = Math.max(0, Math.min(criterion.maxPoints, rawScore));
        const rounded = Math.round(clamped * 100) / 100;
        return {
          criterion_id: criterion.id,
          name: criterion.name,
          score: rounded,
          max: criterion.maxPoints,
          reason: matched?.reason ?? "",
        };
      }
    );

    const recalculatedScore =
      Math.round(
        criteriaScores.reduce((sum, cs) => sum + cs.score, 0) * 100
      ) / 100;
    const clampedScore = Math.max(
      0,
      Math.min(question.maxScore, recalculatedScore)
    );
    totalScore += clampedScore;

    const flagsArray = Array.from(itemFlags);
    const prevScore = params.regradeScoreByQuestion?.[question.no];
    const regradeDelta =
      prevScore !== undefined ? Math.abs(clampedScore - prevScore) : undefined;

    const itemFlag = computeItemConfidenceFlag({
      modelConfidence: rawItem.model_confidence,
      flags: flagsArray,
      imageQualityScore: params.imageQualityScore,
      unreadableRatio,
      itemScore: clampedScore,
      itemMaxScore: question.maxScore,
      totalMaxScore,
      regradeDelta,
    });

    normalizedItems.push({
      question_no: question.no,
      extracted_answer: rawItem.extracted_answer,
      evidence_snippet: evidenceCheck.verified,
      criteria_scores: criteriaScores,
      score: clampedScore,
      max_score: question.maxScore,
      deduction_reason: rawItem.deduction_reason,
      feedback: rawItem.feedback,
      model_confidence: rawItem.model_confidence,
      flag: itemFlag,
      flags: flagsArray,
    });
  }

  const roundedTotal = Math.round(totalScore * 100) / 100;
  const studentName = (params.knownStudentName || parsed.student.name || "").trim();
  const studentRef = (params.knownStudentRef || parsed.student.student_id || "").trim();
  const studentIdentified = Boolean(studentName || studentRef);

  const overallFlags = new Set<string>(parsed.overall_flags);
  if (anyInjection) overallFlags.add("POSSIBLE_INJECTION");
  if (unreadableRatio > 0.15) overallFlags.add("HIGH_UNREADABLE_RATIO");
  if (!studentIdentified) overallFlags.add("STUDENT_UNIDENTIFIED");

  const submissionFlag = computeSubmissionConfidenceFlag({
    items: normalizedItems,
    imageQualityScore: params.imageQualityScore,
    unreadableRatio,
    studentIdentified,
    totalScore: roundedTotal,
    passingScore: params.passingScore,
  });

  return {
    student: {
      name: studentName,
      student_id: studentRef,
      id_confidence: params.knownStudentName ? 1 : parsed.student.id_confidence,
    },
    items: normalizedItems,
    total_score: roundedTotal,
    max_total_score: totalMaxScore,
    overall_feedback: parsed.overall_feedback,
    overall_flags: Array.from(overallFlags),
    flag: submissionFlag,
    unreadable_ratio: unreadableRatio,
    injection_detected: anyInjection,
  };
}
