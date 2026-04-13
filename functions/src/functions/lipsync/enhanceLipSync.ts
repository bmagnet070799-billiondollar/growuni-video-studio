/**
 * GrowUni Video Studio — Lip Sync Enhancement Stage
 *
 * Called by the pipeline orchestrator when a job reaches HEYGEN_DONE.
 * Submits the raw HeyGen video + ElevenLabs audio to Sync Labs (wav2lip++).
 * Completion is delivered via the /webhookSyncLabs HTTP endpoint.
 *
 * Status flow: HEYGEN_DONE → LIPSYNC_PENDING  (webhook sets LIPSYNC_DONE)
 *
 * NOTE: Lip sync is mandatory on every video — it's not optional.
 * This is one of the 7 quality layers that makes GrowUni videos
 * indistinguishable from human presenters.
 */

import * as logger from "firebase-functions/logger";
import {
  getJob,
  updateJob,
  updateJobStatus,
  incrementJobRetry,
  getSettings,
} from "../../services/firestore";
import { enhanceLipSync as submitLipSync } from "../../services/synclabs";
import { getSignedUrl, rawVideoKey, audioKey } from "../../services/s3";
import { JOB_STATUS, THRESHOLDS } from "../../config/constants";

// ─── Stage Handler ────────────────────────────────────────────────────────────

/**
 * Submit a lip-sync enhancement job to Sync Labs.
 * Called internally by the orchestrator — not a Cloud Function export.
 *
 * @param jobId  Firestore job document ID
 */
export async function enhanceLipSyncStage(jobId: string): Promise<void> {
  logger.info("[LipSync] Starting Sync Labs stage", { jobId });

  await updateJobStatus(jobId, JOB_STATUS.LIPSYNC_PENDING);

  let job;
  try {
    job = await getJob(jobId);
  } catch (err) {
    logger.error("[LipSync] Failed to fetch job", { jobId, err });
    throw err;
  }

  // Resolve S3 keys — fall back to convention-based keys if not stored yet
  const assets = job.assets as { rawVideoS3Key?: string; audioS3Key?: string } | undefined;
  const rawVideoS3Key = assets?.rawVideoS3Key ?? rawVideoKey(jobId);
  const audioS3Key = assets?.audioS3Key ?? audioKey(jobId);

  // Generate time-limited presigned URLs for Sync Labs to download from S3
  let videoPresignedUrl: string;
  let audioPresignedUrl: string;
  try {
    [videoPresignedUrl, audioPresignedUrl] = await Promise.all([
      getSignedUrl(rawVideoS3Key, 7200), // 2-hour expiry (render can take time)
      getSignedUrl(audioS3Key, 7200),
    ]);
  } catch (err) {
    await handleStageError(jobId, "S3 presign", err);
    throw err;
  }

  // Build the webhook URL for Sync Labs to call on completion
  // The Cloud Functions base URL is stored in settings.cloudRun.url or derived
  let webhookUrl: string | undefined;
  try {
    const settings = await getSettings();
    const baseUrl = settings.cloudRun?.url ?? "";
    // Use our Firebase function URL pattern
    // e.g. https://us-central1-growuni-video-studio.cloudfunctions.net/webhookSyncLabs
    if (baseUrl) {
      webhookUrl = baseUrl.replace(/\/+$/, "") + "/webhookSyncLabs";
    }
  } catch {
    // Non-fatal — we'll fall back to polling
    logger.warn("[LipSync] Could not build webhook URL, polling will be used instead", { jobId });
  }

  let result;
  try {
    result = await submitLipSync({
      videoUrl: videoPresignedUrl,
      audioUrl: audioPresignedUrl,
      jobId,
      webhookUrl,
    });
  } catch (err) {
    await handleStageError(jobId, "Sync Labs submit", err);
    throw err;
  }

  // Persist the Sync Labs job ID for webhook matching and poll fallback
  await updateJob(jobId, {
    synclabsJobId: result.synclabsJobId,
    lipSyncSubmittedAt: new Date().toISOString(),
    lipSyncPollAttempt: 0,
  } as Parameters<typeof updateJob>[1]);

  logger.info("[LipSync] Sync Labs job submitted", {
    jobId,
    synclabsJobId: result.synclabsJobId,
    status: result.status,
    webhookConfigured: Boolean(webhookUrl),
  });
}

// ─── Error Handler ────────────────────────────────────────────────────────────

async function handleStageError(
  jobId: string,
  stage: string,
  err: unknown
): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  logger.error(`[LipSync] ${stage} stage failed`, { jobId, error: message });

  const retryCount = await incrementJobRetry(jobId, message);

  if (retryCount >= THRESHOLDS.MAX_STAGE_RETRIES) {
    await updateJobStatus(jobId, JOB_STATUS.FAILED, {
      errorMessage: `${stage} failed after ${retryCount} retries: ${message}`,
    } as Record<string, unknown>);
    logger.error("[LipSync] Job marked FAILED — max retries reached", { jobId });
  }
}
