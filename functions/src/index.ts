/**
 * GrowUni Video Studio — Firebase Cloud Functions Entry Point
 *
 * All Cloud Functions must be exported from this file for Firebase CLI discovery.
 * Functions are grouped by pipeline stage for clarity.
 *
 * Naming conventions:
 *   Scheduled  → camelCase (e.g. ingestNews, pollLipSyncJobs)
 *   Triggered  → on{Entity}{Event} (e.g. onJobCreated, onJobStatusChanged)
 *   Callable   → verbNoun (e.g. createJob, approveScript, regenerateScript)
 *   Webhooks   → webhook{Service} (e.g. webhookHeyGen, webhookSyncLabs)
 */

import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";
import * as logger from "firebase-functions/logger";

// ─── Initialize Firebase Admin SDK ───────────────────────────────────────────
// In production, Application Default Credentials are used automatically.
// In local dev, set GOOGLE_APPLICATION_CREDENTIALS to your service account path.
initializeApp();

setGlobalOptions({
  region: "us-central1",
  maxInstances: 50,
});

logger.info("GrowUni Video Studio Functions initializing", {
  project: process.env.GCLOUD_PROJECT ?? "local",
  nodeVersion: process.version,
});

// ─── ① News Ingestion ────────────────────────────────────────────────────────
// Scheduled every 15 minutes + manual callables for approving/rejecting items

export {
  ingestNews,       // onSchedule: every 15 min, fetches + analyses news
  onNewsApproved,   // onDocumentUpdated: news_queue → creates job when APPROVED
  approveNewsItem,  // onCall: manually approve a news_queue item
  rejectNewsItem,   // onCall: reject a news_queue item
} from "./functions/news/fetchNews";

// ─── ② Script Generation & Review ───────────────────────────────────────────
// Job creation callables + Firestore trigger for auto-generating scripts

export {
  onJobCreated,     // onDocumentCreated: jobs → triggers script generation
  createJob,        // onCall: create a new exam video job from the dashboard
  createJobFromNews, // onCall: manually create job from an approved news item
  approveScript,    // onCall: approve a reviewed script (with optional edits)
  rejectJob,        // onCall: cancel a job at any stage with a reason
  markAsPublished,  // onCall: mark a READY_TO_DOWNLOAD job as PUBLISHED
} from "./functions/scripts/generateScript";

// ─── ③ Script Regeneration ───────────────────────────────────────────────────

export {
  regenerateScript,   // onCall: re-run Claude with editor feedback
  pollLipSyncJobs,    // onSchedule: every 5 min, polls Sync Labs fallback
  generatePreviewUrl, // onCall: generate 1-hour presigned URL for QC preview
} from "./functions/scripts/regenerateScript";

// ─── ④ Pipeline Orchestrator ─────────────────────────────────────────────────
// Central Firestore trigger that drives all status transitions

export {
  onJobStatusChanged, // onDocumentUpdated: jobs → routes to stage handlers
  resubmitStage,      // onCall: retry a specific stage for a FAILED job
} from "./functions/pipeline/orchestrator";

// ─── ⑤ Webhooks ──────────────────────────────────────────────────────────────
// Public HTTP endpoints called by HeyGen, Sync Labs, and Cloud Run

export {
  webhookHeyGen,    // onRequest POST: HeyGen avatar render completion
} from "./functions/webhooks/heygenWebhook";

export {
  webhookSyncLabs,  // onRequest POST: Sync Labs lip-sync completion
} from "./functions/webhooks/synclabsWebhook";

export {
  webhookCloudRun,  // onRequest POST: Cloud Run FFmpeg post-processing completion
  approveQC,        // onCall: pass QC review for a video
  sendToManualEdit, // onCall: send a QC_PENDING video to manual editing
} from "./functions/postprocess/postProcessComplete";

// ─── ⑥ Publish & Download ────────────────────────────────────────────────────

export {
  onJobQCApproved, // onDocumentUpdated: jobs → generates download URLs on QC_APPROVED
  finalizeJob,     // onCall: manually trigger download URL generation
} from "./functions/publish/publishVideo";
