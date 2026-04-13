/**
 * GrowUni Video Studio — Voice Generation Stage
 *
 * Called by the pipeline orchestrator when a job reaches SCRIPT_APPROVED.
 * Synthesises voice audio via ElevenLabs and uploads to S3.
 *
 * Status flow: SCRIPT_APPROVED → TTS_PENDING → TTS_DONE
 */

import * as logger from "firebase-functions/logger";
import { getJob, getAvatar, updateJob, updateJobStatus, incrementJobRetry } from "../../services/firestore";
import { generateVoice } from "../../services/elevenlabs";
import { JOB_STATUS, THRESHOLDS } from "../../config/constants";
import { trackApiCost } from "../analytics/trackCosts";

// ─── Stage Handler ────────────────────────────────────────────────────────────

/**
 * Execute the TTS (text-to-speech) stage for a job.
 * Called internally by the orchestrator — not a Cloud Function export.
 *
 * @param jobId  Firestore job document ID
 */
export async function generateVoiceStage(jobId: string): Promise<void> {
  logger.info("[Voice] Starting TTS stage", { jobId });

  await updateJobStatus(jobId, JOB_STATUS.TTS_PENDING);

  let job;
  try {
    job = await getJob(jobId);
  } catch (err) {
    logger.error("[Voice] Failed to fetch job", { jobId, err });
    throw err;
  }

  const script = (job.scriptTagged as string | undefined) ?? (job.script as string | undefined);
  if (!script) {
    throw new Error(`Job ${jobId} has no script to synthesise`);
  }

  // Resolve avatar voice settings
  let avatar;
  try {
    avatar = await getAvatar(job.avatarId);
  } catch (err) {
    logger.error("[Voice] Avatar not found", { jobId, avatarId: job.avatarId });
    throw err;
  }

  if (!avatar.isActive) {
    throw new Error(`Avatar ${avatar.id} (${avatar.name}) is deactivated`);
  }

  let result;
  try {
    result = await generateVoice(
      script,
      avatar.elevenLabsVoiceId,
      avatar.voiceSettings,
      jobId
    );
  } catch (err) {
    await handleStageError(jobId, "TTS", err);
    throw err;
  }

  // Track cost in daily analytics
  await trackApiCost({
    jobId,
    service: "elevenlabs",
    amountUsd: result.cost_usd,
    jobType: job.type as "news" | "exam",
  });

  // Persist audio asset + advance status
  await updateJob(jobId, {
    "assets.audioS3Key": result.s3Key,
    estimatedDurationSec: result.durationEstimateSec,
    status: JOB_STATUS.TTS_DONE,
  } as Parameters<typeof updateJob>[1]);

  logger.info("[Voice] TTS complete", {
    jobId,
    s3Key: result.s3Key,
    durationSec: result.durationEstimateSec,
    costUsd: result.cost_usd,
  });
}

// ─── Error Handler ────────────────────────────────────────────────────────────

async function handleStageError(
  jobId: string,
  stage: string,
  err: unknown
): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  logger.error(`[Voice] ${stage} stage failed`, { jobId, error: message });

  const retryCount = await incrementJobRetry(jobId, message);

  if (retryCount >= THRESHOLDS.MAX_STAGE_RETRIES) {
    await updateJobStatus(jobId, JOB_STATUS.FAILED, {
      errorMessage: `${stage} failed after ${retryCount} retries: ${message}`,
    } as Record<string, unknown>);
    logger.error("[Voice] Job marked FAILED — max retries reached", { jobId });
  }
}
