import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

export type AnalyticsEventName =
  | "signup"
  | "assessment_created"
  | "rubric_generated"
  | "rubric_approved"
  | "intake_started"
  | "grading_started"
  | "grading_completed"
  | "review_opened"
  | "item_edited"
  | "approve_green_clicked"
  | "assessment_finalized"
  | "export_downloaded"
  | "sheets_synced"
  | "credits_exhausted"
  | "checkout_started"
  | "payment_succeeded"
  | "ai_feedback_flagged";

export async function trackEvent(params: {
  userId?: string | null;
  assessmentId?: string | null;
  event: AnalyticsEventName;
  properties?: Record<string, unknown>;
}) {
  try {
    await prisma.analyticsEvent.create({
      data: {
        userId: params.userId ?? null,
        assessmentId: params.assessmentId ?? null,
        event: params.event,
        properties: (params.properties ?? undefined) as
          | Prisma.InputJsonValue
          | undefined,
      },
    });
  } catch (err) {
    console.error("[analytics] Failed to track event:", err);
  }
}
