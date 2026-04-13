/**
 * GrowUni Video Studio — Firestore Service
 *
 * Helper functions for all Firestore collections.
 * Settings are cached in-memory with a 5-minute TTL to avoid
 * repeated reads on every function invocation.
 */

import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import type { JobStatus, NewsQueueStatus } from "../config/constants";

// ─── Firestore Instance ───────────────────────────────────────────────────────

function db() {
  return getFirestore();
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface VoiceSettings {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
}

export interface Avatar {
  id: string;
  name: string;
  gender: "male" | "female";
  language: string[];
  heygenAvatarId: string;
  elevenLabsVoiceId: string;
  raskVoiceId?: string;
  voiceSettings: VoiceSettings;
  isActive: boolean;
}

export interface Template {
  id: string;
  name: string;
  type: "news" | "exam";
  model: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  userPromptTemplate: string;
  isActive: boolean;
}

export interface StudioSettings {
  apiKeys: {
    anthropic: string;
    elevenlabs: string;
    heygen: string;
    heygenWebhookSecret: string;
    synclabs: string;
    rask: string;
    newsapi: string;
  };
  aws: {
    accessKeyId: string;
    secretAccessKey: string;
    region: string;
    bucket: string;
  };
  cloudfront: {
    distributionDomain: string;
    keyPairId: string;
    privateKey: string;
  };
  cloudRun: {
    url: string;
    apiKey: string;
  };
  newsIngestion: {
    intervalMin: number;
    minScore: number;
    autoApproveAbove: number;
    autoApproveEnabled: boolean;
    maxItemsPerRun: number;
  };
}

export interface JobAssets {
  audioS3Key?: string;
  rawVideoS3Key?: string;
  enhancedVideoS3Key?: string;
  finalVideoS3Key?: string;
  thumbnailS3Key?: string;
}

export interface JobData {
  id: string;
  type: "news" | "exam";
  status: JobStatus;
  title: string;
  topic?: string;
  script?: string;
  scriptTagged?: string;
  scriptVersion: number;
  scriptEmotion?: string;
  scriptConfidence?: number;
  wordCount?: number;
  avatarId: string;
  heygenJobId?: string;
  synclabsJobId?: string;
  raskJobId?: string;
  assets: JobAssets;
  retryCount: number;
  errorMessage?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  [key: string]: unknown;
}

export interface NewsItemData {
  id: string;
  headline: string;
  description?: string;
  url: string;
  urlHash: string;
  source: string;
  category: string;
  score?: number;
  emotion?: string;
  status: NewsQueueStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  /** Extra metadata fields (e.g. approvedBy, rejectedBy, jobId) */
  [key: string]: unknown;
}

export interface JobCostEntry {
  service: string;
  amount: number;
  units: string;
  timestamp: Timestamp;
}

// ─── Settings Cache ───────────────────────────────────────────────────────────

interface SettingsCache {
  data: StudioSettings;
  fetchedAt: number;
}

let settingsCache: SettingsCache | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Fetch studio settings from Firestore with in-memory caching.
 * Falls back to a Firestore read on cache miss or expiry.
 */
export async function getSettings(): Promise<StudioSettings> {
  const now = Date.now();
  if (settingsCache && now - settingsCache.fetchedAt < CACHE_TTL_MS) {
    return settingsCache.data;
  }

  const snap = await db().doc("settings/studio").get();
  if (!snap.exists) {
    throw new Error("settings/studio document not found in Firestore");
  }

  const data = snap.data() as StudioSettings;
  settingsCache = { data, fetchedAt: now };
  logger.info("Settings loaded from Firestore", { cacheAge: 0 });
  return data;
}

/** Invalidate the settings cache — call after any settings update. */
export function invalidateSettingsCache(): void {
  settingsCache = null;
}

// ─── Jobs Collection ─────────────────────────────────────────────────────────

const JOBS = "jobs";

export async function getJob(jobId: string): Promise<JobData> {
  const snap = await db().collection(JOBS).doc(jobId).get();
  if (!snap.exists) {
    throw new Error(`Job not found: ${jobId}`);
  }
  return { id: snap.id, ...snap.data() } as JobData;
}

export async function createJob(
  data: Omit<JobData, "id" | "createdAt" | "updatedAt">
): Promise<string> {
  const ref = db().collection(JOBS).doc();
  const now = Timestamp.now();
  await ref.set({
    ...data,
    createdAt: now,
    updatedAt: now,
  });
  logger.info("Job created", { jobId: ref.id, type: data.type, status: data.status });
  return ref.id;
}

export async function updateJob(
  jobId: string,
  updates: Partial<Omit<JobData, "id" | "createdAt">>
): Promise<void> {
  await db()
    .collection(JOBS)
    .doc(jobId)
    .update({
      ...updates,
      updatedAt: FieldValue.serverTimestamp(),
    });
  logger.info("Job updated", { jobId, status: updates.status ?? "unchanged" });
}

export async function updateJobStatus(
  jobId: string,
  status: JobStatus,
  extra: Record<string, unknown> = {}
): Promise<void> {
  await updateJob(jobId, { status, ...extra } as Partial<JobData>);
}

export async function incrementJobRetry(
  jobId: string,
  errorMessage: string
): Promise<number> {
  const job = await getJob(jobId);
  const newCount = (job.retryCount ?? 0) + 1;
  await updateJob(jobId, { retryCount: newCount, errorMessage } as Partial<JobData>);
  return newCount;
}

export async function appendJobCost(
  jobId: string,
  entry: Omit<JobCostEntry, "timestamp">
): Promise<void> {
  const costEntry: JobCostEntry = {
    ...entry,
    timestamp: Timestamp.now(),
  };
  await db()
    .collection("analytics")
    .add({
      jobId,
      ...costEntry,
    });
}

// ─── News Queue Collection ────────────────────────────────────────────────────

const NEWS_QUEUE = "news_queue";

export async function createNewsItem(
  data: Omit<NewsItemData, "id" | "createdAt" | "updatedAt">
): Promise<string> {
  const ref = db().collection(NEWS_QUEUE).doc();
  const now = Timestamp.now();
  await ref.set({ ...data, createdAt: now, updatedAt: now });
  return ref.id;
}

export async function getNewsItem(newsId: string): Promise<NewsItemData> {
  const snap = await db().collection(NEWS_QUEUE).doc(newsId).get();
  if (!snap.exists) {
    throw new Error(`News item not found: ${newsId}`);
  }
  return { id: snap.id, ...snap.data() } as NewsItemData;
}

export async function updateNewsItem(
  newsId: string,
  updates: Partial<Omit<NewsItemData, "id" | "createdAt">>
): Promise<void> {
  await db()
    .collection(NEWS_QUEUE)
    .doc(newsId)
    .update({
      ...updates,
      updatedAt: FieldValue.serverTimestamp(),
    });
}

/**
 * Check if a news item with the given URL hash already exists.
 * Used for deduplication during ingestion.
 */
export async function newsItemExistsByHash(urlHash: string): Promise<boolean> {
  const snap = await db()
    .collection(NEWS_QUEUE)
    .where("urlHash", "==", urlHash)
    .limit(1)
    .get();
  return !snap.empty;
}

// ─── Avatars Collection ───────────────────────────────────────────────────────

const AVATARS = "avatars";

export async function getAvatar(avatarId: string): Promise<Avatar> {
  const snap = await db().collection(AVATARS).doc(avatarId).get();
  if (!snap.exists) {
    throw new Error(`Avatar not found: ${avatarId}`);
  }
  return { id: snap.id, ...snap.data() } as Avatar;
}

export async function getActiveAvatars(): Promise<Avatar[]> {
  const snap = await db()
    .collection(AVATARS)
    .where("isActive", "==", true)
    .get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Avatar));
}

export async function getDefaultAvatar(): Promise<Avatar> {
  const avatars = await getActiveAvatars();
  if (avatars.length === 0) {
    throw new Error("No active avatars found — add at least one in the Avatars page");
  }
  return avatars[0];
}

// ─── Templates Collection ─────────────────────────────────────────────────────

const TEMPLATES = "templates";

export async function getTemplate(templateId: string): Promise<Template> {
  const snap = await db().collection(TEMPLATES).doc(templateId).get();
  if (!snap.exists) {
    throw new Error(`Template not found: ${templateId}`);
  }
  return { id: snap.id, ...snap.data() } as Template;
}

export async function getActiveTemplate(
  type: "news" | "exam"
): Promise<Template> {
  const snap = await db()
    .collection(TEMPLATES)
    .where("type", "==", type)
    .where("isActive", "==", true)
    .limit(1)
    .get();

  if (snap.empty) {
    throw new Error(`No active template found for type: ${type}`);
  }
  return { id: snap.docs[0].id, ...snap.docs[0].data() } as Template;
}
