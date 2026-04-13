"use client";

/**
 * useJobs — real-time Firestore subscription for the jobs collection.
 *
 * Uses onSnapshot directly (not React Query) because the data must stay
 * live as the pipeline updates job documents every few seconds.
 */

import { useState, useEffect, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  subscribeToAllJobs,
  subscribeToJobs,
  approveScriptFn,
  rejectJobFn,
  approveQCFn,
  markAsPublishedFn,
  computeDashboardCounts,
  type DashboardCounts,
} from "@/lib/firestore";
import {
  ACTIVE_STATUSES,
  REVIEW_STATUSES,
  DONE_STATUSES,
  FAILED_STATUSES,
} from "@/types";
import type { Job } from "@/types";

// ─── All jobs (production queue) ──────────────────────────────────────────────

export function useAllJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToAllJobs((data, err) => {
      if (err) setError(err);
      else setJobs(data);
      setLoading(false);
    });
    return unsub;
  }, []);

  // Derived grouped counts
  const counts = useMemo(
    () => ({
      active: jobs.filter((j) => ACTIVE_STATUSES.includes(j.status)).length,
      review: jobs.filter((j) => REVIEW_STATUSES.includes(j.status)).length,
      done: jobs.filter((j) => DONE_STATUSES.includes(j.status)).length,
      failed: jobs.filter((j) => FAILED_STATUSES.includes(j.status)).length,
    }),
    [jobs]
  );

  return { jobs, loading, error, counts };
}

// ─── Dashboard metrics ────────────────────────────────────────────────────────

export function useDashboardJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToAllJobs((data, err) => {
      if (err) setError(err);
      else setJobs(data);
      setLoading(false);
    });
    return unsub;
  }, []);

  const counts: DashboardCounts = useMemo(
    () => computeDashboardCounts(jobs),
    [jobs]
  );

  // 5 most recent jobs for the dashboard table
  const recentJobs = useMemo(() => jobs.slice(0, 5), [jobs]);

  return { jobs, recentJobs, counts, loading, error };
}

// ─── Ready-to-download jobs ───────────────────────────────────────────────────

export function useReadyJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToJobs(
      { statuses: ["READY_TO_DOWNLOAD", "PUBLISHED"], maxItems: 100 },
      (data, err) => {
        if (err) setError(err);
        else setJobs(data);
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  return { jobs, loading, error };
}

// ─── Mutations ────────────────────────────────────────────────────────────────

/** Approve a script (optionally with edited content). */
export function useApproveScript() {
  return useMutation({
    mutationFn: ({
      jobId,
      editedScript,
    }: {
      jobId: string;
      editedScript?: string;
    }) => approveScriptFn({ jobId, editedScript }),
  });
}

/** Reject/cancel a job at any stage. */
export function useRejectJob() {
  return useMutation({
    mutationFn: ({
      jobId,
      reason,
      stage,
    }: {
      jobId: string;
      reason: string;
      stage: string;
    }) => rejectJobFn({ jobId, reason, stage }),
  });
}

/** Approve QC — advances job to READY_TO_DOWNLOAD. */
export function useApproveQC() {
  return useMutation({
    mutationFn: ({
      jobId,
      checklistResults,
      notes,
    }: {
      jobId: string;
      checklistResults?: Record<string, boolean | null>;
      notes?: string;
    }) => approveQCFn({ jobId, checklistResults, notes }),
  });
}

/** Mark a READY_TO_DOWNLOAD job as PUBLISHED. */
export function useMarkPublished() {
  return useMutation({
    mutationFn: ({ jobId }: { jobId: string }) =>
      markAsPublishedFn({ jobId }),
  });
}
