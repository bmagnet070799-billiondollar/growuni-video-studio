/**
 * GrowUni Video Studio — Script Generation
 *
 * Handles two entry points into the script generation stage:
 *   A) News item approved → create job → generate script
 *   B) Exam job created (via createJob callable) → generate script
 *
 * Both paths end at the same decision:
 *   - confidence ≥ 0.80 → SCRIPT_APPROVED (auto-advance)
 *   - confidence < 0.80 → SCRIPT_REVIEW_REQUIRED (human reviews)
 */

import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { generateScript } from "../../services/claude";
import {
  getJob,
  getNewsItem,
  getDefaultAvatar,
  createJob as firestoreCreateJob,
  updateJob,
  updateJobStatus,
  updateNewsItem,
} from "../../services/firestore";
import { JOB_STATUS, NEWS_STATUS, THRESHOLDS } from "../../config/constants";
import type { VideoLanguage, ExamCategory } from "../../config/constants";
import { trackApiCost } from "../analytics/trackCosts";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CreateJobInput {
  type: "news" | "exam";
  // News fields
  newsId?: string;
  headline?: string;
  description?: string;
  url?: string;
  newsCategory?: string;
  // Exam fields
  topic?: string;
  examCategory?: ExamCategory;
  subjectCategory?: string;
  contextFacts?: string;
  keyPoints?: string[];
  targetDurationSec?: number;
  customInstructions?: string;
  // Shared
  language?: VideoLanguage;
  avatarId?: string;
  colorGrade?: string;
  backgroundType?: string;
}

// ─── Internal: Create Job from News Item ─────────────────────────────────────

/**
 * Called by onNewsApproved trigger in fetchNews.ts.
 * Creates a production job from an approved news_queue item.
 */
export async function createProductionJobFromNews(
  newsId: string,
  newsData: Record<string, unknown>
): Promise<string> {
  // Resolve default avatar if none specified
  let avatarId = newsData.avatarId as string | undefined;
  if (!avatarId) {
    try {
      const defaultAvatar = await getDefaultAvatar();
      avatarId = defaultAvatar.id;
    } catch (err) {
      logger.error("[Script] No active avatar found", { newsId, err });
      throw err;
    }
  }

  const jobId = await firestoreCreateJob({
    type: "news",
    status: JOB_STATUS.SCRIPT_GENERATING,
    title: (newsData.headline as string | undefined) ?? "News Video",
    newsId,
    headline: newsData.headline as string | undefined,
    description: newsData.description as string | undefined,
    url: newsData.url as string | undefined,
    newsCategory: newsData.category as string | undefined,
    language: (newsData.language as VideoLanguage | undefined) ?? "en",
    avatarId,
    colorGrade: "broadcast",
    backgroundType: "news_studio_1",
    scriptVersion: 0,
    retryCount: 0,
    assets: {},
  });

  logger.info("[Script] Job created from news item", { jobId, newsId });

  // Mark news item as produced
  await updateNewsItem(newsId, { status: NEWS_STATUS.PRODUCED, jobId });

  // Generate script immediately
  await runScriptGeneration(jobId);

  return jobId;
}

// ─── Core Script Generation Logic ─────────────────────────────────────────────

/**
 * Fetch job data, call Claude, update Firestore with script result.
 * Used by both the Firestore trigger and direct callables.
 */
export async function runScriptGeneration(jobId: string): Promise<void> {
  logger.info("[Script] Generating script", { jobId });

  let job;
  try {
    job = await getJob(jobId);
  } catch (err) {
    logger.error("[Script] Job not found", { jobId, err });
    return;
  }

  // Guard: only generate if in the right status
  if (
    job.status !== JOB_STATUS.SCRIPT_GENERATING &&
    job.status !== JOB_STATUS.CREATED
  ) {
    logger.info("[Script] Job not in scriptable state, skipping", {
      jobId,
      status: job.status,
    });
    return;
  }

  await updateJobStatus(jobId, JOB_STATUS.SCRIPT_GENERATING);

  let scriptResult;
  try {
    scriptResult = await generateScript({
      type: job.type as "news" | "exam",
      jobId,
      language: (job.language as VideoLanguage | undefined) ?? "en",
      // News fields
      headline: job.headline as string | undefined,
      description: job.description as string | undefined,
      url: job.url as string | undefined,
      newsCategory: job.newsCategory as Parameters<typeof generateScript>[0]["newsCategory"],
      // Exam fields
      topic: job.topic as string | undefined,
      examCategory: job.examCategory as ExamCategory | undefined,
      subjectCategory: job.subjectCategory as string | undefined,
      contextFacts: job.contextFacts as string | undefined,
      keyPoints: job.keyPoints as string[] | undefined,
      targetDurationSec: job.targetDurationSec as number | undefined,
      customInstructions: job.customInstructions as string | undefined,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("[Script] Claude script generation failed", { jobId, error: message });
    await updateJobStatus(jobId, JOB_STATUS.FAILED, {
      errorMessage: `Script generation failed: ${message}`,
    } as Record<string, unknown>);
    return;
  }

  // Track cost
  await trackApiCost({
    jobId,
    service: "anthropic",
    amountUsd: scriptResult.usage.cost_usd,
    jobType: job.type as "news" | "exam",
  });

  // Decide if human review is needed
  const requiresReview =
    scriptResult.confidence < THRESHOLDS.SCRIPT_REVIEW_CONFIDENCE;

  const newStatus = requiresReview
    ? JOB_STATUS.SCRIPT_REVIEW_REQUIRED
    : JOB_STATUS.SCRIPT_APPROVED;

  const nextVersion = ((job.scriptVersion as number | undefined) ?? 0) + 1;

  await updateJob(jobId, {
    script: scriptResult.script_clean,
    scriptTagged: scriptResult.script_tagged,
    scriptVersion: nextVersion,
    scriptEmotion: scriptResult.emotion,
    scriptConfidence: scriptResult.confidence,
    wordCount: scriptResult.word_count,
    title: scriptResult.title,
    status: newStatus,
    // Preserve edit history
    scriptHistory: [],
  } as Parameters<typeof updateJob>[1]);

  logger.info("[Script] Script saved", {
    jobId,
    version: nextVersion,
    emotion: scriptResult.emotion,
    confidence: scriptResult.confidence,
    requiresReview,
    newStatus,
  });
}

// ─── Firestore Trigger: Job Created ──────────────────────────────────────────

/**
 * Fires when a new job document is created.
 * Triggers script generation if the job starts in CREATED or SCRIPT_GENERATING status.
 */
export const onJobCreated = onDocumentCreated(
  {
    document: "jobs/{jobId}",
    region: "us-central1",
    timeoutSeconds: 120,
    memory: "256MiB",
  },
  async (event) => {
    const data = event.data?.data();
    const jobId = event.params.jobId;

    if (!data) return;

    // Only start script generation for newly created jobs
    if (
      data.status !== JOB_STATUS.CREATED &&
      data.status !== JOB_STATUS.SCRIPT_GENERATING
    ) {
      return;
    }

    logger.info("[Script] onJobCreated trigger", { jobId, status: data.status as string });
    await runScriptGeneration(jobId);
  }
);

// ─── Callable: Create Exam Job ────────────────────────────────────────────────

/**
 * Dashboard → creates a new exam video job.
 */
export const createJob = onCall<CreateJobInput>(
  {
    region: "us-central1",
    timeoutSeconds: 120,
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const {
      type,
      topic,
      examCategory,
      subjectCategory,
      contextFacts,
      keyPoints,
      targetDurationSec,
      customInstructions,
      language,
      avatarId: inputAvatarId,
      colorGrade,
      backgroundType,
    } = request.data;

    if (type !== "exam") {
      throw new HttpsError("invalid-argument", "Use createJobFromNews for news type");
    }
    if (!topic?.trim()) throw new HttpsError("invalid-argument", "topic is required");
    if (!contextFacts?.trim()) throw new HttpsError("invalid-argument", "contextFacts is required");
    if (!examCategory) throw new HttpsError("invalid-argument", "examCategory is required");

    let resolvedAvatarId = inputAvatarId;
    if (!resolvedAvatarId) {
      try {
        const defaultAvatar = await getDefaultAvatar();
        resolvedAvatarId = defaultAvatar.id;
      } catch {
        throw new HttpsError("failed-precondition", "No active avatars configured");
      }
    }

    const jobId = await firestoreCreateJob({
      type: "exam",
      status: JOB_STATUS.SCRIPT_GENERATING,
      title: topic,
      topic,
      examCategory,
      subjectCategory: subjectCategory ?? "General",
      contextFacts,
      keyPoints: keyPoints ?? [],
      targetDurationSec: targetDurationSec ?? 240,
      customInstructions: customInstructions ?? "",
      language: language ?? "en",
      avatarId: resolvedAvatarId,
      colorGrade: colorGrade ?? "broadcast",
      backgroundType: backgroundType ?? "exam_classroom_1",
      scriptVersion: 0,
      retryCount: 0,
      assets: {},
      createdBy: request.auth.uid,
    });

    logger.info("Exam job created", { jobId, topic, examCategory, by: request.auth.uid });

    return { jobId };
  }
);

// ─── Callable: Create Job from News Item ──────────────────────────────────────

interface CreateJobFromNewsInput {
  newsId: string;
  avatarId?: string;
  language?: VideoLanguage;
}

/**
 * Dashboard → manually triggers a production job from an approved news_queue item.
 */
export const createJobFromNews = onCall<CreateJobFromNewsInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { newsId, avatarId: inputAvatarId, language } = request.data;
    if (!newsId) throw new HttpsError("invalid-argument", "newsId is required");

    let newsItem;
    try {
      newsItem = await getNewsItem(newsId);
    } catch {
      throw new HttpsError("not-found", `News item ${newsId} not found`);
    }

    let resolvedAvatarId = inputAvatarId;
    if (!resolvedAvatarId) {
      const defaultAvatar = await getDefaultAvatar();
      resolvedAvatarId = defaultAvatar.id;
    }

    const newsData: Record<string, unknown> = {
      headline: newsItem.headline,
      description: newsItem.description ?? "",
      url: newsItem.url,
      category: newsItem.category,
      avatarId: resolvedAvatarId,
      language: language ?? "en",
    };

    const jobId = await createProductionJobFromNews(newsId, newsData);

    logger.info("Job created from news (manual)", { jobId, newsId, by: request.auth.uid });
    return { jobId };
  }
);

// ─── Callable: Approve Script ─────────────────────────────────────────────────

interface ApproveScriptInput {
  jobId: string;
  editedScript?: string;
}

export const approveScript = onCall<ApproveScriptInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { jobId, editedScript } = request.data;
    if (!jobId) throw new HttpsError("invalid-argument", "jobId is required");

    const job = await getJob(jobId);
    if (job.status !== JOB_STATUS.SCRIPT_REVIEW_REQUIRED) {
      throw new HttpsError(
        "failed-precondition",
        `Job is ${job.status}, expected SCRIPT_REVIEW_REQUIRED`
      );
    }

    const updates: Record<string, unknown> = {
      status: JOB_STATUS.SCRIPT_APPROVED,
      scriptApprovedBy: request.auth.uid,
      scriptApprovedAt: new Date().toISOString(),
    };

    // If editor made changes, save the edited version
    if (editedScript?.trim()) {
      updates.script = editedScript.trim();
      updates.scriptTagged = editedScript.trim(); // human edit replaces tagged version
      updates.wordCount = editedScript.trim().split(/\s+/).filter(Boolean).length;
      updates.humanEdited = true;
    }

    await updateJob(jobId, updates as Parameters<typeof updateJob>[1]);

    logger.info("Script approved", { jobId, humanEdited: Boolean(editedScript?.trim()), by: request.auth.uid });
    return { ok: true };
  }
);

// ─── Callable: Reject Job ─────────────────────────────────────────────────────

interface RejectJobInput {
  jobId: string;
  reason: string;
  stage: string;
}

export const rejectJob = onCall<RejectJobInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { jobId, reason, stage } = request.data;
    if (!jobId) throw new HttpsError("invalid-argument", "jobId is required");
    if (!reason) throw new HttpsError("invalid-argument", "reason is required");

    await updateJob(jobId, {
      status: JOB_STATUS.CANCELLED,
      cancelledBy: request.auth.uid,
      cancelledAt: new Date().toISOString(),
      cancellationReason: reason,
      cancellationStage: stage ?? "unknown",
    } as Parameters<typeof updateJob>[1]);

    logger.info("Job cancelled", { jobId, reason, stage, by: request.auth.uid });
    return { ok: true };
  }
);

// ─── Callable: Mark Published ─────────────────────────────────────────────────

interface MarkPublishedInput {
  jobId: string;
}

export const markAsPublished = onCall<MarkPublishedInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { jobId } = request.data;
    if (!jobId) throw new HttpsError("invalid-argument", "jobId is required");

    const job = await getJob(jobId);
    if (job.status !== JOB_STATUS.READY_TO_DOWNLOAD) {
      throw new HttpsError(
        "failed-precondition",
        `Job is ${job.status}, expected READY_TO_DOWNLOAD`
      );
    }

    await updateJob(jobId, {
      status: JOB_STATUS.PUBLISHED,
      publishedBy: request.auth.uid,
      publishedAt: new Date().toISOString(),
    } as Parameters<typeof updateJob>[1]);

    logger.info("Job marked published", { jobId, by: request.auth.uid });
    return { ok: true };
  }
);
