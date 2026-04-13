"use client";

/**
 * useNewsQueue — real-time subscription + mutations for the news_queue collection.
 */

import { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  subscribeToNewsQueue,
  approveNewsItemFn,
  rejectNewsItemFn,
  createJobFromNewsFn,
} from "@/lib/firestore";
import type { NewsQueueItem, NewsQueueStatus } from "@/types";

// ─── Hook ─────────────────────────────────────────────────────────────────────

export interface UseNewsQueueOptions {
  /** "all" returns all statuses. Defaults to "all". */
  status?: NewsQueueStatus | "all";
  maxItems?: number;
}

export function useNewsQueue(options: UseNewsQueueOptions = {}) {
  const [items, setItems] = useState<NewsQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToNewsQueue(
      {
        status: options.status ?? "all",
        maxItems: options.maxItems ?? 100,
      },
      (data, err) => {
        if (err) setError(err);
        else setItems(data);
        setLoading(false);
      }
    );
    return unsub;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.status, options.maxItems]);

  return { items, loading, error };
}

// ─── Mutations ────────────────────────────────────────────────────────────────

/** Approve a news item (status → APPROVED). Does not create a job. */
export function useApproveNewsItem() {
  return useMutation({
    mutationFn: ({ newsId }: { newsId: string }) =>
      approveNewsItemFn({ newsId }),
  });
}

/** Reject a news item (status → REJECTED). */
export function useRejectNewsItem() {
  return useMutation({
    mutationFn: ({ newsId, reason }: { newsId: string; reason?: string }) =>
      rejectNewsItemFn({ newsId, reason }),
  });
}

/**
 * Create a production job from an approved news item.
 * This calls the Cloud Function which sets the news item to PRODUCED
 * and creates a new job in SCRIPT_GENERATING status.
 */
export function useCreateJobFromNews() {
  return useMutation({
    mutationFn: ({
      newsId,
      avatarId,
      language,
    }: {
      newsId: string;
      avatarId?: string;
      language?: string;
    }) => createJobFromNewsFn({ newsId, avatarId, language }),
  });
}
