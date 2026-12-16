import { Queue } from "bullmq";
import { createRedisConnection } from "@/lib/redis";

export const QUEUE_NAMES = {
  DEFAULT: "teacherkits-default",
} as const;

export type DefaultJobPayload =
  | {
      type: "preprocess-image";
      submissionId: string;
      fileId: string;
      s3Key: string;
      outputKey: string;
    }
  | {
      type: "grade-submission";
      assessmentId: string;
      submissionId: string;
      isRegrade?: boolean;
      targetQuestionNo?: number;
    }
  | {
      type: "generate-rubric";
      assessmentId: string;
      userId: string;
    }
  | {
      type: "purge-expired-files";
    }
  | {
      type: "ping";
      message: string;
    };

const globalForQueues = globalThis as unknown as {
  defaultQueue: Queue<DefaultJobPayload> | undefined;
};

export const defaultQueue =
  globalForQueues.defaultQueue ??
  new Queue<DefaultJobPayload>(QUEUE_NAMES.DEFAULT, {
    connection: createRedisConnection(),
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 1500,
      },
      removeOnComplete: 200,
      removeOnFail: 500,
    },
  });

if (process.env.NODE_ENV !== "production") {
  globalForQueues.defaultQueue = defaultQueue;
}
