/**
 * GrowUni Video Studio — Pipeline Orchestrator
 *
 * Central Firestore trigger that watches every job document for status
 * changes and routes to the appropriate pipeline stage handler.
 *
 * Design principles:
 *   - Only acts when before.status !== after.status (prevents loops)
 *   - Each stage handler is responsible for setting the NEXT status
 *   - Errors are caught here and set status = FAILED
 *   - All transitions are effectively atomic (single Firestore write)
 *
 * Status routing:
 *   SCRIPT_APPROVED   → generateVoiceStage()
 *   TTS_DONE          → renderAvatarStage()
 *   HEYGEN_DONE       → enhanceLipSyncStage()
 *   LIPSYNC_DONE      → triggerPostProcessStage()
 *   POST_DONE         → (set QC_PENDING directly — no async work needed)
 *   MANUAL_EDIT_DONE  → (advance to QC_PENDING)
 *   QC_APPROVED       → handled by publishVideo.ts (separate trigger)
 *   FAILED            → trackJobFailure() for analytics
 */

import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { updateJobStatus, getJob } from "../../services/firestore";
import { JOB_STATUS } from "../../config/constants";
import { generateVoiceStage } from "../voice/generateVoice";
import { renderAvatarStage } from "../avatar/renderAvatar";
import { enhanceLipSyncStage } from "../lipsync/enhanceLipSync";
import { triggerPostProcessStage } from "../postprocess/triggerPostProcess";
import { trackJobFailure } from "../analytics/trackCosts";

// ─── Status that require orchestrator action ──────────────────────────────────

type OrchestratorStatus =
  | "SCRIPT_APPROVED"
  | "TTS_DONE"
  | "HEYGEN_DONE"
  | "LIPSYNC_DONE"
  | "POST_DONE"
  | "MANUAL_EDIT_DONE"
  | "FAILED";

const ORCHESTRATED_STATUSES = new Set<string>([
  JOB_STATUS.SCRIPT_APPROVED,
  JOB_STATUS.TTS_DONE,
  JOB_STATUS.HEYGEN_DONE,
  JOB_STATUS.LIPSYNC_DONE,
  JOB_STATUS.POST_DONE,
  JOB_STATUS.MANUAL_EDIT_DONE,
  JOB_STATUS.FAILED,
]);

// ─── Cloud Function ───────────────────────────────────────────────────────────

export const onJobStatusChanged = onDocumentUpdated(
  {
    document: "jobs/{jobId}",
    region: "us-central1",
    timeoutSeconds: 60,
    memory: "256MiB",
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();

    if (!before || !after) return;

    const beforeStatus = before.status as string;
    const afterStatus = after.status as string;
    const jobId = event.params.jobId;

    // ── Guard: only process genuine status transitions ──
    if (beforeStatus === afterStatus) return;

    // ── Guard: only process statuses we care about ──
    if (!ORCHESTRATED_STATUSES.has(afterStatus)) return;

    logger.info("[Orchestrator] Status transition", {
      jobId,
      from: beforeStatus,
      to: afterStatus,
    });

    await dispatch(jobId, afterStatus as OrchestratorStatus);
  }
);

// ─── Dispatcher ───────────────────────────────────────────────────────────────

async function dispatch(
  jobId: string,
  status: OrchestratorStatus
): Promise<void> {
  try {
    switch (status) {
      // ── Script approved → synthesise voice ──
      case "SCRIPT_APPROVED":
        await generateVoiceStage(jobId);
        break;

      // ── Voice done → submit to HeyGen for avatar render ──
      case "TTS_DONE":
        await renderAvatarStage(jobId);
        break;

      // ── HeyGen complete (set by webhook) → mandatory lip sync ──
      case "HEYGEN_DONE":
        await enhanceLipSyncStage(jobId);
        break;

      // ── Lip sync complete (set by webhook/poll) → post-processing ──
      case "LIPSYNC_DONE":
        await triggerPostProcessStage(jobId);
        break;

      // ── Cloud Run done (set by webhookCloudRun) → QC queue ──
      // POST_DONE is set by the Cloud Run webhook. The webhookCloudRun
      // function itself sets QC_PENDING directly, so this case is a
      // safety net in case the webhook sets POST_DONE instead.
      case "POST_DONE":
        await updateJobStatus(jobId, JOB_STATUS.QC_PENDING);
        break;

      // ── Manual edit re-uploaded → back to QC ──
      case "MANUAL_EDIT_DONE":
        await updateJobStatus(jobId, JOB_STATUS.QC_PENDING);
        break;

      // ── Job failed → track in analytics ──
      case "FAILED":
        await trackJobFailure(jobId);
        break;

      // TypeScript exhaustiveness — this should never be reached
      default: {
        const _exhaustive: never = status;
        logger.warn("[Orchestrator] Unhandled status", { jobId, status: _exhaustive });
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);

    logger.error("[Orchestrator] Stage handler threw", {
      jobId,
      status,
      error: message,
    });

    // If the stage handler itself threw (not already handled within the
    // stage), mark the job as failed so it doesn't get stuck.
    try {
      const job = await getJob(jobId);
      // Don't overwrite FAILED — it was already set by the stage handler
      if (job.status !== JOB_STATUS.FAILED && job.status !== JOB_STATUS.CANCELLED) {
        await updateJobStatus(jobId, JOB_STATUS.FAILED, {
          errorMessage: `Orchestrator caught unhandled error at ${status}: ${message}`,
        } as Record<string, unknown>);
      }
    } catch (innerErr) {
      logger.error("[Orchestrator] Failed to set FAILED status", {
        jobId,
        innerErr: innerErr instanceof Error ? innerErr.message : String(innerErr),
      });
    }
  }
}

// ─── Callable: Resubmit Stage ─────────────────────────────────────────────────

import { onCall, HttpsError } from "firebase-functions/v2/https";

type ResubmittableStage = "SCRIPT" | "VOICE" | "AVATAR" | "LIPSYNC" | "POST";

interface ResubmitStageInput {
  jobId: string;
  stage: ResubmittableStage;
}

/**
 * Dashboard callable: retry a specific pipeline stage for a FAILED job.
 * Resets retryCount and sets the appropriate PENDING status to re-trigger the orchestrator.
 */
export const resubmitStage = onCall<ResubmitStageInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { jobId, stage } = request.data;
    if (!jobId) throw new HttpsError("invalid-argument", "jobId is required");
    if (!stage) throw new HttpsError("invalid-argument", "stage is required");

    const job = await getJob(jobId);

    if (job.status !== JOB_STATUS.FAILED && job.status !== JOB_STATUS.CANCELLED) {
      throw new HttpsError(
        "failed-precondition",
        `Can only resubmit FAILED or CANCELLED jobs. Current status: ${job.status}`
      );
    }

    // Map stage → target status that will re-trigger the correct handler
    const stageToStatus: Record<ResubmittableStage, string> = {
      SCRIPT: JOB_STATUS.SCRIPT_GENERATING,
      VOICE: JOB_STATUS.SCRIPT_APPROVED,   // triggers generateVoiceStage
      AVATAR: JOB_STATUS.TTS_DONE,         // triggers renderAvatarStage
      LIPSYNC: JOB_STATUS.HEYGEN_DONE,     // triggers enhanceLipSyncStage
      POST: JOB_STATUS.LIPSYNC_DONE,       // triggers triggerPostProcessStage
    };

    const targetStatus = stageToStatus[stage];

    await updateJobStatus(jobId, targetStatus as typeof JOB_STATUS[keyof typeof JOB_STATUS], {
      retryCount: 0,
      errorMessage: "",
      resubmittedBy: request.auth.uid,
      resubmittedAt: new Date().toISOString(),
      resubmittedStage: stage,
    } as Record<string, unknown>);

    logger.info("Stage resubmitted", {
      jobId,
      stage,
      targetStatus,
      by: request.auth.uid,
    });

    return { ok: true, targetStatus };
  }
);
