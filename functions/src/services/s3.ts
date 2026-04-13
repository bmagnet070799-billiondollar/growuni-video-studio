/**
 * GrowUni Video Studio — AWS S3 Service
 *
 * Handles all media asset storage: audio, raw video, lip-synced video,
 * final post-processed video, and thumbnails.
 *
 * Credentials are loaded from Firestore settings on first use and cached.
 * All paths follow: {prefix}/{jobId}/{filename}
 */

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl as awsGetSignedUrl } from "@aws-sdk/s3-request-presigner";
import * as logger from "firebase-functions/logger";
import type { Readable } from "stream";
import { getSettings } from "./firestore";
import { S3_PATHS } from "../config/constants";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UploadResult {
  s3Key: string;
  bucket: string;
  sizeBytes: number;
  contentType: string;
  etag: string;
}

export interface DownloadResult {
  buffer: Buffer;
  contentType: string;
  contentLength: number;
}

// Re-export S3_PATHS for convenience
export { S3_PATHS };

// ─── Client Singleton ─────────────────────────────────────────────────────────

let s3Client: S3Client | null = null;
let s3Bucket: string | null = null;

async function getClient(): Promise<{ client: S3Client; bucket: string }> {
  if (s3Client && s3Bucket) {
    return { client: s3Client, bucket: s3Bucket };
  }

  const settings = await getSettings();
  const { accessKeyId, secretAccessKey, region, bucket } = settings.aws;

  s3Client = new S3Client({
    region,
    credentials: { accessKeyId, secretAccessKey },
  });
  s3Bucket = bucket;

  logger.info("S3 client initialized", { region, bucket });
  return { client: s3Client, bucket: s3Bucket };
}

// ─── Path Builders ────────────────────────────────────────────────────────────

export function buildS3Key(
  prefix: (typeof S3_PATHS)[keyof typeof S3_PATHS],
  jobId: string,
  filename: string
): string {
  return `${prefix}/${jobId}/${filename}`;
}

export function audioKey(jobId: string): string {
  return buildS3Key(S3_PATHS.AUDIO, jobId, "voice.mp3");
}

export function rawVideoKey(jobId: string): string {
  return buildS3Key(S3_PATHS.RAW_VIDEO, jobId, "heygen_raw.mp4");
}

export function enhancedVideoKey(jobId: string): string {
  return buildS3Key(S3_PATHS.ENHANCED_VIDEO, jobId, "lipsync.mp4");
}

export function finalVideoKey(jobId: string): string {
  return buildS3Key(S3_PATHS.FINAL_VIDEO, jobId, "final.mp4");
}

export function thumbnailKey(jobId: string): string {
  return buildS3Key(S3_PATHS.THUMBNAILS, jobId, "thumb.jpg");
}

// ─── Upload ───────────────────────────────────────────────────────────────────

/**
 * Upload a Buffer to S3.
 * @param buffer    File content
 * @param s3Key     Full S3 object key (use buildS3Key / helper fns above)
 * @param contentType  MIME type
 * @param metadata  Optional key-value metadata stored with the object
 */
export async function uploadFile(
  buffer: Buffer,
  s3Key: string,
  contentType: string,
  metadata: Record<string, string> = {}
): Promise<UploadResult> {
  const { client, bucket } = await getClient();

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: s3Key,
    Body: buffer,
    ContentType: contentType,
    ContentLength: buffer.length,
    Metadata: metadata,
    ServerSideEncryption: "AES256",
  });

  const response = await client.send(command);

  logger.info("S3 upload complete", {
    key: s3Key,
    sizeBytes: buffer.length,
    etag: response.ETag,
  });

  return {
    s3Key,
    bucket,
    sizeBytes: buffer.length,
    contentType,
    etag: response.ETag ?? "",
  };
}

/**
 * Upload a Readable stream to S3.
 * Useful when piping HTTP response bodies directly to S3.
 */
export async function uploadStream(
  stream: Readable,
  s3Key: string,
  contentType: string
): Promise<UploadResult> {
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("end", resolve);
    stream.on("error", reject);
  });
  const buffer = Buffer.concat(chunks);
  return uploadFile(buffer, s3Key, contentType);
}

// ─── Download ─────────────────────────────────────────────────────────────────

/**
 * Download an S3 object into memory as a Buffer.
 */
export async function downloadFile(s3Key: string): Promise<DownloadResult> {
  const { client, bucket } = await getClient();

  const command = new GetObjectCommand({ Bucket: bucket, Key: s3Key });
  const response = await client.send(command);

  if (!response.Body) {
    throw new Error(`S3 GetObject returned empty body for key: ${s3Key}`);
  }

  const chunks: Uint8Array[] = [];
  const readable = response.Body as Readable;
  await new Promise<void>((resolve, reject) => {
    readable.on("data", (chunk: Uint8Array) => chunks.push(chunk));
    readable.on("end", resolve);
    readable.on("error", reject);
  });

  const buffer = Buffer.concat(chunks);

  logger.info("S3 download complete", {
    key: s3Key,
    sizeBytes: buffer.length,
  });

  return {
    buffer,
    contentType: response.ContentType ?? "application/octet-stream",
    contentLength: response.ContentLength ?? buffer.length,
  };
}

// ─── Signed URLs ──────────────────────────────────────────────────────────────

/**
 * Generate a presigned GET URL for temporary direct-access to a private S3 object.
 * @param s3Key     S3 object key
 * @param expiresIn Expiry in seconds (default: 3600 = 1 hour)
 */
export async function getSignedUrl(
  s3Key: string,
  expiresIn = 3600
): Promise<string> {
  const { client, bucket } = await getClient();

  const command = new GetObjectCommand({ Bucket: bucket, Key: s3Key });
  const url = await awsGetSignedUrl(client, command, { expiresIn });

  logger.info("S3 signed URL generated", { key: s3Key, expiresIn });
  return url;
}

// ─── Delete ───────────────────────────────────────────────────────────────────

/**
 * Delete an S3 object. Safe to call even if the object doesn't exist.
 */
export async function deleteFile(s3Key: string): Promise<void> {
  const { client, bucket } = await getClient();

  const command = new DeleteObjectCommand({ Bucket: bucket, Key: s3Key });
  await client.send(command);

  logger.info("S3 object deleted", { key: s3Key });
}

// ─── Existence Check ──────────────────────────────────────────────────────────

/**
 * Check if an S3 object exists without downloading it.
 */
export async function fileExists(s3Key: string): Promise<boolean> {
  const { client, bucket } = await getClient();

  try {
    const command = new HeadObjectCommand({ Bucket: bucket, Key: s3Key });
    await client.send(command);
    return true;
  } catch (err: unknown) {
    const awsErr = err as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (
      awsErr.name === "NotFound" ||
      awsErr.$metadata?.httpStatusCode === 404
    ) {
      return false;
    }
    throw err;
  }
}

// ─── CloudFront URL Builder ───────────────────────────────────────────────────

/**
 * Build a CloudFront URL for a final/published asset.
 * These are unsigned — use only for public or CDN-cached content.
 * For admin-only access, use getSignedUrl() with presigned S3 URLs instead.
 */
export async function getCloudFrontUrl(s3Key: string): Promise<string> {
  const settings = await getSettings();
  const domain = settings.cloudfront.distributionDomain;
  return `https://${domain}/${s3Key}`;
}

// ─── Cost Estimation ─────────────────────────────────────────────────────────

/**
 * Estimate S3 storage + egress cost for a single video file.
 * Used for analytics tracking.
 */
export function estimateS3Cost(fileSizeBytes: number): number {
  const GB = fileSizeBytes / (1024 * 1024 * 1024);
  // Monthly storage cost + one egress (download for GrowUni upload)
  const storageCost = GB * 0.023;
  const egressCost = GB * 0.09;
  return Number((storageCost + egressCost).toFixed(6));
}
