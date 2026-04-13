/**
 * GrowUni Video Studio — Post-Processing Trigger
 *
 * Called by the orchestrator when a job reaches LIPSYNC_DONE.
 * Sends the job details to the Cloud Run FFmpeg service which runs the
 * 14-step post-processing pipeline:
 *
 *   1. Composite enhanced video over background plate
 *   2. Apply LUT colour grade (broadcast / cinematic / neutral)
 *   3. Film grain overlay (1-2%)
 *   4. GrowUni watermark (bottom-right, 10% opacity)
 *   5. Lower-third title card (3s fade-in at 00:03)
 *   6. Audio: EQ, compression, de-ess
 *   7. Audio loudness normalisation to -14 LUFS / -1 dBTP
 *   8. Stitch intro bumper (3s)
 *   9. Stitch outro card (5s)
 *  10. Merge video + processed audio tracks
 *  11. H.264 CRF 23, AAC 192k, faststart
 *  12. Generate thumbnail (frame at 00:03)
 *  13. Upload final .mp4 + thumbnail to S3 final/ and thumbnails/
 *  14. POST callback to /webhookCloudRun
 *
 * Status flow: LIPSYNC_DONE → POSTPROCESSING  (Cloud Run POSTs to /webhookCloudRun)
 */

import axios from "axios";
import * as logger from "firebase-functions/logger";
import {
  getJob,
  getAvatar,
  updateJobStatus,
  incrementJobRetry,
  getSettings,
} from "../../services/firestore";
import { getSignedUrl, enhancedVideoKey, audioKey } from "../../services/s3";
import { JOB_STATUS, THRESHOLDS } from "../../config/constants";

// ─── Cloud Run Request Payload ────────────────────────────────────────────────

interface PostProcessPayload {
  jobId: string;
  enhancedVideoUrl: string;
  audioUrl: string;
  colorGrade: string;
  backgroundType: string;
  language: string;
  title: string;
  avatarName: string;
  type: string;
  callbackUrl: string;
}

// ─── Stage Handler ────────────────────────────────────────────────────────────

/**
 * Trigger post-processing on Cloud Run.
 * Called internally by the orchestrator — not a Cloud Function export.
 *
 * @param jobId  Firestore job document ID
 */
export async function triggerPostProcessStage(jobId: string): Promise<void> {
  logger.info("[PostProcess] Triggering Cloud Run FFmpeg pipeline", { jobId });

  await updateJobStatus(jobId, JOB_STATUS.POSTPROCESSING);

  let job;
  try {
    job = await getJob(jobId);
  } catch (err) {
    logger.error("[PostProcess] Failed to fetch job", { jobId, err });
    throw err;
  }

  let settings;
  try {
    settings = await getSettings();
  } catch (err) {
    logger.error("[PostProcess] Failed to load settings", { jobId, err });
    throw err;
  }

  const { url: cloudRunUrl, apiKey: cloudRunApiKey } = settings.cloudRun;

  if (!cloudRunUrl) {
    throw new Error("Cloud Run URL not configured in settings/studio");
  }

  // Resolve S3 keys
  const assets = job.assets as { enhancedVideoS3Key?: string; audioS3Key?: string } | undefined;
  const videoS3Key = assets?.enhancedVideoS3Key ?? enhancedVideoKey(jobId);
  const audioS3Key = assets?.audioS3Key ?? audioKey(jobId);

  // Generate presigned URLs for Cloud Run to download source files
  let enhancedVideoUrl: string;
  let audioUrl: string;
  try {
    [enhancedVideoUrl, audioUrl] = await Promise.all([
      getSignedUrl(videoS3Key, 7200),
      getSignedUrl(audioS3Key, 7200),
    ]);
  } catch (err) {
    await handleStageError(jobId, "S3 presign", err);
    throw err;
  }

  // Resolve avatar name for lower-third text
  let avatarName = "GrowUni";
  try {
    const avatar = await getAvatar(job.avatarId);
    avatarName = avatar.name;
  } catch {
    logger.warn("[PostProcess] Could not resolve avatar name, using default", { jobId });
  }

  // Callback URL — Cloud Run POSTs here when done
  const callbackUrl = `${cloudRunUrl.replace(/\/+$/, "")}/webhookCloudRun`;

  const payload: PostProcessPayload = {
    jobId,
    enhancedVideoUrl,
    audioUrl,
    colorGrade: (job.colorGrade as string | undefined) ?? "broadcast",
    backgroundType: (job.backgroundType as string | undefined) ?? "default",
    language: (job.language as string | undefined) ?? "en",
    title: (job.title as string | undefined) ?? "",
    avatarName,
    type: (job.type as string | undefined) ?? "news",
    callbackUrl,
  };

  try {
    await axios.post(`${cloudRunUrl.replace(/\/+$/, "")}/process`, payload, {
      headers: {
        Authorization: `Bearer ${cloudRunApiKey}`,
        "Content-Type": "application/json",
      },
      timeout: 30_000,
    });
  } catch (err) {
    await handleStageError(jobId, "Cloud Run submit", err);
    throw err;
  }

  logger.info("[PostProcess] Cloud Run job submitted", {
    jobId,
    colorGrade: payload.colorGrade,
    language: payload.language,
  });
}

// ─── Error Handler ────────────────────────────────────────────────────────────

async function handleStageError(
  jobId: string,
  stage: string,
  err: unknown
): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  logger.error(`[PostProcess] ${stage} failed`, { jobId, error: message });

  const retryCount = await incrementJobRetry(jobId, message);

  if (retryCount >= THRESHOLDS.MAX_STAGE_RETRIES) {
    await updateJobStatus(jobId, JOB_STATUS.FAILED, {
      errorMessage: `${stage} failed after ${retryCount} retries: ${message}`,
    } as Record<string, unknown>);
    logger.error("[PostProcess] Job marked FAILED — max retries reached", { jobId });
  }
}
