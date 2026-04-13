"use client";

import { useState, useMemo } from "react";
import {
  Download,
  CheckCircle2,
  Search,
  ExternalLink,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { Card, EmptyState, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { cn, timeAgo } from "@/lib/utils";
import { useReadyJobs, useMarkPublished } from "@/hooks/useJobs";
import type { Job } from "@/types";

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function DownloadsPage() {
  const [search, setSearch] = useState("");

  const { jobs, loading, error } = useReadyJobs();
  const markPublished = useMarkPublished();

  const filtered = useMemo(
    () =>
      jobs.filter((j) => {
        const title = (j.title ?? j.headline ?? j.topic ?? "")
          .toLowerCase();
        return title.includes(search.toLowerCase());
      }),
    [jobs, search]
  );

  const readyCount     = jobs.filter((j) => j.status === "READY_TO_DOWNLOAD").length;
  const publishedCount = jobs.filter((j) => j.status === "PUBLISHED").length;
  const notDownloaded  = jobs.filter(
    (j) => j.status === "READY_TO_DOWNLOAD" && !j.downloadedAt
  ).length;

  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <Section
        title="Download Center"
        description={
          loading
            ? "Loading…"
            : `${readyCount} ready · ${notDownloaded} not yet downloaded · ${publishedCount} published`
        }
      />

      {/* Error */}
      {error && (
        <Card className="flex items-center gap-2 border-error/40 bg-error/5 px-4 py-3">
          <AlertCircle className="h-4 w-4 text-error flex-shrink-0" />
          <p className="text-sm text-error">
            Failed to load downloads: {error.message}
          </p>
        </Card>
      )}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Ready",        count: readyCount,     color: "text-success" },
          { label: "Not Downloaded", count: notDownloaded, color: "text-warning" },
          { label: "Published",    count: publishedCount, color: "text-foreground" },
        ].map(({ label, count, color }) => (
          <Card key={label} className="flex flex-col items-center py-3">
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted" />
            ) : (
              <span className={cn("text-2xl font-bold", color)}>{count}</span>
            )}
            <span className="text-xs text-muted mt-0.5">{label}</span>
          </Card>
        ))}
      </div>

      {/* Search */}
      <div className="max-w-xs">
        <Input
          placeholder="Search videos…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-3.5 w-3.5" />}
        />
      </div>

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-muted">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="text-sm">Loading ready videos…</span>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Download className="h-6 w-6" />}
          title={search ? "No videos match your search" : "No videos ready yet"}
          description={
            search
              ? "Try adjusting your search."
              : "Videos appear here when they complete QC and are approved."
          }
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border">
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">
                  Video
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">
                  Language
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">
                  Ready
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {filtered.map((job) => (
                <DownloadRow
                  key={job.id}
                  job={job}
                  onMarkPublished={() =>
                    markPublished.mutate({ jobId: job.id })
                  }
                  markingPublished={
                    markPublished.isPending &&
                    markPublished.variables?.jobId === job.id
                  }
                />
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ─── Row ──────────────────────────────────────────────────────────────────────

function DownloadRow({
  job,
  onMarkPublished,
  markingPublished,
}: {
  job: Job;
  onMarkPublished: () => void;
  markingPublished: boolean;
}) {
  const isPublished = job.status === "PUBLISHED";
  const hasDownloadUrl = Boolean(job.downloadUrl);
  const wasDownloaded = Boolean(job.downloadedAt);
  const title = job.title ?? job.headline ?? job.topic ?? "Untitled";
  const language =
    job.language === "en" ? "English" :
    job.language === "hi" ? "Hindi"   :
    job.language === "both" ? "EN + HI" : job.language;

  function handleDownload() {
    if (!job.downloadUrl) return;
    window.open(job.downloadUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <tr
      className={cn(
        "transition-colors hover:bg-surface-elevated",
        isPublished && "opacity-60"
      )}
    >
      <td className="px-4 py-3">
        <div className="flex items-start gap-2.5">
          <span
            className={cn(
              "mt-0.5 flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
              job.type === "news"
                ? "bg-info/10 text-info"
                : "bg-accent/10 text-accent"
            )}
          >
            {job.type}
          </span>
          <div>
            <p className="font-medium text-foreground leading-snug line-clamp-1">
              {title}
            </p>
            {job.examCategory && (
              <div className="flex items-center gap-1.5 mt-1">
                <Badge variant="default">{job.examCategory}</Badge>
                {job.subjectCategory && (
                  <Badge variant="info">{String(job.subjectCategory)}</Badge>
                )}
              </div>
            )}
            {!hasDownloadUrl && !isPublished && (
              <p className="mt-0.5 text-xs text-warning">
                Download URL expired — re-run QC approval to refresh.
              </p>
            )}
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-xs text-muted">{language}</td>
      <td className="px-4 py-3 text-xs text-muted">
        {job.updatedAt ? timeAgo(job.updatedAt) : "—"}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-2">
          {isPublished ? (
            <div className="flex items-center gap-1.5 text-xs text-success">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Published
            </div>
          ) : (
            <>
              {wasDownloaded && (
                <Button
                  variant="ghost"
                  size="sm"
                  loading={markingPublished}
                  onClick={onMarkPublished}
                  icon={<ExternalLink className="h-3.5 w-3.5" />}
                >
                  Mark Published
                </Button>
              )}
              <Button
                variant={wasDownloaded ? "outline" : "primary"}
                size="sm"
                disabled={!hasDownloadUrl}
                onClick={handleDownload}
                icon={<Download className="h-3.5 w-3.5" />}
              >
                {wasDownloaded ? "Re-download" : "Download"}
              </Button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}
