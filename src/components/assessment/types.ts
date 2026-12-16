export type CriterionDto = {
  id: string;
  questionId: string;
  name: string;
  description: string;
  maxPoints: number;
  order: number;
};

export type QuestionDto = {
  id: string;
  no: number;
  text: string;
  idealAnswer: string;
  maxScore: number;
};

export type RubricVersionDto = {
  id: string;
  version: number;
  status: "DRAFT" | "APPROVED";
  criteria: CriterionDto[];
};

export type AssessmentDto = {
  id: string;
  title: string;
  subject: string;
  level: string;
  scale: "NUMERIC_100" | "DESCRIPTIVE";
  passingScore: number | null;
  feedbackStyle: string;
  feedbackLength: string;
  status: string;
  rubricVersionId: string | null;
  retentionDays: number;
  sheetSpreadsheetId: string | null;
  sheetName: string | null;
  finalizedAt: string | null;
  questions: QuestionDto[];
  rubricVersions: RubricVersionDto[];
  rosterEntries: Array<{ id: string; studentName: string; studentRef: string }>;
  _count: { submissions: number };
};

export type SubmissionFileDto = {
  id: string;
  pageNo: number;
  mime: string;
  qualityScore: number | null;
  qualityIssues: string[];
  purgedAt: string | null;
};

export type CriteriaScoreDto = {
  criterion_id: string;
  name?: string;
  score: number;
  max: number;
  reason?: string;
};

export type ItemResultDto = {
  id: string;
  questionNo: number;
  extractedAnswer: string;
  score: number;
  maxScore: number;
  criteriaScores: CriteriaScoreDto[];
  evidence: string[];
  deductionReason: string;
  feedback: string;
  modelConfidence: number;
  flag: "GREEN" | "YELLOW" | "RED";
  flags: string[];
  reviewStatus: "PENDING" | "APPROVED" | "EDITED" | "FLAGGED";
};

export type SubmissionDto = {
  id: string;
  studentName: string;
  studentRef: string;
  idConfidence: number;
  source: "PDF" | "DOCX" | "IMAGE" | "SHEET";
  sourceRow: number | null;
  sourceFilename: string | null;
  status: string;
  flag: "GREEN" | "YELLOW" | "RED";
  imageQuality: number | null;
  imageQualityIssues: string[];
  transcript: string | null;
  rawText: string | null;
  totalScore: number | null;
  maxTotalScore: number | null;
  overallFeedback: string | null;
  overallFlags: string[];
  creditCost: number;
  errorMessage: string | null;
  files: SubmissionFileDto[];
  itemResults: ItemResultDto[];
};
