/**
 * GrowUni Video Studio — Sync Labs Webhook Handler
 *
 * Public HTTPS endpoint called by Sync Labs when lip-sync processing completes.
 *
 * On success:
 *   1. Parse and validate payload
 *   2. Look up job by synclabsJobId
 *   3. Download enhanced video → upload to S3 enhanced/
 *   4. Update job assets
 *   5. Set status to LIPSYNC_DONE (orchestrator triggers post-processing)
 *
 * Sync Labs does not sign webhook payloads. We validate the job ID
 * exists and matches our records before processing.
 *
 * Fallback: If this webhook is not received within the expected window,
 * the `pollLipSyncJobs` scheduled function polls every 5 minutes.
 */

import { onRequest } from "firebase-functions/v2/https";
import type { Request, Response } from "express";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { downloadAndStore } from "../../services/synclabs";
import { updateJob, updateJobStatus, appendJobCost } from "../../services/firestore";
import { JOB_STATUS } from "../../config/constants";
import { trackApiCost } from "../analytics/trackCosts";
import { COST_RATES } from "../../config/constants";

// ─── Sync Labs Webhook Payload ────────────────────────────────────────────────

interface SyncLabsWebhookPayload {
  id: string;
  status: "completed" | "failed" | "rejected";
  outputUrl?: string;
  error?: string;
}

// ─── Cloud Function ───────────────────────────────────────────────────────────

export const webhookSyncLabs = onRequest(
  {
    timeoutSeconds: 300,
    memory: "512MiB",
    region: "us-central1",
  },
  async (req: Request, res: Response): Promise<void> => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }

    // ── Parse Payload ──
    let payload: SyncLabsWebhookPayload;
    try {
      payload =
        typeof req.body === "string"
          ? (JSON.parse(req.body) as SyncLabsWebhookPayload)
          : (req.body as SyncLabsWebhookPayload);
    } catch {
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }

    const { id: synclabsJobId, status, outputUrl, error } = payload;

    logger.info("[SyncLabs Webhook] Received", { synclabsJobId, status });

    if (!synclabsJobId) {
      res.status(400).json({ error: "Missing id in payload" });
      return;
    }

    // ── Find Matching Job ──
    const jobsSnap = await getFirestore()
      .collection("jobs")
      .where("synclabsJobId", "==", synclabsJobId)
      .limit(1)
      .get();

    if (jobsSnap.empty) {
      logger.warn("[SyncLabs Webhook] No job found for synclabsJobId", { synclabsJobId });
      res.status(200).json({ ok: true, note: "No matching job" });
      return;
    }

    const jobDoc = jobsSnap.docs[0];
    const jobId = jobDoc.id;
    const job = jobDoc.data();

    // Guard: only process if still in LIPSYNC_PENDING
    if (job.status !== JOB_STATUS.LIPSYNC_PENDING) {
      logger.info("[SyncLabs Webhook] Job already processed, ignoring", {
        jobId,
        currentStatus: job.status as string,
      });
      res.status(200).json({ ok: true, note: "Already processed" });
      return;
    }

    // ── Handle Failure ──
    if (status === "failed" || status === "rejected") {
      const errorMsg = error ?? `Sync Labs job ${status}`;
      logger.error("[SyncLabs Webhook] Lip sync failed", { jobId, synclabsJobId, errorMsg });

      await updateJobStatus(jobId, JOB_STATUS.FAILED, {
        errorMessage: `Sync Labs ${status}: ${errorMsg}`,
      } as Record<string, unknown>);

      res.status(200).json({ ok: true });
      return;
    }

    // ── Handle Success ──
    if (status !== "completed" || !outputUrl) {
      logger.warn("[SyncLabs Webhook] Unexpected status or missing outputUrl", {
        jobId,
        status,
        hasOutputUrl: Boolean(outputUrl),
      });
      res.status(200).json({ ok: true });
      return;
    }

    let downloadResult;
    try {
      downloadResult = await downloadAndStore(outputUrl, jobId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error("[SyncLabs Webhook] Failed to download/store video", { jobId, err: msg });
      await updateJobStatus(jobId, JOB_STATUS.FAILED, {
        errorMessage: `Sync Labs video download failed: ${msg}`,
      } as Record<string, unknown>);
      res.status(200).json({ ok: true });
      return;
    }

    const costUsd = COST_RATES.SYNCLABS_PER_VIDEO;

    // Track cost
    await Promise.all([
      appendJobCost(jobId, {
        service: "synclabs",
        amount: costUsd,
        units: "1 lip sync job (webhook)",
      }),
      trackApiCost({
        jobId,
        service: "synclabs",
        amountUsd: costUsd,
        jobType: job.type as "news" | "exam",
      }),
    ]);

    // Update job assets + advance pipeline
    await updateJob(jobId, {
      "assets.enhancedVideoS3Key": downloadResult.s3Key,
      status: JOB_STATUS.LIPSYNC_DONE,
    } as Parameters<typeof updateJob>[1]);

    logger.info("[SyncLabs Webhook] Job advanced to LIPSYNC_DONE", {
      jobId,
      s3Key: downloadResult.s3Key,
      costUsd,
    });

    res.status(200).json({ ok: true });
  }
);

// ─── Polling Fallback ─────────────────────────────────────────────────────────

/**
 * Poll all LIPSYNC_PENDING jobs and check their Sync Labs status.
 * Called by the `pollLipSyncJobs` scheduled function (every 5 minutes).
 * This is the fallback if the webhook isn't received.
 */
export async function pollPendingLipSyncJobs(): Promise<void> {
  const db = getFirestore();

  const pendingSnap = await db
    .collection("jobs")
    .where("status", "==", JOB_STATUS.LIPSYNC_PENDING)
    .get();

  if (pendingSnap.empty) {
    logger.info("[LipSync Poll] No pending jobs");
    return;
  }

  logger.info("[LipSync Poll] Polling pending jobs", { count: pendingSnap.size });

  const { getLipSyncStatus } = await import("../../services/synclabs");

  const results = await Promise.allSettled(
    pendingSnap.docs.map(async (doc) => {
      const jobId = doc.id;
      const job = doc.data();
      const synclabsJobId = job.synclabsJobId as string | undefined;

      if (!synclabsJobId) {
        logger.warn("[LipSync Poll] Job has no synclabsJobId", { jobId });
        return;
      }

      const statusResult = await getLipSyncStatus(synclabsJobId);

      if (statusResult.status === "completed" && statusResult.outputUrl) {
        logger.info("[LipSync Poll] Job completed via poll", { jobId, synclabsJobId });

        const downloadResult = await downloadAndStore(statusResult.outputUrl, jobId);

        await Promise.all([
          appendJobCost(jobId, {
            service: "synclabs",
            amount: COST_RATES.SYNCLABS_PER_VIDEO,
            units: "1 lip sync job (poll)",
          }),
          trackApiCost({
            jobId,
            service: "synclabs",
            amountUsd: COST_RATES.SYNCLABS_PER_VIDEO,
            jobType: job.type as "news" | "exam",
          }),
        ]);

        await updateJob(jobId, {
          "assets.enhancedVideoS3Key": downloadResult.s3Key,
          status: JOB_STATUS.LIPSYNC_DONE,
        } as Parameters<typeof updateJob>[1]);
      } else if (statusResult.status === "failed" || statusResult.status === "rejected") {
        logger.error("[LipSync Poll] Job failed", { jobId, synclabsJobId });
        await updateJobStatus(jobId, JOB_STATUS.FAILED, {
          errorMessage: `Sync Labs ${statusResult.status}: ${statusResult.error ?? "unknown"}`,
        } as Record<string, unknown>);
      }
      // "processing" or "pending" — do nothing, poll again next cycle
    })
  );

  const failures = results.filter((r) => r.status === "rejected");
  if (failures.length > 0) {
    logger.error("[LipSync Poll] Some polls failed", { failureCount: failures.length });
  }
}
