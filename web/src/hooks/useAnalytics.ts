"use client";

/**
 * useAnalytics — React Query hook for daily analytics aggregates.
 */

import { useQuery } from "@tanstack/react-query";
import { getAnalytics } from "@/lib/firestore";
import type { DailyAnalytics } from "@/types";
import { format, subDays } from "date-fns";

// ─── Hook ─────────────────────────────────────────────────────────────────────

export interface UseAnalyticsOptions {
  /** Number of past days to fetch. Default: 7. */
  days?: number;
}

export function useAnalytics(options: UseAnalyticsOptions = {}) {
  const days = options.days ?? 7;

  const endDate   = format(new Date(), "yyyy-MM-dd");
  const startDate = format(subDays(new Date(), days - 1), "yyyy-MM-dd");

  return useQuery<DailyAnalytics[], Error>({
    queryKey: ["analytics", startDate, endDate],
    queryFn: () => getAnalytics(startDate, endDate),
    staleTime: 10 * 60 * 1000, // 10 minutes — analytics don't change in real time
  });
}

// ─── Derived totals ───────────────────────────────────────────────────────────

export function sumAnalytics(days: DailyAnalytics[]) {
  return days.reduce(
    (acc, d) => ({
      videosProduced:    acc.videosProduced    + (d.videosProduced    ?? 0),
      videosFailed:      acc.videosFailed      + (d.videosFailed      ?? 0),
      newsVideos:        acc.newsVideos        + (d.newsVideos        ?? 0),
      examVideos:        acc.examVideos        + (d.examVideos        ?? 0),
      totalCostUsd:      acc.totalCostUsd      + (d.totalCostUsd      ?? 0),
      anthropicCostUsd:  acc.anthropicCostUsd  + (d.anthropicCostUsd  ?? 0),
      elevenlabsCostUsd: acc.elevenlabsCostUsd + (d.elevenlabsCostUsd ?? 0),
      heygenCostUsd:     acc.heygenCostUsd     + (d.heygenCostUsd     ?? 0),
      synclabsCostUsd:   acc.synclabsCostUsd   + (d.synclabsCostUsd   ?? 0),
      cloudRunCostUsd:   acc.cloudRunCostUsd   + (d.cloudRunCostUsd   ?? 0),
    }),
    {
      videosProduced:    0,
      videosFailed:      0,
      newsVideos:        0,
      examVideos:        0,
      totalCostUsd:      0,
      anthropicCostUsd:  0,
      elevenlabsCostUsd: 0,
      heygenCostUsd:     0,
      synclabsCostUsd:   0,
      cloudRunCostUsd:   0,
    }
  );
}

// ─── Settings hook ────────────────────────────────────────────────────────────

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getSettings, updateSettings } from "@/lib/firestore";
import type { StudioSettings } from "@/types";

const SETTINGS_KEY = ["settings"] as const;

export function useSettings() {
  return useQuery<StudioSettings | null, Error>({
    queryKey: SETTINGS_KEY,
    queryFn: getSettings,
    staleTime: 2 * 60 * 1000, // 2 minutes
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (partial: Partial<StudioSettings>) => updateSettings(partial),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SETTINGS_KEY });
    },
  });
}
