import { Worker } from "bullmq";
import { createRedisConnection } from "../lib/redis";
import {
  defaultQueue,
  QUEUE_NAMES,
  type DefaultJobPayload,
} from "../lib/queue";
import { getPrivateObjectBuffer, uploadPrivateObject } from "../lib/s3";
import { preprocessImage } from "../lib/image";
import { prisma } from "../lib/prisma";
import {
  markSubmissionPermanentFailure,
  processSubmissionGrading,
  runAutoPurgeExpiredFiles,
  runRubricGeneration,
} from "../lib/pipeline";

const worker = new Worker<DefaultJobPayload>(
  QUEUE_NAMES.DEFAULT,
  async (job) => {
    switch (job.data.type) {
      case "ping": {
        console.log(`[worker] ping job ${job.id}: ${job.data.message}`);
        return { ok: true, echoed: job.data.message };
      }

      case "preprocess-image": {
        const raw = await getPrivateObjectBuffer(job.data.s3Key);
        const processed = await preprocessImage(raw);
        await uploadPrivateObject({
          key: job.data.outputKey,
          body: processed.buffer,
          contentType: processed.contentType,
        });
        await prisma.submissionFile.update({
          where: { id: job.data.fileId },
          data: {
            processedKey: job.data.outputKey,
            width: processed.width,
            height: processed.height,
            qualityScore: processed.quality.score,
            qualityIssues: processed.quality.issues,
          },
        });
        await prisma.submission.update({
          where: { id: job.data.submissionId },
          data: {
            status: "PREPROCESSED",
            imageQuality: processed.quality.score,
            imageQualityIssues: processed.quality.issues,
          },
        });
        return {
          ok: true,
          outputKey: job.data.outputKey,
          quality: processed.quality,
        };
      }

      case "generate-rubric": {
        return runRubricGeneration({
          assessmentId: job.data.assessmentId,
          userId: job.data.userId,
        });
      }

      case "grade-submission": {
        const jobRecord = await prisma.jobRecord.create({
          data: {
            type: "grade-submission",
            assessmentId: job.data.assessmentId,
            submissionId: job.data.submissionId,
            attempt: job.attemptsMade + 1,
            status: "RUNNING",
            startedAt: new Date(),
          },
        });

        try {
          const result = await processSubmissionGrading({
            submissionId: job.data.submissionId,
            isRegrade: job.data.isRegrade,
          });
          await prisma.jobRecord.update({
            where: { id: jobRecord.id },
            data: { status: "COMPLETED", finishedAt: new Date() },
          });
          return result;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          await prisma.jobRecord.update({
            where: { id: jobRecord.id },
            data: {
              status: "FAILED",
              error: message,
              finishedAt: new Date(),
            },
          });

          const maxAttempts = job.opts.attempts ?? 3;
          if (job.attemptsMade + 1 < maxAttempts) {
            await prisma.submission.update({
              where: { id: job.data.submissionId },
              data: { status: "FAILED_RETRYABLE", errorMessage: message },
            });
          } else {
            await markSubmissionPermanentFailure({
              submissionId: job.data.submissionId,
              errorMessage: message,
            });
          }
          throw err;
        }
      }

      case "purge-expired-files": {
        return runAutoPurgeExpiredFiles();
      }
    }
  },
  {
    connection: createRedisConnection(),
    concurrency: Number(process.env.WORKER_CONCURRENCY ?? 5),
  }
);

async function scheduleDailyPurge() {
  try {
    await defaultQueue.upsertJobScheduler(
      "daily-auto-purge",
      { pattern: "0 2 * * *" }, // Every day at 02:00
      {
        name: "purge-expired-files",
        data: { type: "purge-expired-files" },
      }
    );
  } catch (err) {
    console.warn("[worker] Failed to register daily auto-purge scheduler:", err);
  }
}

worker.on("ready", () => {
  console.log(`[worker] Listening on queue "${QUEUE_NAMES.DEFAULT}"`);
  void scheduleDailyPurge();
});

worker.on("completed", (job) => {
  console.log(`[worker] Job ${job.id} (${job.data.type}) completed`);
});

worker.on("failed", (job, err) => {
  console.error(`[worker] Job ${job?.id} (${job?.data?.type}) failed:`, err);
});

async function shutdown() {
  console.log("[worker] Shutting down...");
  await worker.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
