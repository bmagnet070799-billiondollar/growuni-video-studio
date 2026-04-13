/**
 * GrowUni Video Studio — Cloud Run Completion Webhook
 *
 * HTTP endpoint called by the Cloud Run FFmpeg service after post-processing.
 * Secured by a Bearer token (CLOUD_RUN_API_KEY from settings).
 *
 * Cloud Run POSTs:
 *   { jobId, finalVideoS3Key, thumbnailS3Key, durationSec, fileSizeBytes }
 *
 * On receipt:
 *   1. Validate Bearer token
 *   2. Update job assets with final video + thumbnail S3 keys
 *   3. Run automated pre-QC checks (duration, file size sanity)
 *   4. Set status to QC_PENDING
 */

import { onRequest } from "firebase-functions/v2/https";
import type { Request, Response } from "express";
import * as logger from "firebase-functions/logger";
import { getJob, updateJob, updateJobStatus, getSettings } from "../../services/firestore";
import { JOB_STATUS } from "../../config/constants";
import { trackJobCompletion, trackApiCost } from "../analytics/trackCosts";
import { estimateS3Cost } from "../../services/s3";

// ─── Cloud Run Callback Payload ───────────────────────────────────────────────

interface CloudRunCallbackPayload {
  jobId: string;
  finalVideoS3Key: string;
  thumbnailS3Key: string;
  durationSec: number;
  fileSizeBytes: number;
  /** Cost of the Cloud Run job in USD */
  processingCostUsd?: number;
}

interface AutoQCResult {
  passed: boolean;
  issues: string[];
}

// ─── Automated Pre-QC Checks ──────────────────────────────────────────────────

function runAutoQC(
  jobType: string,
  durationSec: number,
  fileSizeBytes: number
): AutoQCResult {
  const issues: string[] = [];

  // Duration sanity checks
  if (jobType === "news") {
    if (durationSec < 45) issues.push(`Duration ${durationSec}s is too short for news (min 45s)`);
    if (durationSec > 90) issues.push(`Duration ${durationSec}s is too long for news (max 90s)`);
  } else {
    if (durationSec < 90) issues.push(`Duration ${durationSec}s is too short for exam (min 90s)`);
    if (durationSec > 360) issues.push(`Duration ${durationSec}s exceeds exam limit (max 360s)`);
  }

  // File size sanity checks (too small = likely corrupt)
  const minSizeMb = 5 * 1024 * 1024; // 5 MB
  const maxSizeMb = 500 * 1024 * 1024; // 500 MB
  if (fileSizeBytes < minSizeMb) {
    issues.push(`File size ${Math.round(fileSizeBytes / 1024 / 1024)}MB is suspiciously small`);
  }
  if (fileSizeBytes > maxSizeMb) {
    issues.push(`File size ${Math.round(fileSizeBytes / 1024 / 1024)}MB exceeds 500MB limit`);
  }

  return { passed: issues.length === 0, issues };
}

// ─── Cloud Function ───────────────────────────────────────────────────────────

export const webhookCloudRun = onRequest(
  {
    timeoutSeconds: 60,
    memory: "256MiB",
    region: "us-central1",
  },
  async (req: Request, res: Response): Promise<void> => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }

    // ── Bearer Token Auth ──
    const authHeader = req.headers.authorization ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

    let settings;
    try {
      settings = await getSettings();
    } catch (err) {
      logger.error("[CloudRun Webhook] Failed to load settings", { err });
      res.status(500).json({ error: "Internal configuration error" });
      return;
    }

    if (!token || token !== settings.cloudRun.apiKey) {
      logger.error("[CloudRun Webhook] Invalid or missing Bearer token");
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    // ── Parse Payload ──
    let payload: CloudRunCallbackPayload;
    try {
      payload =
        typeof req.body === "string"
          ? (JSON.parse(req.body) as CloudRunCallbackPayload)
          : (req.body as CloudRunCallbackPayload);
    } catch {
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }

    const { jobId, finalVideoS3Key, thumbnailS3Key, durationSec, fileSizeBytes } = payload;

    if (!jobId || !finalVideoS3Key || !thumbnailS3Key) {
      res.status(400).json({ error: "Missing required fields: jobId, finalVideoS3Key, thumbnailS3Key" });
      return;
    }

    logger.info("[CloudRun Webhook] Post-processing complete", {
      jobId,
      durationSec,
      fileSizeMb: Math.round(fileSizeBytes / 1024 / 1024),
    });

    // ── Fetch Job ──
    let job;
    try {
      job = await getJob(jobId);
    } catch {
      logger.error("[CloudRun Webhook] Job not found", { jobId });
      res.status(404).json({ error: "Job not found" });
      return;
    }

    // ── Auto QC ──
    const qcResult = runAutoQC(job.type as string, durationSec, fileSizeBytes);

    if (!qcResult.passed) {
      logger.warn("[CloudRun Webhook] Auto QC issues detected", {
        jobId,
        issues: qcResult.issues,
      });
    }

    // ── Track Costs ──
    const s3CostUsd = estimateS3Cost(fileSizeBytes);
    const processingCostUsd = payload.processingCostUsd ?? 0.05; // Cloud Run estimate

    await Promise.all([
      trackApiCost({ jobId, service: "s3", amountUsd: s3CostUsd, jobType: job.type as "news" | "exam" }),
    ]);

    logger.info("[CloudRun Webhook] Storage cost estimated", { jobId, s3CostUsd, processingCostUsd });

    // ── Update Job + Advance Status ──
    await updateJob(jobId, {
      "assets.finalVideoS3Key": finalVideoS3Key,
      "assets.thumbnailS3Key": thumbnailS3Key,
      durationSec,
      fileSizeBytes,
      autoQCPassed: qcResult.passed,
      autoQCIssues: qcResult.issues,
      status: JOB_STATUS.QC_PENDING,
    } as Parameters<typeof updateJob>[1]);

    // Track daily production count once video reaches QC stage
    await trackJobCompletion(jobId, job.type as "news" | "exam");

    logger.info("[CloudRun Webhook] Job advanced to QC_PENDING", {
      jobId,
      autoQCPassed: qcResult.passed,
      qcIssues: qcResult.issues.length,
    });

    res.status(200).json({ ok: true });
  }
);

// ─── Callable: Approve QC ─────────────────────────────────────────────────────

import { onCall, HttpsError } from "firebase-functions/v2/https";

interface ApproveQCInput {
  jobId: string;
  checklistResults: Record<string, boolean>;
  score: number;
  notes?: string;
}

export const approveQC = onCall<ApproveQCInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { jobId, checklistResults, score, notes } = request.data;

    if (!jobId) throw new HttpsError("invalid-argument", "jobId is required");
    if (score < 0 || score > 100) throw new HttpsError("invalid-argument", "score must be 0-100");

    let job;
    try {
      job = await getJob(jobId);
    } catch {
      throw new HttpsError("not-found", `Job ${jobId} not found`);
    }

    if (job.status !== JOB_STATUS.QC_PENDING) {
      throw new HttpsError(
        "failed-precondition",
        `Job is ${job.status}, expected QC_PENDING`
      );
    }

    await updateJob(jobId, {
      qcScore: score,
      qcChecklist: checklistResults,
      qcNotes: notes ?? "",
      qcApprovedBy: request.auth.uid,
      qcApprovedAt: new Date().toISOString(),
      status: JOB_STATUS.QC_APPROVED,
    } as Parameters<typeof updateJob>[1]);

    logger.info("QC approved", { jobId, score, approvedBy: request.auth.uid });

    return { ok: true };
  }
);

interface SendToManualEditInput {
  jobId: string;
}

export const sendToManualEdit = onCall<SendToManualEditInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { jobId } = request.data;
    if (!jobId) throw new HttpsError("invalid-argument", "jobId is required");

    const job = await getJob(jobId);
    if (job.status !== JOB_STATUS.QC_PENDING && job.status !== JOB_STATUS.QC_APPROVED) {
      throw new HttpsError("failed-precondition", `Cannot send job ${job.status} to manual edit`);
    }

    await updateJobStatus(jobId, JOB_STATUS.MANUAL_EDIT_PENDING);

    logger.info("Job sent to manual edit", { jobId, by: request.auth.uid });
    return { ok: true };
  }
);
