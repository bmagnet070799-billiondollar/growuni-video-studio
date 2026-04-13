/**
 * GrowUni Video Studio — Script Regeneration
 *
 * HTTPS callable invoked from the Scripts review page when an editor
 * rejects a script and wants Claude to rewrite it with specific feedback.
 *
 * Also exports the polling-based Sync Labs fallback scheduled function.
 */

import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import { regenerateScript as claudeRegenerate } from "../../services/claude";
import {
  getJob,
  updateJob,
  updateJobStatus,
} from "../../services/firestore";
import { JOB_STATUS, THRESHOLDS } from "../../config/constants";
import type { VideoLanguage } from "../../config/constants";
import { trackApiCost } from "../analytics/trackCosts";
import { pollPendingLipSyncJobs } from "../webhooks/synclabsWebhook";

// ─── Types ────────────────────────────────────────────────────────────────────

interface RegenerateInput {
  jobId: string;
  feedback: string;
}

interface ScriptHistoryEntry {
  version: number;
  script: string;
  scriptTagged: string;
  emotion: string;
  confidence: number;
  timestamp: string;
  feedback: string;
}

// ─── Callable: Regenerate Script ──────────────────────────────────────────────

/**
 * Dashboard callable: re-run Claude with editor feedback.
 * Preserves the history of all previous script versions.
 */
export const regenerateScript = onCall<RegenerateInput>(
  {
    region: "us-central1",
    timeoutSeconds: 120,
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { jobId, feedback } = request.data;

    if (!jobId) throw new HttpsError("invalid-argument", "jobId is required");
    if (!feedback?.trim()) {
      throw new HttpsError("invalid-argument", "feedback is required for regeneration");
    }

    // ── Fetch Job ──
    let job;
    try {
      job = await getJob(jobId);
    } catch {
      throw new HttpsError("not-found", `Job ${jobId} not found`);
    }

    if (
      job.status !== JOB_STATUS.SCRIPT_REVIEW_REQUIRED &&
      job.status !== JOB_STATUS.SCRIPT_APPROVED
    ) {
      throw new HttpsError(
        "failed-precondition",
        `Cannot regenerate script for job with status ${job.status}`
      );
    }

    const currentScript =
      (job.script as string | undefined) ?? "";

    if (!currentScript) {
      throw new HttpsError("failed-precondition", "Job has no existing script to regenerate from");
    }

    const currentVersion = (job.scriptVersion as number | undefined) ?? 1;

    // ── Preserve History ──
    const existingHistory = (job.scriptHistory as ScriptHistoryEntry[] | undefined) ?? [];
    const historyEntry: ScriptHistoryEntry = {
      version: currentVersion,
      script: currentScript,
      scriptTagged: (job.scriptTagged as string | undefined) ?? currentScript,
      emotion: (job.scriptEmotion as string | undefined) ?? "serious",
      confidence: (job.scriptConfidence as number | undefined) ?? 0,
      timestamp: new Date().toISOString(),
      feedback,
    };

    await updateJobStatus(jobId, JOB_STATUS.SCRIPT_GENERATING);

    // ── Call Claude ──
    let result;
    try {
      result = await claudeRegenerate({
        jobId,
        originalScript: currentScript,
        feedback,
        type: job.type as "news" | "exam",
        language: (job.language as VideoLanguage | undefined) ?? "en",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error("[Regen] Claude regeneration failed", { jobId, error: message });

      // Restore the previous status on failure
      await updateJobStatus(jobId, JOB_STATUS.SCRIPT_REVIEW_REQUIRED, {
        errorMessage: `Script regeneration failed: ${message}`,
      } as Record<string, unknown>);

      throw new HttpsError("internal", `Regeneration failed: ${message}`);
    }

    // Track cost
    await trackApiCost({
      jobId,
      service: "anthropic",
      amountUsd: result.usage.cost_usd,
      jobType: job.type as "news" | "exam",
    });

    // Decide new status based on confidence
    const requiresReview =
      result.confidence < THRESHOLDS.SCRIPT_REVIEW_CONFIDENCE;

    const newStatus = requiresReview
      ? JOB_STATUS.SCRIPT_REVIEW_REQUIRED
      : JOB_STATUS.SCRIPT_APPROVED;

    const newVersion = currentVersion + 1;

    await updateJob(jobId, {
      script: result.script_clean,
      scriptTagged: result.script_tagged,
      scriptVersion: newVersion,
      scriptEmotion: result.emotion,
      scriptConfidence: result.confidence,
      wordCount: result.word_count,
      title: result.title,
      scriptHistory: [...existingHistory, historyEntry],
      lastRegeneratedAt: new Date().toISOString(),
      lastRegeneratedBy: request.auth.uid,
      status: newStatus,
    } as Parameters<typeof updateJob>[1]);

    logger.info("[Regen] Script regenerated", {
      jobId,
      version: newVersion,
      confidence: result.confidence,
      newStatus,
      costUsd: result.usage.cost_usd,
    });

    return {
      ok: true,
      version: newVersion,
      confidence: result.confidence,
      requiresReview,
      emotion: result.emotion,
      wordCount: result.word_count,
    };
  }
);

// ─── Scheduled: Poll Sync Labs for pending jobs ───────────────────────────────

/**
 * Runs every 5 minutes as a fallback for Sync Labs jobs whose webhook
 * was not received. Checks all LIPSYNC_PENDING jobs and completes them
 * if Sync Labs has finished processing.
 */
export const pollLipSyncJobs = onSchedule(
  {
    schedule: "every 5 minutes",
    timeZone: "UTC",
    timeoutSeconds: 300,
    memory: "256MiB",
    region: "us-central1",
  },
  async (_event) => {
    logger.info("[PollLipSync] Polling pending Sync Labs jobs");
    await pollPendingLipSyncJobs();
  }
);

// ─── Callable: Generate Preview URL ──────────────────────────────────────────

import { getSignedUrl } from "../../services/s3";

interface GeneratePreviewInput {
  jobId: string;
}

/**
 * Generate a 1-hour presigned S3 URL for QC video preview.
 */
export const generatePreviewUrl = onCall<GeneratePreviewInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { jobId } = request.data;
    if (!jobId) throw new HttpsError("invalid-argument", "jobId is required");

    const job = await getJob(jobId);
    const assets = job.assets as {
      finalVideoS3Key?: string;
      enhancedVideoS3Key?: string;
      rawVideoS3Key?: string;
    };

    const s3Key =
      assets.finalVideoS3Key ??
      assets.enhancedVideoS3Key ??
      assets.rawVideoS3Key;

    if (!s3Key) {
      throw new HttpsError("not-found", "No video asset available yet for this job");
    }

    const previewUrl = await getSignedUrl(s3Key, 3600);
    const expiresAt = new Date(Date.now() + 3600 * 1000).toISOString();

    logger.info("Preview URL generated", { jobId, s3Key, expiresAt });

    return { previewUrl, expiresAt };
  }
);
