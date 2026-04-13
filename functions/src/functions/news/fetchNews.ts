/**
 * GrowUni Video Studio — News Ingestion (Scheduled)
 *
 * Runs every 15 minutes via Cloud Scheduler.
 * Fetches from NewsAPI (India top headlines) and 4 RSS feeds.
 * Deduplicates by MD5(url), scores with Claude Haiku, saves to news_queue.
 * Auto-approves items scoring above the configured threshold.
 */

import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import * as crypto from "crypto";
import axios from "axios";
import RssParser from "rss-parser";
import { analyzeNews } from "../../services/claude";
import {
  createNewsItem,
  newsItemExistsByHash,
  updateNewsItem,
  getSettings,
} from "../../services/firestore";
import { NEWS_STATUS, THRESHOLDS, ENDPOINTS } from "../../config/constants";
import { ensureDailyDocument } from "../analytics/trackCosts";

// ─── Types ────────────────────────────────────────────────────────────────────

interface RawNewsItem {
  title: string;
  description: string;
  url: string;
  source: string;
  publishedAt?: string;
}

interface NewsApiArticle {
  title: string;
  description?: string;
  url: string;
  source: { name: string };
  publishedAt: string;
}

interface NewsApiResponse {
  status: string;
  articles: NewsApiArticle[];
}

// ─── RSS Feed Definitions ─────────────────────────────────────────────────────

const RSS_FEEDS = [
  {
    name: "GoogleNews_India",
    url: "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en",
  },
  {
    name: "GoogleNews_India_Politics",
    url: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRFZxYUdjU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en",
  },
  {
    name: "GoogleNews_India_Business",
    url: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx6TVdZU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en",
  },
  {
    name: "GoogleNews_India_Science",
    url: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNR1ptZHpNU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en",
  },
] as const;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function urlHash(url: string): string {
  return crypto.createHash("md5").update(url.trim().toLowerCase()).digest("hex");
}

function cleanText(text: string | undefined | null): string {
  if (!text) return "";
  return text
    .replace(/<[^>]*>/g, "") // strip HTML tags
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// ─── NewsAPI Fetcher ──────────────────────────────────────────────────────────

async function fetchFromNewsApi(apiKey: string): Promise<RawNewsItem[]> {
  const response = await axios.get<NewsApiResponse>(
    ENDPOINTS.NEWSAPI.TOP_HEADLINES,
    {
      params: {
        country: "in",
        pageSize: 20,
        apiKey,
      },
      timeout: 15_000,
    }
  );

  if (response.data.status !== "ok") {
    throw new Error(`NewsAPI returned status: ${response.data.status}`);
  }

  return response.data.articles
    .filter((a) => a.title && a.url && !a.title.includes("[Removed]"))
    .map((a) => ({
      title: cleanText(a.title),
      description: cleanText(a.description),
      url: a.url,
      source: `NewsAPI/${a.source.name}`,
      publishedAt: a.publishedAt,
    }));
}

// ─── RSS Fetcher ──────────────────────────────────────────────────────────────

async function fetchFromRss(
  feedUrl: string,
  sourceName: string
): Promise<RawNewsItem[]> {
  const parser = new RssParser({
    timeout: 10_000,
    headers: {
      "User-Agent": "GrowUni-VideoStudio/1.0 (news aggregator)",
      Accept: "application/rss+xml, application/xml, text/xml",
    },
  });

  const feed = await parser.parseURL(feedUrl);

  return (feed.items ?? [])
    .filter((item) => item.title && item.link)
    .slice(0, 15)
    .map((item) => ({
      title: cleanText(item.title),
      description: cleanText(item.contentSnippet ?? item.content),
      url: item.link ?? "",
      source: sourceName,
      publishedAt: item.isoDate,
    }));
}

// ─── Scheduled Function ───────────────────────────────────────────────────────

export const ingestNews = onSchedule(
  {
    schedule: "every 15 minutes",
    timeZone: "Asia/Kolkata",
    timeoutSeconds: 540,
    memory: "512MiB",
    region: "us-central1",
    retryCount: 1,
  },
  async (_event) => {
    logger.info("[IngestNews] Starting news ingestion run");

    await ensureDailyDocument();

    let settings;
    try {
      settings = await getSettings();
    } catch (err) {
      logger.error("[IngestNews] Failed to load settings", { err });
      return;
    }

    const newsApiKey = settings.apiKeys.newsapi;
    const autoApproveThreshold = settings.newsIngestion?.autoApproveAbove ?? THRESHOLDS.NEWS_AUTO_APPROVE_SCORE;
    const autoApproveEnabled = settings.newsIngestion?.autoApproveEnabled ?? false;
    const minScore = settings.newsIngestion?.minScore ?? THRESHOLDS.NEWS_MIN_SCORE;
    const maxItems = settings.newsIngestion?.maxItemsPerRun ?? 15;

    // ── Fetch from all sources in parallel ──
    const fetchResults = await Promise.allSettled([
      fetchFromNewsApi(newsApiKey),
      ...RSS_FEEDS.map((feed) => fetchFromRss(feed.url, feed.name)),
    ]);

    const allItems: RawNewsItem[] = [];
    fetchResults.forEach((result, idx) => {
      const sourceName = idx === 0 ? "NewsAPI" : RSS_FEEDS[idx - 1].name;
      if (result.status === "fulfilled") {
        allItems.push(...result.value);
        logger.info(`[IngestNews] Fetched from ${sourceName}`, {
          count: result.value.length,
        });
      } else {
        logger.warn(`[IngestNews] Failed to fetch from ${sourceName}`, {
          error: result.reason instanceof Error ? result.reason.message : String(result.reason),
        });
      }
    });

    logger.info("[IngestNews] Total items fetched", { count: allItems.length });

    // ── Deduplicate by URL hash ──
    const seen = new Set<string>();
    const deduped = allItems.filter((item) => {
      if (!item.url || !item.title) return false;
      const hash = urlHash(item.url);
      if (seen.has(hash)) return false;
      seen.add(hash);
      return true;
    });

    logger.info("[IngestNews] After deduplication", { count: deduped.length });

    // ── Check existing items (Firestore dedup) ──
    const newItems: RawNewsItem[] = [];
    for (const item of deduped) {
      const hash = urlHash(item.url);
      const exists = await newsItemExistsByHash(hash);
      if (!exists) {
        newItems.push(item);
      }
    }

    logger.info("[IngestNews] New items to process", { count: newItems.length });

    if (newItems.length === 0) {
      logger.info("[IngestNews] No new items — run complete");
      return;
    }

    // ── Limit items per run to avoid Claude costs spiralling ──
    const itemsToProcess = newItems.slice(0, maxItems);

    // ── Analyse each item with Claude Haiku ──
    let savedCount = 0;
    let autoApprovedCount = 0;
    let rejectedCount = 0;

    for (const item of itemsToProcess) {
      const hash = urlHash(item.url);
      let analysisResult;

      try {
        analysisResult = await analyzeNews(item.title, item.description, item.source);
      } catch (err) {
        logger.warn("[IngestNews] Analysis failed, saving as PENDING_ANALYSIS", {
          title: item.title.slice(0, 80),
          err: err instanceof Error ? err.message : String(err),
        });

        // Save without score — will be re-analysed or manually reviewed
        await createNewsItem({
          headline: item.title,
          description: item.description,
          url: item.url,
          urlHash: hash,
          source: item.source,
          category: "Breaking",
          status: NEWS_STATUS.PENDING_ANALYSIS,
        });
        savedCount++;
        continue;
      }

      // Below minimum score → reject silently (don't save to DB to keep queue clean)
      if (analysisResult.score < minScore) {
        rejectedCount++;
        continue;
      }

      const status =
        autoApproveEnabled && analysisResult.score >= autoApproveThreshold
          ? NEWS_STATUS.APPROVED
          : NEWS_STATUS.ANALYSIS_DONE;

      const newsId = await createNewsItem({
        headline: item.title,
        description: item.description,
        url: item.url,
        urlHash: hash,
        source: item.source,
        category: analysisResult.category,
        score: analysisResult.score,
        emotion: analysisResult.emotion,
        status,
      });

      savedCount++;

      if (status === NEWS_STATUS.APPROVED) {
        autoApprovedCount++;
        logger.info("[IngestNews] Auto-approved high-score item", {
          newsId,
          score: analysisResult.score,
          category: analysisResult.category,
          title: item.title.slice(0, 80),
        });
      }
    }

    logger.info("[IngestNews] Run complete", {
      saved: savedCount,
      autoApproved: autoApprovedCount,
      rejected: rejectedCount,
      total: itemsToProcess.length,
    });
  }
);

// ─── News Queue Approval Trigger ───────────────────────────────────────────────

import { onDocumentUpdated } from "firebase-functions/v2/firestore";

/**
 * Fires when a news_queue item is updated.
 * If status changes to APPROVED, creates a production job.
 */
export const onNewsApproved = onDocumentUpdated(
  {
    document: "news_queue/{newsId}",
    region: "us-central1",
    timeoutSeconds: 120,
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();

    if (!before || !after) return;

    // Only act on APPROVED transition
    if (
      before.status === after.status ||
      after.status !== NEWS_STATUS.APPROVED
    ) {
      return;
    }

    const newsId = event.params.newsId;
    logger.info("[NewsApproved] Creating production job", { newsId });

    // Import here to avoid circular dependency at module level
    const { createProductionJobFromNews } = await import("../scripts/generateScript");
    await createProductionJobFromNews(newsId, after as Record<string, unknown>);
  }
);

// ─── Manual approve news item ─────────────────────────────────────────────────

import { onCall, HttpsError } from "firebase-functions/v2/https";

interface ApproveNewsInput {
  newsId: string;
  avatarId?: string;
  language?: string;
}

/**
 * Callable: manually approve a news_queue item from the dashboard.
 */
export const approveNewsItem = onCall<ApproveNewsInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { newsId } = request.data;
    if (!newsId) throw new HttpsError("invalid-argument", "newsId is required");

    await updateNewsItem(newsId, {
      status: NEWS_STATUS.APPROVED,
      approvedBy: request.auth.uid,
    });

    logger.info("News item approved", { newsId, by: request.auth.uid });
    return { ok: true };
  }
);

interface RejectNewsInput {
  newsId: string;
  reason?: string;
}

export const rejectNewsItem = onCall<RejectNewsInput>(
  { region: "us-central1" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be signed in");
    }

    const { newsId, reason } = request.data;
    if (!newsId) throw new HttpsError("invalid-argument", "newsId is required");

    await updateNewsItem(newsId, {
      status: NEWS_STATUS.ANALYSIS_DONE, // REJECTED not in NEWS_STATUS — use analysis_done with a flag
      rejectedBy: request.auth.uid,
      rejectionReason: reason ?? "",
    });

    return { ok: true };
  }
);
