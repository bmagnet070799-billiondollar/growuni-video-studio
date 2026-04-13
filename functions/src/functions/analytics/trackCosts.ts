/**
 * GrowUni Video Studio — Cost Tracking & Analytics
 *
 * Aggregates per-job cost entries into daily and monthly rollups.
 * Called after each API operation via appendJobCost() in firestore.ts.
 *
 * Daily document path: analytics_daily/{YYYY-MM-DD}
 * Monthly document path: analytics_monthly/{YYYY-MM}
 */

import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ServiceCosts {
  anthropic: number;
  elevenlabs: number;
  heygen: number;
  synclabs: number;
  rask: number;
  s3: number;
  total: number;
}

export interface DailyStats {
  date: string;
  videosProduced: number;
  videosFailed: number;
  newsCoverage: number;
  examCoverage: number;
  costs: ServiceCosts;
  updatedAt: Timestamp;
}

export interface CostTrackPayload {
  jobId: string;
  service: keyof Omit<ServiceCosts, "total">;
  amountUsd: number;
  jobType?: "news" | "exam";
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function todayKey(): string {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

function monthKey(): string {
  return new Date().toISOString().slice(0, 7); // YYYY-MM
}

function db() {
  return getFirestore();
}

// ─── Track API Cost ───────────────────────────────────────────────────────────

/**
 * Increment the daily and monthly cost aggregates for a given service.
 * Uses FieldValue.increment for atomic updates (safe under concurrent writes).
 *
 * @param payload  { jobId, service, amountUsd, jobType }
 */
export async function trackApiCost(payload: CostTrackPayload): Promise<void> {
  const { service, amountUsd, jobType } = payload;
  const dateKey = todayKey();
  const mthKey = monthKey();

  const dailyRef = db().collection("analytics_daily").doc(dateKey);
  const monthlyRef = db().collection("analytics_monthly").doc(mthKey);

  const increment = FieldValue.increment(amountUsd);
  const now = Timestamp.now();

  const dailyUpdate: Record<string, FieldValue | Timestamp | string> = {
    date: dateKey,
    [`costs.${service}`]: increment,
    "costs.total": increment,
    updatedAt: now,
  };
  if (jobType === "news") dailyUpdate["newsCoverage"] = FieldValue.increment(0);
  if (jobType === "exam") dailyUpdate["examCoverage"] = FieldValue.increment(0);

  const monthlyUpdate: Record<string, FieldValue | Timestamp | string> = {
    month: mthKey,
    [`costs.${service}`]: increment,
    "costs.total": increment,
    updatedAt: now,
  };

  await Promise.all([
    dailyRef.set(dailyUpdate, { merge: true }),
    monthlyRef.set(monthlyUpdate, { merge: true }),
  ]);

  logger.info("Cost tracked", { service, amountUsd, date: dateKey });
}

// ─── Track Job Completion ─────────────────────────────────────────────────────

/**
 * Increment daily video completion counters.
 * Called when a job reaches READY_TO_DOWNLOAD.
 */
export async function trackJobCompletion(
  jobId: string,
  jobType: "news" | "exam"
): Promise<void> {
  const dateKey = todayKey();
  const mthKey = monthKey();

  const typeField = jobType === "news" ? "newsCoverage" : "examCoverage";

  await Promise.all([
    db()
      .collection("analytics_daily")
      .doc(dateKey)
      .set(
        {
          date: dateKey,
          videosProduced: FieldValue.increment(1),
          [typeField]: FieldValue.increment(1),
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      ),
    db()
      .collection("analytics_monthly")
      .doc(mthKey)
      .set(
        {
          month: mthKey,
          videosProduced: FieldValue.increment(1),
          [typeField]: FieldValue.increment(1),
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      ),
  ]);

  logger.info("Job completion tracked", { jobId, jobType });
}

// ─── Track Job Failure ────────────────────────────────────────────────────────

/**
 * Increment daily failure counter.
 * Called when a job enters FAILED status.
 */
export async function trackJobFailure(jobId: string): Promise<void> {
  const dateKey = todayKey();

  await db()
    .collection("analytics_daily")
    .doc(dateKey)
    .set(
      {
        date: dateKey,
        videosFailed: FieldValue.increment(1),
        updatedAt: Timestamp.now(),
      },
      { merge: true }
    );

  logger.warn("Job failure tracked", { jobId });
}

// ─── Get Daily Stats ──────────────────────────────────────────────────────────

/**
 * Fetch today's aggregated stats document.
 */
export async function getDailyStats(date?: string): Promise<DailyStats | null> {
  const key = date ?? todayKey();
  const snap = await db().collection("analytics_daily").doc(key).get();
  if (!snap.exists) return null;
  return snap.data() as DailyStats;
}

// ─── Zero-pad cost document ───────────────────────────────────────────────────

/**
 * Ensure today's analytics document exists with zero values.
 * Called at the start of ingestNews to guarantee the document is present.
 */
export async function ensureDailyDocument(): Promise<void> {
  const dateKey = todayKey();
  const ref = db().collection("analytics_daily").doc(dateKey);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({
      date: dateKey,
      videosProduced: 0,
      videosFailed: 0,
      newsCoverage: 0,
      examCoverage: 0,
      costs: {
        anthropic: 0,
        elevenlabs: 0,
        heygen: 0,
        synclabs: 0,
        rask: 0,
        s3: 0,
        total: 0,
      },
      updatedAt: Timestamp.now(),
    });
  }
}
