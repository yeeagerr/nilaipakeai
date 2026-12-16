import { prisma } from "@/lib/prisma";
import { callAiChatCompletion } from "@/lib/ai";
import {
  buildGradingMessages,
  buildRubricGenerationMessages,
  buildTranscriptionMessages,
  PROMPT_VERSION,
  type QuestionRubricSpec,
} from "@/lib/prompts";
import {
  parseJsonFromAiContent,
  RubricGenerationSchema,
  TranscriptionOutputSchema,
  validateAndNormalizeGradingOutput,
} from "@/lib/grading-engine";
import { refundCredits } from "@/lib/credits";
import {
  extractDocxText,
  extractPdfContent,
  fuzzyMatchRoster,
  MAX_PAGES_PER_STUDENT,
} from "@/lib/documents";
import { preprocessImage } from "@/lib/image";
import {
  deletePrivateObject,
  getPrivateObjectBuffer,
  uploadPrivateObject,
} from "@/lib/s3";
import { sendBatchCompletedEmail } from "@/lib/email";
import { trackEvent } from "@/lib/analytics";
import { writeAuditLog } from "@/lib/audit";
import type { Prisma } from "@prisma/client";

export async function runRubricGeneration(params: {
  assessmentId: string;
  userId: string;
}) {
  const assessment = await prisma.assessment.findFirst({
    where: { id: params.assessmentId, ownerId: params.userId },
    include: { questions: { orderBy: { no: "asc" } } },
  });
  if (!assessment) {
    throw new Error("Penilaian tidak ditemukan.");
  }
  if (assessment.questions.length === 0) {
    throw new Error("Tambahkan minimal 1 soal sebelum membuat rubrik otomatis.");
  }

  const messages = buildRubricGenerationMessages({
    title: assessment.title,
    subject: assessment.subject,
    level: assessment.level,
    questions: assessment.questions.map((q) => ({
      no: q.no,
      text: q.text,
      idealAnswer: q.idealAnswer,
      maxScore: q.maxScore,
    })),
  });

  const aiResult = await callAiChatCompletion({
    route: "rubric",
    messages,
    temperature: 0.2,
    jsonMode: true,
  });

  const parsedJson = parseJsonFromAiContent(aiResult.content);
  const validated = RubricGenerationSchema.parse(parsedJson);

  const latestVersion = await prisma.rubricVersion.findFirst({
    where: { assessmentId: assessment.id },
    orderBy: { version: "desc" },
    select: { version: true },
  });

  const nextVersionNumber = (latestVersion?.version ?? 0) + 1;

  const createdRubric = await prisma.$transaction(async (tx) => {
    const rubric = await tx.rubricVersion.create({
      data: {
        assessmentId: assessment.id,
        version: nextVersionNumber,
        status: "DRAFT",
      },
    });

    for (const q of assessment.questions) {
      const genQ = validated.questions.find((item) => item.no === q.no);
      if (!genQ) {
        await tx.criterion.create({
          data: {
            rubricVersionId: rubric.id,
            questionId: q.id,
            name: "Ketepatan & Kelengkapan Jawaban",
            description: "Kesesuaian konsep dan kelengkapan argumen terhadap kunci jawaban.",
            maxPoints: q.maxScore,
            order: 0,
          },
        });
        continue;
      }

      if (!q.idealAnswer && genQ.ideal_answer) {
        await tx.question.update({
          where: { id: q.id },
          data: { idealAnswer: genQ.ideal_answer },
        });
      }

      // Normalize criteria points so sum === q.maxScore
      const rawSum = genQ.criteria.reduce((s, c) => s + c.max_points, 0);
      let runningSum = 0;

      for (let i = 0; i < genQ.criteria.length; i++) {
        const crit = genQ.criteria[i];
        let pts: number;
        if (i === genQ.criteria.length - 1) {
          pts = Math.round((q.maxScore - runningSum) * 100) / 100;
        } else {
          pts =
            rawSum > 0
              ? Math.round((crit.max_points / rawSum) * q.maxScore * 100) / 100
              : Math.round((q.maxScore / genQ.criteria.length) * 100) / 100;
          runningSum += pts;
        }

        await tx.criterion.create({
          data: {
            rubricVersionId: rubric.id,
            questionId: q.id,
            name: crit.name,
            description: crit.description,
            maxPoints: Math.max(0.5, pts),
            order: i,
          },
        });
      }
    }

    await tx.assessment.update({
      where: { id: assessment.id },
      data: { rubricVersionId: rubric.id },
    });

    return rubric;
  });

  await trackEvent({
    userId: params.userId,
    assessmentId: assessment.id,
    event: "rubric_generated",
    properties: {
      rubricVersionId: createdRubric.id,
      version: nextVersionNumber,
      costIdr: aiResult.costIdr,
    },
  });

  return createdRubric;
}

export async function checkAndFinalizeBatchProgress(assessmentId: string) {
  const remaining = await prisma.submission.count({
    where: {
      assessmentId,
      status: {
        in: [
          "UPLOADED",
          "PREPROCESSED",
          "QUEUED",
          "TRANSCRIBING",
          "GRADING",
          "FAILED_RETRYABLE",
        ],
      },
    },
  });

  if (remaining > 0) return;

  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      owner: { select: { id: true, email: true, name: true } },
      submissions: {
        select: {
          status: true,
          flag: true,
        },
      },
    },
  });

  if (!assessment) return;

  if (assessment.status === "GRADING") {
    await prisma.assessment.update({
      where: { id: assessment.id },
      data: { status: "REVIEW" },
    });
  }

  const runs = await prisma.gradingRun.aggregate({
    where: { submission: { assessmentId: assessment.id } },
    _sum: { costIdr: true, latencyMs: true },
  });

  const redCount = assessment.submissions.filter((s) => s.flag === "RED").length;
  const yellowCount = assessment.submissions.filter(
    (s) => s.flag === "YELLOW"
  ).length;
  const greenCount = assessment.submissions.filter(
    (s) => s.flag === "GREEN"
  ).length;
  const failedCount = assessment.submissions.filter(
    (s) => s.status === "FAILED_PERMANENT"
  ).length;

  await trackEvent({
    userId: assessment.owner.id,
    assessmentId: assessment.id,
    event: "grading_completed",
    properties: {
      totalSubmissions: assessment.submissions.length,
      redCount,
      yellowCount,
      greenCount,
      failedCount,
      totalCostIdr: runs._sum.costIdr ?? 0,
      totalLatencyMs: runs._sum.latencyMs ?? 0,
    },
  });

  await sendBatchCompletedEmail({
    to: assessment.owner.email,
    teacherName: assessment.owner.name,
    assessmentId: assessment.id,
    assessmentTitle: assessment.title,
    totalSubmissions: assessment.submissions.length,
    redCount,
    yellowCount,
    greenCount,
    failedCount,
  }).catch((err) => {
    console.error("[email] Batch notification failed:", err);
  });
}

export async function processSubmissionGrading(params: {
  submissionId: string;
  isRegrade?: boolean;
}) {
  const submission = await prisma.submission.findUnique({
    where: { id: params.submissionId },
    include: {
      files: { orderBy: { pageNo: "asc" } },
      assessment: {
        include: {
          questions: { orderBy: { no: "asc" } },
          rosterEntries: true,
        },
      },
    },
  });

  if (!submission) {
    throw new Error(`Submission ${params.submissionId} tidak ditemukan.`);
  }

  const { assessment } = submission;
  if (!assessment.rubricVersionId) {
    throw new Error("Rubrik belum disetujui untuk penilaian ini.");
  }

  const rubricVersion = await prisma.rubricVersion.findUnique({
    where: { id: assessment.rubricVersionId },
    include: { criteria: { orderBy: { order: "asc" } } },
  });

  if (!rubricVersion || rubricVersion.status !== "APPROVED") {
    throw new Error("Versi rubrik belum berstatus APPROVED.");
  }

  const questionSpecs: QuestionRubricSpec[] = assessment.questions.map((q) => ({
    no: q.no,
    text: q.text,
    idealAnswer: q.idealAnswer,
    maxScore: q.maxScore,
    criteria: rubricVersion.criteria
      .filter((c) => c.questionId === q.id)
      .map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        maxPoints: c.maxPoints,
      })),
  }));

  const existingItems = params.isRegrade
    ? await prisma.itemResult.findMany({
        where: { submissionId: submission.id },
        select: { questionNo: true, score: true },
      })
    : [];
  const regradeScoreByQuestion = Object.fromEntries(
    existingItems.map((i) => [i.questionNo, i.score])
  );

  let transcript = submission.transcript ?? submission.rawText ?? "";
  let imageQualityScore: number | null = submission.imageQuality ?? null;
  const imageQualityIssues = new Set<string>(submission.imageQualityIssues);
  let modelTranscribe: string | null = null;
  let totalTokensIn = 0;
  let totalTokensOut = 0;
  let totalTokensCached = 0;
  let totalCostIdr = 0;
  let totalLatencyMs = 0;

  let detectedName = submission.studentName;
  let detectedRef = submission.studentRef;
  let idConfidence = submission.idConfidence;

  // Step 1: Extract or transcribe source content if transcript not yet ready
  if (!transcript) {
    if (submission.source === "SHEET") {
      const answersMap = (submission.answersJson ?? {}) as Record<string, string>;
      transcript = Object.entries(answersMap)
        .map(([qNo, ans]) => `[Soal ${qNo}]\n${ans}`)
        .join("\n\n");
    } else if (submission.source === "DOCX" && submission.files[0]) {
      const buf = await getPrivateObjectBuffer(submission.files[0].storageKey);
      transcript = await extractDocxText(buf);
    } else if (submission.source === "PDF" && submission.files[0]) {
      const buf = await getPrivateObjectBuffer(submission.files[0].storageKey);
      const pdf = await extractPdfContent(buf);
      if (!pdf.isScanned) {
        transcript = pdf.text;
      } else {
        // Scanned PDF: preprocess rendered page images and run OCR
        await prisma.submission.update({
          where: { id: submission.id },
          data: { status: "TRANSCRIBING" },
        });
        const dataUrls: string[] = [];
        for (let i = 0; i < Math.min(pdf.pageImages.length, MAX_PAGES_PER_STUDENT); i++) {
          const processed = await preprocessImage(pdf.pageImages[i], {
            format: "jpeg",
            maxWidth: 1600,
            maxHeight: 1600,
          });
          imageQualityScore =
            imageQualityScore === null
              ? processed.quality.score
              : Math.min(imageQualityScore, processed.quality.score);
          processed.quality.issues.forEach((iss) => imageQualityIssues.add(iss));
          dataUrls.push(
            `data:${processed.contentType};base64,${processed.buffer.toString("base64")}`
          );
        }

        if (imageQualityScore !== null && imageQualityScore < 0.45) {
          return handleLowImageQualitySubmission({
            submissionId: submission.id,
            ownerId: assessment.ownerId,
            creditsReserved: submission.creditsReserved,
            imageQualityScore,
            issues: Array.from(imageQualityIssues),
          });
        }

        const ocrRes = await callAiChatCompletion({
          route: "ocr",
          messages: buildTranscriptionMessages({
            pageImagesDataUrls: dataUrls,
            questionCount: questionSpecs.length,
            subject: assessment.subject,
          }),
          temperature: 0.0,
          jsonMode: true,
        });
        modelTranscribe = ocrRes.model;
        totalTokensIn += ocrRes.tokensIn;
        totalTokensOut += ocrRes.tokensOut;
        totalTokensCached += ocrRes.tokensCached;
        totalCostIdr += ocrRes.costIdr;
        totalLatencyMs += ocrRes.latencyMs;

        const ocrParsed = TranscriptionOutputSchema.parse(
          parseJsonFromAiContent(ocrRes.content)
        );
        transcript =
          ocrParsed.transcript ||
          ocrParsed.pages.map((p) => `[Halaman ${p.page_no}]\n${p.text}`).join("\n\n");
        imageQualityScore = Math.min(
          imageQualityScore ?? 1,
          ocrParsed.image_quality.score
        );
        ocrParsed.image_quality.issues.forEach((iss) =>
          imageQualityIssues.add(iss)
        );
        if (!detectedName && ocrParsed.student_name) {
          detectedName = ocrParsed.student_name;
          idConfidence = ocrParsed.id_confidence;
        }
        if (!detectedRef && ocrParsed.student_id) {
          detectedRef = ocrParsed.student_id;
        }
      }
    } else if (submission.source === "IMAGE" && submission.files.length > 0) {
      await prisma.submission.update({
        where: { id: submission.id },
        data: { status: "TRANSCRIBING" },
      });

      const dataUrls: string[] = [];
      for (const file of submission.files.slice(0, MAX_PAGES_PER_STUDENT)) {
        const keyToRead = file.processedKey || file.storageKey;
        const rawBuf = await getPrivateObjectBuffer(keyToRead);

        if (!file.processedKey || file.qualityScore === null) {
          const processed = await preprocessImage(rawBuf, {
            format: "jpeg",
            maxWidth: 1600,
            maxHeight: 1600,
          });
          const processedKey = `${file.storageKey}.processed.jpg`;
          await uploadPrivateObject({
            key: processedKey,
            body: processed.buffer,
            contentType: processed.contentType,
          });
          await prisma.submissionFile.update({
            where: { id: file.id },
            data: {
              processedKey,
              width: processed.width,
              height: processed.height,
              qualityScore: processed.quality.score,
              qualityIssues: processed.quality.issues,
            },
          });
          imageQualityScore =
            imageQualityScore === null
              ? processed.quality.score
              : Math.min(imageQualityScore, processed.quality.score);
          processed.quality.issues.forEach((iss) => imageQualityIssues.add(iss));
          dataUrls.push(
            `data:${processed.contentType};base64,${processed.buffer.toString("base64")}`
          );
        } else {
          imageQualityScore =
            imageQualityScore === null
              ? file.qualityScore
              : Math.min(imageQualityScore, file.qualityScore);
          file.qualityIssues.forEach((iss) => imageQualityIssues.add(iss));
          dataUrls.push(
            `data:image/jpeg;base64,${rawBuf.toString("base64")}`
          );
        }
      }

      // PRD 7.1: Quality < threshold -> RED before calling expensive model
      if (imageQualityScore !== null && imageQualityScore < 0.45) {
        return handleLowImageQualitySubmission({
          submissionId: submission.id,
          ownerId: assessment.ownerId,
          creditsReserved: submission.creditsReserved,
          imageQualityScore,
          issues: Array.from(imageQualityIssues),
        });
      }

      const ocrRes = await callAiChatCompletion({
        route: "ocr",
        messages: buildTranscriptionMessages({
          pageImagesDataUrls: dataUrls,
          questionCount: questionSpecs.length,
          subject: assessment.subject,
        }),
        temperature: 0.0,
        jsonMode: true,
      });

      modelTranscribe = ocrRes.model;
      totalTokensIn += ocrRes.tokensIn;
      totalTokensOut += ocrRes.tokensOut;
      totalTokensCached += ocrRes.tokensCached;
      totalCostIdr += ocrRes.costIdr;
      totalLatencyMs += ocrRes.latencyMs;

      const ocrParsed = TranscriptionOutputSchema.parse(
        parseJsonFromAiContent(ocrRes.content)
      );
      transcript =
        ocrParsed.transcript ||
        ocrParsed.pages.map((p) => `[Halaman ${p.page_no}]\n${p.text}`).join("\n\n");
      imageQualityScore = Math.min(
        imageQualityScore ?? 1,
        ocrParsed.image_quality.score
      );
      ocrParsed.image_quality.issues.forEach((iss) =>
        imageQualityIssues.add(iss)
      );
      if (!detectedName && ocrParsed.student_name) {
        detectedName = ocrParsed.student_name;
        idConfidence = ocrParsed.id_confidence;
      }
      if (!detectedRef && ocrParsed.student_id) {
        detectedRef = ocrParsed.student_id;
      }
    }
  }

  // Fuzzy-match against class roster if provided (FR-C6)
  if (assessment.rosterEntries.length > 0 && (detectedName || detectedRef)) {
    const match = fuzzyMatchRoster(
      detectedName,
      detectedRef,
      assessment.rosterEntries
    );
    if (match) {
      detectedName = match.entry.studentName;
      detectedRef = match.entry.studentRef || detectedRef;
      idConfidence = Math.max(idConfidence, match.confidence);
    }
  }

  await prisma.submission.update({
    where: { id: submission.id },
    data: {
      status: "GRADING",
      transcript,
      studentName: detectedName,
      studentRef: detectedRef,
      idConfidence,
      imageQuality: imageQualityScore,
      imageQualityIssues: Array.from(imageQualityIssues),
    },
  });

  // Step 2: Grading call
  const messages = buildGradingMessages({
    context: {
      assessmentTitle: assessment.title,
      subject: assessment.subject,
      level: assessment.level,
      scale: assessment.scale,
      feedbackStyle:
        assessment.feedbackStyle === "formal" ? "formal" : "ramah",
      feedbackLength:
        assessment.feedbackLength === "singkat" ? "singkat" : "sedang",
      rubricVersion: rubricVersion.version,
      questions: questionSpecs,
    },
    submissionId: submission.id,
    studentName: detectedName,
    studentRef: detectedRef,
    transcript,
  });

  const gradeRes = await callAiChatCompletion({
    route: "grading",
    messages,
    temperature: 0.1,
    jsonMode: true,
  });

  totalTokensIn += gradeRes.tokensIn;
  totalTokensOut += gradeRes.tokensOut;
  totalTokensCached += gradeRes.tokensCached;
  totalCostIdr += gradeRes.costIdr;
  totalLatencyMs += gradeRes.latencyMs;

  let rawGradeJson = parseJsonFromAiContent(gradeRes.content);
  let normalized = validateAndNormalizeGradingOutput({
    rawJson: rawGradeJson,
    transcript,
    questions: questionSpecs,
    imageQualityScore,
    passingScore: assessment.passingScore,
    knownStudentName: detectedName,
    knownStudentRef: detectedRef,
    regradeScoreByQuestion,
  });

  let modelGradeUsed = gradeRes.model;

  // Step 3: Optional escalation on YELLOW borderline items (max 1x per PRD 7.2)
  const hasEscalationRoute = Boolean(
    process.env.AI_ESCALATION_MODEL || process.env.AI_ESCALATION_BASE_URL
  );
  if (
    hasEscalationRoute &&
    normalized.flag === "YELLOW" &&
    !normalized.injection_detected
  ) {
    try {
      const escRes = await callAiChatCompletion({
        route: "escalation",
        messages,
        temperature: 0.0,
        jsonMode: true,
      });
      totalTokensIn += escRes.tokensIn;
      totalTokensOut += escRes.tokensOut;
      totalTokensCached += escRes.tokensCached;
      totalCostIdr += escRes.costIdr;
      totalLatencyMs += escRes.latencyMs;
      modelGradeUsed = escRes.model;

      const prevMap = Object.fromEntries(
        normalized.items.map((it) => [it.question_no, it.score])
      );
      const escJson = parseJsonFromAiContent(escRes.content);
      normalized = validateAndNormalizeGradingOutput({
        rawJson: escJson,
        transcript,
        questions: questionSpecs,
        imageQualityScore,
        passingScore: assessment.passingScore,
        knownStudentName: detectedName,
        knownStudentRef: detectedRef,
        regradeScoreByQuestion: prevMap,
      });
      rawGradeJson = escJson;
    } catch (escErr) {
      console.warn("[pipeline] Escalation fallback to primary grading:", escErr);
    }
  }

  // Persist GradingRun and ItemResults atomically
  await prisma.$transaction(async (tx) => {
    const run = await tx.gradingRun.create({
      data: {
        submissionId: submission.id,
        rubricVersionId: rubricVersion.id,
        promptVersion: PROMPT_VERSION,
        modelTranscribe,
        modelGrade: modelGradeUsed,
        tokensIn: totalTokensIn,
        tokensOut: totalTokensOut,
        tokensCached: totalTokensCached,
        costIdr: Math.round(totalCostIdr * 100) / 100,
        latencyMs: totalLatencyMs,
        rawJson: rawGradeJson as Prisma.InputJsonValue,
        status: "COMPLETED",
      },
    });

    // Clear old active ItemResults? Keep historical GradingRun; replace current submission ItemResults
    // Actually keep old ItemResults linked to old GradingRuns if we filter by latest GradingRun,
    // OR delete previous ItemResults only if regrade? Keeping them linked to gradingRunId and deleting old itemResults is cleaner for Review UI.
    // To preserve history, GradingRun.rawJson retains full history (FR-D8).
    await tx.itemResult.deleteMany({
      where: { submissionId: submission.id },
    });

    for (const item of normalized.items) {
      const q = assessment.questions.find((qq) => qq.no === item.question_no);
      await tx.itemResult.create({
        data: {
          gradingRunId: run.id,
          submissionId: submission.id,
          questionNo: item.question_no,
          questionId: q?.id,
          extractedAnswer: item.extracted_answer,
          score: item.score,
          maxScore: item.max_score,
          criteriaScores: item.criteria_scores as unknown as Prisma.InputJsonValue,
          evidence: item.evidence_snippet,
          deductionReason: item.deduction_reason,
          feedback: item.feedback,
          modelConfidence: item.model_confidence,
          flag: item.flag,
          flags: item.flags,
          reviewStatus: "PENDING",
        },
      });
    }

    await tx.submission.update({
      where: { id: submission.id },
      data: {
        status: "GRADED",
        flag: normalized.flag,
        studentName: normalized.student.name,
        studentRef: normalized.student.student_id,
        idConfidence: normalized.student.id_confidence,
        totalScore: normalized.total_score,
        maxTotalScore: normalized.max_total_score,
        overallFeedback: normalized.overall_feedback,
        overallFlags: normalized.overall_flags,
        errorMessage: null,
      },
    });
  });

  await checkAndFinalizeBatchProgress(assessment.id);

  return {
    submissionId: submission.id,
    flag: normalized.flag,
    totalScore: normalized.total_score,
    costIdr: totalCostIdr,
  };
}

async function handleLowImageQualitySubmission(params: {
  submissionId: string;
  ownerId: string;
  creditsReserved: number;
  imageQualityScore: number;
  issues: string[];
}) {
  await prisma.submission.update({
    where: { id: params.submissionId },
    data: {
      status: "GRADED",
      flag: "RED",
      imageQuality: params.imageQualityScore,
      imageQualityIssues: params.issues,
      overallFlags: ["LOW_IMAGE_QUALITY"],
      overallFeedback:
        "Foto lembar jawaban terlalu buram atau gelap sehingga tidak diproses ke AI. Silakan unggah ulang foto yang lebih jelas.",
      errorMessage: `Kualitas gambar rendah (${Math.round(params.imageQualityScore * 100)}%).`,
      creditsRefunded: true,
    },
  });

  if (params.creditsReserved > 0) {
    await refundCredits({
      userId: params.ownerId,
      amount: params.creditsReserved,
      refId: params.submissionId,
      idempotencyKey: `refund:lowquality:${params.submissionId}`,
      description: "Refund otomatis karena kualitas foto di bawah ambang batas",
    });
  }

  const sub = await prisma.submission.findUnique({
    where: { id: params.submissionId },
    select: { assessmentId: true },
  });
  if (sub) {
    await checkAndFinalizeBatchProgress(sub.assessmentId);
  }

  return { submissionId: params.submissionId, flag: "RED" as const, skippedLowQuality: true };
}

export async function markSubmissionPermanentFailure(params: {
  submissionId: string;
  errorMessage: string;
}) {
  const submission = await prisma.submission.findUnique({
    where: { id: params.submissionId },
    include: { assessment: { select: { id: true, ownerId: true } } },
  });
  if (!submission) return;

  await prisma.submission.update({
    where: { id: submission.id },
    data: {
      status: "FAILED_PERMANENT",
      flag: "RED",
      errorMessage: params.errorMessage,
      creditsRefunded: true,
    },
  });

  if (submission.creditsReserved > 0 && !submission.creditsRefunded) {
    await refundCredits({
      userId: submission.assessment.ownerId,
      amount: submission.creditsReserved,
      refId: submission.id,
      idempotencyKey: `refund:permfail:${submission.id}`,
    });
  }

  await checkAndFinalizeBatchProgress(submission.assessment.id);
}

/**
 * FR-H3: Daily auto-purge of expired submission files from S3 storage.
 */
export async function runAutoPurgeExpiredFiles(): Promise<{ purgedCount: number }> {
  const now = new Date();
  const expiredFiles = await prisma.submissionFile.findMany({
    where: {
      purgeAt: { lte: now },
      purgedAt: null,
    },
    take: 500,
  });

  let purgedCount = 0;
  for (const file of expiredFiles) {
    try {
      await deletePrivateObject(file.storageKey).catch(() => {});
      if (file.processedKey) {
        await deletePrivateObject(file.processedKey).catch(() => {});
      }
      await prisma.submissionFile.update({
        where: { id: file.id },
        data: { purgedAt: new Date() },
      });
      purgedCount += 1;
    } catch (err) {
      console.error(`[purge] Failed to purge file ${file.id}:`, err);
    }
  }

  if (purgedCount > 0) {
    await writeAuditLog({
      action: "AUTO_PURGE_FILES",
      entity: "submission_files",
      entityId: "batch",
      meta: { purgedCount, executedAt: now.toISOString() },
    });
  }

  return { purgedCount };
}
