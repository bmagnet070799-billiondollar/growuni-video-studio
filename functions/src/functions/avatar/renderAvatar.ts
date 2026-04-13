/**
 * GrowUni Video Studio — Avatar Rendering Stage
 *
 * Called by the pipeline orchestrator when a job reaches TTS_DONE.
 * Submits an async render job to HeyGen v2. Completion is delivered
 * via the /webhookHeyGen HTTP endpoint.
 *
 * Status flow: TTS_DONE → HEYGEN_RENDERING  (webhook sets HEYGEN_DONE)
 */

import * as logger from "firebase-functions/logger";
import { getJob, getAvatar, updateJob, updateJobStatus, incrementJobRetry } from "../../services/firestore";
import { renderVideo } from "../../services/heygen";
import { getSignedUrl, audioKey } from "../../services/s3";
import { JOB_STATUS, THRESHOLDS, HEYGEN_ASPECT_RATIOS } from "../../config/constants";

// ─── Stage Handler ────────────────────────────────────────────────────────────

/**
 * Submit an avatar render job to HeyGen.
 * Called internally by the orchestrator — not a Cloud Function export.
 *
 * HeyGen renders asynchronously. The resulting video URL is delivered
 * to /webhookHeyGen, which then sets status to HEYGEN_DONE.
 *
 * @param jobId  Firestore job document ID
 */
export async function renderAvatarStage(jobId: string): Promise<void> {
  logger.info("[Avatar] Starting HeyGen render stage", { jobId });

  await updateJobStatus(jobId, JOB_STATUS.HEYGEN_RENDERING);

  let job;
  try {
    job = await getJob(jobId);
  } catch (err) {
    logger.error("[Avatar] Failed to fetch job", { jobId, err });
    throw err;
  }

  // Resolve audio S3 key
  const audioS3Key =
    (job.assets as { audioS3Key?: string } | undefined)?.audioS3Key ??
    audioKey(jobId);

  // Generate presigned URL so HeyGen can fetch the audio from S3
  let audioPresignedUrl: string;
  try {
    audioPresignedUrl = await getSignedUrl(audioS3Key, 3600);
  } catch (err) {
    await handleStageError(jobId, "S3 presign", err);
    throw err;
  }

  // Resolve avatar & background settings
  let avatar;
  try {
    avatar = await getAvatar(job.avatarId);
  } catch (err) {
    logger.error("[Avatar] Avatar not found", { jobId, avatarId: job.avatarId });
    throw err;
  }

  if (!avatar.isActive) {
    throw new Error(`Avatar ${avatar.id} (${avatar.name}) is deactivated`);
  }

  // Background: use the job's backgroundType or fall back to avatar default
  const backgroundId = (job.backgroundType as string | undefined) ?? "default_studio";

  // Aspect ratio: portrait (9:16) for all GrowUni videos
  const aspectRatio = HEYGEN_ASPECT_RATIOS.PORTRAIT;

  let result;
  try {
    result = await renderVideo({
      audioUrl: audioPresignedUrl,
      avatarId: avatar.heygenAvatarId,
      backgroundId,
      aspectRatio,
      jobId,
    });
  } catch (err) {
    await handleStageError(jobId, "HeyGen render", err);
    throw err;
  }

  // Persist the HeyGen job ID so the webhook can match it back to this job
  await updateJob(jobId, {
    heygenJobId: result.heygenJobId,
    // Status remains HEYGEN_RENDERING until webhook callback
  } as Parameters<typeof updateJob>[1]);

  logger.info("[Avatar] HeyGen render job submitted", {
    jobId,
    heygenJobId: result.heygenJobId,
    aspectRatio,
  });
}

// ─── Error Handler ────────────────────────────────────────────────────────────

async function handleStageError(
  jobId: string,
  stage: string,
  err: unknown
): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  logger.error(`[Avatar] ${stage} stage failed`, { jobId, error: message });

  const retryCount = await incrementJobRetry(jobId, message);

  if (retryCount >= THRESHOLDS.MAX_STAGE_RETRIES) {
    await updateJobStatus(jobId, JOB_STATUS.FAILED, {
      errorMessage: `${stage} failed after ${retryCount} retries: ${message}`,
    } as Record<string, unknown>);
    logger.error("[Avatar] Job marked FAILED — max retries reached", { jobId });
  }
}
