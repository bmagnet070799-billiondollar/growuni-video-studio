/**
 * GrowUni Video Studio — HeyGen Avatar Rendering Service
 *
 * Submits avatar render jobs to HeyGen v2, tracks status via webhook,
 * and downloads completed videos to S3.
 *
 * Flow:
 *   1. renderVideo()       → submits async job, returns HeyGen job ID
 *   2. HeyGen calls back   → webhookHeyGen function (in index.ts)
 *   3. downloadAndStore()  → fetches rendered video, uploads to S3
 *
 * API key and webhook secret are read from Firestore settings.
 */

import axios from "axios";
import * as crypto from "crypto";
import * as logger from "firebase-functions/logger";
import { getSettings, appendJobCost } from "./firestore";
import { uploadStream, rawVideoKey } from "./s3";
import {
  ENDPOINTS,
  COST_RATES,
  HEYGEN_ASPECT_RATIOS,
  TIMEOUTS,
} from "../config/constants";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface RenderVideoOptions {
  /** S3 presigned URL for the ElevenLabs-generated audio */
  audioUrl: string;
  /** HeyGen avatar ID from the avatar config */
  avatarId: string;
  /** HeyGen background ID or "color:#RRGGBB" */
  backgroundId: string;
  /** Aspect ratio: 9:16 | 16:9 | 1:1 */
  aspectRatio: (typeof HEYGEN_ASPECT_RATIOS)[keyof typeof HEYGEN_ASPECT_RATIOS];
  /** GrowUni job ID for cost tracking */
  jobId: string;
}

export interface RenderVideoResult {
  /** HeyGen's internal video job ID — store in job.heygenJobId */
  heygenJobId: string;
  /** Estimated cost based on duration. Exact cost logged after download. */
  estimatedCostUsd: number;
}

export interface VideoStatusResult {
  heygenJobId: string;
  status: "processing" | "completed" | "failed" | "pending";
  videoUrl?: string;
  /** Duration in seconds, available when status === "completed" */
  durationSec?: number;
  error?: string;
}

export interface DownloadAndStoreResult {
  s3Key: string;
  durationSec: number;
  cost_usd: number;
}

// ─── API Key Helpers ──────────────────────────────────────────────────────────

async function getApiKey(): Promise<string> {
  const settings = await getSettings();
  return settings.apiKeys.heygen;
}

async function getWebhookSecret(): Promise<string> {
  const settings = await getSettings();
  return settings.apiKeys.heygenWebhookSecret;
}

function heygenHeaders(apiKey: string): Record<string, string> {
  return {
    "X-Api-Key": apiKey,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

// ─── Render Video ─────────────────────────────────────────────────────────────

/**
 * Submit an asynchronous avatar render job to HeyGen.
 * The actual video is delivered via webhook callback when complete.
 *
 * @returns HeyGen job ID to store on the Firestore job document
 */
export async function renderVideo(
  options: RenderVideoOptions
): Promise<RenderVideoResult> {
  const { audioUrl, avatarId, backgroundId, aspectRatio, jobId } = options;
  const apiKey = await getApiKey();

  const requestBody = {
    video_inputs: [
      {
        character: {
          type: "avatar",
          avatar_id: avatarId,
          avatar_style: "normal",
        },
        voice: {
          type: "audio",
          audio_url: audioUrl,
        },
        background: backgroundId.startsWith("color:")
          ? { type: "color", value: backgroundId.replace("color:", "") }
          : { type: "library", library_id: backgroundId },
      },
    ],
    dimension: aspectRatioDimensions(aspectRatio),
    aspect_ratio: aspectRatio,
    caption: false,
  };

  logger.info("Submitting HeyGen render job", { jobId, avatarId, aspectRatio });

  const response = await axios.post<{
    error: null | string;
    data: { video_id: string };
  }>(ENDPOINTS.HEYGEN.VIDEO_GENERATE, requestBody, {
    headers: heygenHeaders(apiKey),
    timeout: TIMEOUTS.HEYGEN_SUBMIT,
  });

  if (response.data.error) {
    throw new Error(`HeyGen render submission failed: ${response.data.error}`);
  }

  const heygenJobId = response.data.data.video_id;

  logger.info("HeyGen render job submitted", { jobId, heygenJobId });

  return {
    heygenJobId,
    estimatedCostUsd: 0, // unknown until duration available after render
  };
}

// ─── Poll Status ──────────────────────────────────────────────────────────────

/**
 * Poll the status of a HeyGen render job.
 * Used by the Cloud Tasks poller as a fallback when the webhook isn't received.
 */
export async function getVideoStatus(
  heygenJobId: string
): Promise<VideoStatusResult> {
  const apiKey = await getApiKey();

  const response = await axios.get<{
    error: null | string;
    data: {
      video_id: string;
      status: string;
      video_url?: string;
      duration?: number;
      error?: string;
    };
  }>(ENDPOINTS.HEYGEN.VIDEO_STATUS(heygenJobId), {
    headers: heygenHeaders(apiKey),
    timeout: 15_000,
  });

  if (response.data.error) {
    throw new Error(`HeyGen status check failed: ${response.data.error}`);
  }

  const d = response.data.data;
  const statusMap: Record<string, VideoStatusResult["status"]> = {
    processing: "processing",
    pending: "pending",
    completed: "completed",
    failed: "failed",
  };

  return {
    heygenJobId,
    status: statusMap[d.status] ?? "processing",
    videoUrl: d.video_url,
    durationSec: d.duration,
    error: d.error,
  };
}

// ─── Download & Store ─────────────────────────────────────────────────────────

/**
 * Download the HeyGen-rendered video and upload it to S3.
 * Called after the webhook confirms completion.
 *
 * @param videoUrl   HeyGen-provided download URL (time-limited)
 * @param durationSec  Video duration in seconds (from HeyGen callback)
 * @param jobId      GrowUni job ID
 */
export async function downloadAndStore(
  videoUrl: string,
  durationSec: number,
  jobId: string
): Promise<DownloadAndStoreResult> {
  logger.info("Downloading HeyGen rendered video", { jobId, durationSec });

  const videoResponse = await axios.get<import("stream").Readable>(videoUrl, {
    responseType: "stream",
    timeout: TIMEOUTS.HEYGEN_DOWNLOAD,
  });

  const s3Key = rawVideoKey(jobId);
  await uploadStream(videoResponse.data, s3Key, "video/mp4");

  const costUsd = calculateCost(durationSec);

  await appendJobCost(jobId, {
    service: "heygen",
    amount: costUsd,
    units: `${durationSec}s video`,
  });

  logger.info("HeyGen video stored to S3", { jobId, s3Key, durationSec, costUsd });

  return { s3Key, durationSec, cost_usd: costUsd };
}

// ─── Webhook Signature Verification ──────────────────────────────────────────

/**
 * Verify the HMAC-SHA256 signature on a HeyGen webhook request.
 * Throws if the signature is invalid.
 *
 * @param rawBody    Raw request body Buffer (do NOT parse before calling this)
 * @param signature  Value of the X-HeyGen-Signature header
 */
export async function verifyWebhookSignature(
  rawBody: Buffer,
  signature: string
): Promise<void> {
  const secret = await getWebhookSecret();
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  const sigBuffer = Buffer.from(signature, "hex");
  const expBuffer = Buffer.from(expected, "hex");

  if (
    sigBuffer.length !== expBuffer.length ||
    !crypto.timingSafeEqual(sigBuffer, expBuffer)
  ) {
    throw new Error("HeyGen webhook signature mismatch — request rejected");
  }
}

// ─── Cost Calculator ──────────────────────────────────────────────────────────

/**
 * Calculate HeyGen rendering cost based on video duration.
 * Enterprise plan: ~$0.75 per rendered minute.
 */
export function calculateCost(durationSec: number): number {
  const durationMin = durationSec / 60;
  return Number((durationMin * COST_RATES.HEYGEN_PER_MINUTE).toFixed(6));
}

// ─── Dimension Helper ─────────────────────────────────────────────────────────

function aspectRatioDimensions(
  ratio: (typeof HEYGEN_ASPECT_RATIOS)[keyof typeof HEYGEN_ASPECT_RATIOS]
): { width: number; height: number } {
  switch (ratio) {
    case "9:16":
      return { width: 1080, height: 1920 };
    case "16:9":
      return { width: 1920, height: 1080 };
    case "1:1":
      return { width: 1080, height: 1080 };
    default:
      return { width: 1080, height: 1920 };
  }
}
