/**
 * GrowUni Video Studio — Sync Labs Lip Sync Service
 *
 * Submits the HeyGen-rendered video + ElevenLabs audio to Sync Labs
 * for wav2lip++ lip sync enhancement. This runs on every video in the
 * pipeline — it's mandatory, not optional.
 *
 * Flow:
 *   1. enhanceLipSync()   → submits async job, returns Sync Labs job ID
 *   2. taskPollLipSync()  → Cloud Tasks poller checks status with backoff
 *   3. downloadAndStore() → fetches synced video, uploads to S3
 *
 * API key is read from Firestore settings/studio.apiKeys.synclabs.
 */

import axios from "axios";
import * as logger from "firebase-functions/logger";
import { getSettings, appendJobCost } from "./firestore";
import { uploadStream, enhancedVideoKey } from "./s3";
import {
  ENDPOINTS,
  SYNCLABS_MODEL,
  COST_RATES,
  THRESHOLDS,
} from "../config/constants";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface LipSyncOptions {
  /** S3 presigned URL for the HeyGen raw video */
  videoUrl: string;
  /** S3 presigned URL for the ElevenLabs audio */
  audioUrl: string;
  /** GrowUni job ID */
  jobId: string;
  /** Optional webhook URL for Sync Labs to call on completion */
  webhookUrl?: string;
}

export interface LipSyncResult {
  /** Sync Labs job ID — store in job.synclabsJobId */
  synclabsJobId: string;
  /** Current status at submission time (always "processing" on submit) */
  status: SyncLabsStatus;
}

export interface LipSyncStatusResult {
  synclabsJobId: string;
  status: SyncLabsStatus;
  /** Download URL — only present when status === "completed" */
  outputUrl?: string;
  /** Error message — only present when status === "failed" */
  error?: string;
  /** Progress 0-100, if provided by the API */
  progress?: number;
}

export type SyncLabsStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "rejected";

export interface DownloadAndStoreResult {
  s3Key: string;
  cost_usd: number;
}

// ─── API Key Helper ───────────────────────────────────────────────────────────

async function getApiKey(): Promise<string> {
  const settings = await getSettings();
  return settings.apiKeys.synclabs;
}

function syncLabsHeaders(apiKey: string): Record<string, string> {
  return {
    "x-api-key": apiKey,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

// ─── Submit Lip Sync Job ──────────────────────────────────────────────────────

/**
 * Submit a lip sync enhancement job to Sync Labs.
 * Uses wav2lip++ model (Pro plan required).
 *
 * @returns Sync Labs job ID to store on the Firestore job document
 */
export async function enhanceLipSync(
  options: LipSyncOptions
): Promise<LipSyncResult> {
  const { videoUrl, audioUrl, jobId } = options;
  const apiKey = await getApiKey();

  const requestBody = {
    model: SYNCLABS_MODEL,
    videoUrl,
    audioUrl,
    synergize: true,                    // wav2lip++ quality enhancement
    pads: [0, 10, 0, 0],               // top, bottom, left, right padding (px)
    webhookUrl: options.webhookUrl ?? null, // Use webhook if configured, else poll
  };

  logger.info("Submitting Sync Labs lip sync job", { jobId, model: SYNCLABS_MODEL });

  const response = await axios.post<{
    id: string;
    status: string;
    error?: string;
  }>(ENDPOINTS.SYNCLABS.LIPSYNC, requestBody, {
    headers: syncLabsHeaders(apiKey),
    timeout: 30_000,
  });

  if (response.data.error) {
    throw new Error(`Sync Labs submission failed: ${response.data.error}`);
  }

  const synclabsJobId = response.data.id;

  logger.info("Sync Labs job submitted", { jobId, synclabsJobId });

  return {
    synclabsJobId,
    status: mapStatus(response.data.status),
  };
}

// ─── Poll Job Status ──────────────────────────────────────────────────────────

/**
 * Check the current status of a Sync Labs lip sync job.
 * Called by the Cloud Tasks polling function with exponential backoff.
 */
export async function getLipSyncStatus(
  synclabsJobId: string
): Promise<LipSyncStatusResult> {
  const apiKey = await getApiKey();

  const response = await axios.get<{
    id: string;
    status: string;
    outputUrl?: string;
    error?: string;
    progress?: number;
  }>(ENDPOINTS.SYNCLABS.STATUS(synclabsJobId), {
    headers: syncLabsHeaders(apiKey),
    timeout: 15_000,
  });

  const result: LipSyncStatusResult = {
    synclabsJobId,
    status: mapStatus(response.data.status),
    outputUrl: response.data.outputUrl,
    error: response.data.error,
    progress: response.data.progress,
  };

  logger.info("Sync Labs status checked", {
    synclabsJobId,
    status: result.status,
    progress: result.progress,
  });

  return result;
}

// ─── Download & Store ─────────────────────────────────────────────────────────

/**
 * Download the Sync Labs-enhanced video and upload it to S3.
 * Called once getLipSyncStatus() returns status === "completed".
 *
 * @param outputUrl  Sync Labs download URL (time-limited)
 * @param jobId      GrowUni job ID
 */
export async function downloadAndStore(
  outputUrl: string,
  jobId: string
): Promise<DownloadAndStoreResult> {
  logger.info("Downloading Sync Labs output", { jobId, outputUrl: outputUrl.slice(0, 80) });

  const response = await axios.get<import("stream").Readable>(outputUrl, {
    responseType: "stream",
    timeout: 180_000,
  });

  const s3Key = enhancedVideoKey(jobId);
  await uploadStream(response.data, s3Key, "video/mp4");

  const costUsd = COST_RATES.SYNCLABS_PER_VIDEO;

  await appendJobCost(jobId, {
    service: "synclabs",
    amount: costUsd,
    units: "1 lip sync job",
  });

  logger.info("Sync Labs video stored to S3", { jobId, s3Key, costUsd });

  return { s3Key, cost_usd: costUsd };
}

// ─── Retry Scheduling ─────────────────────────────────────────────────────────

/**
 * Calculate the next polling delay in seconds using exponential backoff.
 * Intervals defined in THRESHOLDS.POLL_INTERVALS_SEC.
 *
 * @param attemptIndex  Zero-based attempt count
 */
export function getNextPollDelaySec(attemptIndex: number): number {
  const intervals = THRESHOLDS.POLL_INTERVALS_SEC;
  const idx = Math.min(attemptIndex, intervals.length - 1);
  return intervals[idx];
}

/**
 * Determine whether polling should be abandoned based on attempt count.
 * Sync Labs typically completes within 5-10 minutes.
 */
export function shouldAbortPolling(
  attemptIndex: number,
  maxAttempts = THRESHOLDS.MAX_STAGE_RETRIES
): boolean {
  return attemptIndex >= maxAttempts;
}

// ─── Cost Calculator ──────────────────────────────────────────────────────────

/**
 * Sync Labs Pro plan: flat $100/month.
 * Amortised per video across expected volume.
 */
export function calculateCost(): number {
  return COST_RATES.SYNCLABS_PER_VIDEO;
}

// ─── Status Mapper ────────────────────────────────────────────────────────────

function mapStatus(raw: string): SyncLabsStatus {
  const map: Record<string, SyncLabsStatus> = {
    pending: "pending",
    processing: "processing",
    running: "processing",
    completed: "completed",
    failed: "failed",
    rejected: "rejected",
  };
  return map[raw?.toLowerCase()] ?? "processing";
}
