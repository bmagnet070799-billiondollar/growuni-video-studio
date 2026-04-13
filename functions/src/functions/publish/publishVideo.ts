/**
 * GrowUni Video Studio — Publish Stage
 *
 * Fires when a job reaches QC_APPROVED. Generates 24-hour presigned
 * download URLs and advances the job to READY_TO_DOWNLOAD.
 *
 * Also exports the generateDownloadUrl callable for refreshing
 * expired download URLs on demand.
 */

import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getJob, updateJob, updateJobStatus } from "../../services/firestore";
import { getSignedUrl } from "../../services/s3";
import { JOB_STATUS } from "../../config/constants";

// ─── URL Expiry ───────────────────────────────────────────────────────────────

// 24 hours — admin needs enough time to log into GrowUni app and upload
const DOWNLOAD_URL_EXPIRY_SEC = 24 * 60 * 60;

// ─── Firestore Trigger ────────────────────────────────────────────────────────

/**
 * Fires on every jobs/{jobId} update.
 * When status transitions to QC_APPROVED, generates download URLs
 * and advances to READY_TO_DOWNLOAD.
 */
export const onJobQCApproved = onDocumentUpdated(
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

    // Only act on QC_APPROVED transition
    if (
      before.status === after.status ||
      after.status !== JOB_STATUS.QC_APPROVED
    ) {
      return;
    }

    const jobId = event.params.jobId;
    logger.info("[Publish] Job QC approved, generating download URLs", { jobId });

    await generateAndSaveDownloadUrls(jobId);
  }
);

// ─── Core: Generate & Save Download URLs ─────────────────────────────────────

async function generateAndSaveDownloadUrls(jobId: string): Promise<void> {
  let job;
  try {
    job = await getJob(jobId);
  } catch (err) {
    logger.error("[Publish] Job not found", { jobId, err });
    return;
  }

  const assets = job.assets as {
    finalVideoS3Key?: string;
    thumbnailS3Key?: string;
  };

  if (!assets.finalVideoS3Key) {
    logger.error("[Publish] No finalVideoS3Key — cannot generate download URL", { jobId });
    await updateJobStatus(jobId, JOB_STATUS.FAILED, {
      errorMessage: "Publish failed: no final video asset",
    } as Record<string, unknown>);
    return;
  }

  try {
    const expiresAt = new Date(
      Date.now() + DOWNLOAD_URL_EXPIRY_SEC * 1000
    ).toISOString();

    // Generate presigned URLs
    const [downloadUrl, thumbnailUrl] = await Promise.all([
      getSignedUrl(assets.finalVideoS3Key, DOWNLOAD_URL_EXPIRY_SEC),
      assets.thumbnailS3Key
        ? getSignedUrl(assets.thumbnailS3Key, DOWNLOAD_URL_EXPIRY_SEC)
        : Promise.resolve(""),
    ]);

    await updateJob(jobId, {
      downloadUrl,
      thumbnailUrl: thumbnailUrl || undefined,
      downloadUrlExpiresAt: expiresAt,
      status: JOB_STATUS.READY_TO_DOWNLOAD,
    } as Parameters<typeof updateJob>[1]);

    logger.info("[Publish] Download URL generated, job ready", {
      jobId,
      expiresAt,
      hasThumbnail: Boolean(thumbnailUrl),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("[Publish] Failed to generate download URL", { jobId, error: message });
    await updateJobStatus(jobId, JOB_STATUS.FAILED, {
      errorMessage: `Publish failed: ${message}`,
    } as Record<string, unknown>);
  }
}

// ─── Callable: Finalize Job ───────────────────────────────────────────────────

interface FinalizeJobInput {
  jobId: string;
}

/**
 * Manually trigger URL generation for a QC_APPROVED job.
 * Used if the automatic trigger failed or URLs need refreshing.
 */
export const finalizeJob = onCall<FinalizeJobInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { jobId } = request.data;
    if (!jobId) throw new HttpsError("invalid-argument", "jobId is required");

    const job = await getJob(jobId);
    const allowedStatuses: string[] = [
      JOB_STATUS.QC_APPROVED,
      JOB_STATUS.READY_TO_DOWNLOAD, // refresh expired URLs
    ];

    if (!allowedStatuses.includes(job.status)) {
      throw new HttpsError(
        "failed-precondition",
        `Cannot finalize job with status ${job.status}`
      );
    }

    await generateAndSaveDownloadUrls(jobId);

    const updatedJob = await getJob(jobId);

    return {
      downloadUrl: updatedJob.downloadUrl as string | undefined,
      thumbnailUrl: updatedJob.thumbnailUrl as string | undefined,
      expiresAt: updatedJob.downloadUrlExpiresAt as string | undefined,
    };
  }
);
