/**
 * GrowUni Video Studio — HeyGen Webhook Handler
 *
 * Public HTTPS endpoint called by HeyGen when an async avatar render completes.
 * Security: HMAC-SHA256 signature verified against HEYGEN_WEBHOOK_SECRET
 * before any processing begins.
 *
 * On success:
 *   1. Verify signature
 *   2. Look up job by heygenJobId
 *   3. Download rendered video → upload to S3 raw/
 *   4. Update job assets
 *   5. Set status to HEYGEN_DONE (orchestrator takes over)
 *
 * On failure from HeyGen:
 *   Set status to FAILED, log error details.
 */

import { onRequest } from "firebase-functions/v2/https";
import type { Request, Response } from "express";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { verifyWebhookSignature, downloadAndStore } from "../../services/heygen";
import { updateJob, updateJobStatus, appendJobCost } from "../../services/firestore";
import { JOB_STATUS } from "../../config/constants";
import { trackApiCost } from "../analytics/trackCosts";

// ─── HeyGen Webhook Payload ───────────────────────────────────────────────────

interface HeyGenWebhookPayload {
  event_type: string;
  event_data: {
    video_id: string;
    status: "completed" | "failed";
    video_url?: string;
    duration?: number;
    error?: string;
    thumbnail_url?: string;
  };
}

// ─── Cloud Function ───────────────────────────────────────────────────────────

export const webhookHeyGen = onRequest(
  {
    timeoutSeconds: 300,
    memory: "512MiB",
    region: "us-central1",
    // No authentication — security is via HMAC signature verification
  },
  async (req: Request, res: Response): Promise<void> => {
    // ── Signature Verification ──
    const signature = req.headers["x-heygen-signature"] as string | undefined;
    if (!signature) {
      logger.warn("[HeyGen Webhook] Missing signature header");
      res.status(401).json({ error: "Missing X-HeyGen-Signature header" });
      return;
    }

    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!rawBody) {
      logger.error("[HeyGen Webhook] rawBody not available — check middleware config");
      res.status(500).json({ error: "Raw body unavailable" });
      return;
    }

    try {
      await verifyWebhookSignature(rawBody, signature);
    } catch (err) {
      logger.error("[HeyGen Webhook] Signature verification failed", { err });
      res.status(401).json({ error: "Invalid signature" });
      return;
    }

    // ── Parse Payload ──
    let payload: HeyGenWebhookPayload;
    try {
      payload = JSON.parse(rawBody.toString("utf8")) as HeyGenWebhookPayload;
    } catch {
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }

    const { event_type, event_data } = payload;
    logger.info("[HeyGen Webhook] Received", {
      event_type,
      video_id: event_data.video_id,
      status: event_data.status,
    });

    // Only handle video_generation events
    if (event_type !== "avatar_video.success" && event_type !== "avatar_video.fail") {
      res.status(200).json({ ok: true, note: "Event type ignored" });
      return;
    }

    const heygenJobId = event_data.video_id;

    // ── Find Matching Job ──
    const jobsSnap = await getFirestore()
      .collection("jobs")
      .where("heygenJobId", "==", heygenJobId)
      .limit(1)
      .get();

    if (jobsSnap.empty) {
      logger.error("[HeyGen Webhook] No job found for heygenJobId", { heygenJobId });
      // Return 200 so HeyGen doesn't retry — this is a permanent mismatch
      res.status(200).json({ ok: true, note: "No matching job" });
      return;
    }

    const jobDoc = jobsSnap.docs[0];
    const jobId = jobDoc.id;
    const job = jobDoc.data();

    // ── Handle Failure ──
    if (event_data.status === "failed") {
      const errorMsg = event_data.error ?? "HeyGen render failed (no details)";
      logger.error("[HeyGen Webhook] Render failed", { jobId, heygenJobId, errorMsg });

      await updateJobStatus(jobId, JOB_STATUS.FAILED, {
        errorMessage: `HeyGen render failed: ${errorMsg}`,
        heygenError: errorMsg,
      } as Record<string, unknown>);

      res.status(200).json({ ok: true });
      return;
    }

    // ── Handle Success ──
    if (!event_data.video_url) {
      logger.error("[HeyGen Webhook] Completed event missing video_url", { jobId });
      res.status(200).json({ ok: true, note: "Missing video_url in completed event" });
      return;
    }

    const durationSec = event_data.duration ?? 60;

    let downloadResult;
    try {
      downloadResult = await downloadAndStore(
        event_data.video_url,
        durationSec,
        jobId
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error("[HeyGen Webhook] Failed to download/store video", { jobId, err: msg });
      await updateJobStatus(jobId, JOB_STATUS.FAILED, {
        errorMessage: `HeyGen video download failed: ${msg}`,
      } as Record<string, unknown>);
      res.status(200).json({ ok: true });
      return;
    }

    // Track cost
    await Promise.all([
      appendJobCost(jobId, {
        service: "heygen",
        amount: downloadResult.cost_usd,
        units: `${durationSec}s render`,
      }),
      trackApiCost({
        jobId,
        service: "heygen",
        amountUsd: downloadResult.cost_usd,
        jobType: job.type as "news" | "exam",
      }),
    ]);

    // Update job assets + advance pipeline
    await updateJob(jobId, {
      "assets.rawVideoS3Key": downloadResult.s3Key,
      durationSec,
      status: JOB_STATUS.HEYGEN_DONE,
    } as Parameters<typeof updateJob>[1]);

    logger.info("[HeyGen Webhook] Job advanced to HEYGEN_DONE", {
      jobId,
      s3Key: downloadResult.s3Key,
      durationSec,
      costUsd: downloadResult.cost_usd,
    });

    res.status(200).json({ ok: true });
  }
);
