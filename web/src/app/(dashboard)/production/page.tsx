"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  PlusCircle,
  Search,
  Clapperboard,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { Card, EmptyState, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { cn, getStatusDisplay, timeAgo } from "@/lib/utils";
import { useAllJobs } from "@/hooks/useJobs";
import {
  ACTIVE_STATUSES,
  REVIEW_STATUSES,
  DONE_STATUSES,
  FAILED_STATUSES,
} from "@/types";
import type { Job } from "@/types";

// ─── Filters ──────────────────────────────────────────────────────────────────

const STATUS_FILTERS = [
  { value: "all",    label: "All"          },
  { value: "active", label: "Active"       },
  { value: "review", label: "Needs Review" },
  { value: "done",   label: "Done"         },
  { value: "failed", label: "Failed"       },
] as const;

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ProductionPage() {
  const [search, setSearch]           = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter]   = useState<"all" | "news" | "exam">("all");

  const { jobs, loading, error, counts } = useAllJobs();

  const filtered = useMemo(() => {
    return jobs.filter((job) => {
      const title = (job.title ?? job.headline ?? job.topic ?? "").toLowerCase();
      const matchesSearch = title.includes(search.toLowerCase());
      const matchesType   = typeFilter === "all" || job.type === typeFilter;

      let matchesStatus = true;
      if (statusFilter === "active") matchesStatus = ACTIVE_STATUSES.includes(job.status);
      else if (statusFilter === "review") matchesStatus = REVIEW_STATUSES.includes(job.status);
      else if (statusFilter === "done")   matchesStatus = DONE_STATUSES.includes(job.status);
      else if (statusFilter === "failed") matchesStatus = FAILED_STATUSES.includes(job.status);

      return matchesSearch && matchesType && matchesStatus;
    });
  }, [jobs, search, typeFilter, statusFilter]);

  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <div className="flex items-center justify-between">
        <Section
          title="Production Queue"
          description={
            loading
              ? "Loading…"
              : `${jobs.length} jobs · ${counts.active} rendering · ${counts.review} need review`
          }
        />
        <div className="flex items-center gap-2">
          <Link href="/news/new">
            <Button
              variant="secondary"
              size="sm"
              icon={<PlusCircle className="h-3.5 w-3.5" />}
            >
              Add News
            </Button>
          </Link>
          <Link href="/exam/new">
            <Button
              variant="primary"
              size="sm"
              icon={<PlusCircle className="h-3.5 w-3.5" />}
            >
              New Exam
            </Button>
          </Link>
        </div>
      </div>

      {/* Error */}
      {error && (
        <Card className="flex items-center gap-2 border-error/40 bg-error/5 px-4 py-3">
          <AlertCircle className="h-4 w-4 text-error flex-shrink-0" />
          <p className="text-sm text-error">
            Failed to load jobs: {error.message}
          </p>
        </Card>
      )}

      {/* Summary pills */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: "Rendering",     count: counts.active, color: "text-warning" },
          { label: "Needs Review",  count: counts.review, color: "text-info"    },
          { label: "Done",          count: counts.done,   color: "text-success" },
          { label: "Failed",        count: counts.failed, color: "text-error"   },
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

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex-1 max-w-xs">
          <Input
            placeholder="Search jobs…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-3.5 w-3.5" />}
          />
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-surface-border p-1">
          {STATUS_FILTERS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium transition-colors",
                statusFilter === opt.value
                  ? "bg-accent text-accent-foreground"
                  : "text-muted hover:text-foreground"
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-surface-border p-1">
          {(["all", "news", "exam"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors",
                typeFilter === t
                  ? "bg-accent text-accent-foreground"
                  : "text-muted hover:text-foreground"
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-muted">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="text-sm">Loading production queue…</span>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Clapperboard className="h-6 w-6" />}
          title={
            search || statusFilter !== "all" || typeFilter !== "all"
              ? "No jobs match your filters"
              : "No jobs yet"
          }
          description={
            search || statusFilter !== "all" || typeFilter !== "all"
              ? "Try adjusting your search or filter criteria."
              : "Create a news or exam video to get started."
          }
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border">
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">
                  Job
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">
                  Language
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted">
                  Updated
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {filtered.map((job) => (
                <JobRow key={job.id} job={job} />
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ─── Row ──────────────────────────────────────────────────────────────────────

function JobRow({ job }: { job: Job }) {
  const { label, variant } = getStatusDisplay(job.status);
  const title = job.title ?? job.headline ?? job.topic ?? "Untitled";
  const language =
    job.language === "en" ? "English" :
    job.language === "hi" ? "Hindi" :
    job.language === "both" ? "EN + HI" : job.language;

  const isActionable =
    job.status === "SCRIPT_REVIEW_REQUIRED" ||
    job.status === "QC_PENDING" ||
    job.status === "READY_TO_DOWNLOAD";

  return (
    <tr className="hover:bg-surface-elevated transition-colors">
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
            <p className="text-xs text-muted mt-0.5">
              {job.createdAt ? timeAgo(job.createdAt) : "—"}
            </p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <Badge variant={variant} dot>
            {label}
          </Badge>
          {isActionable && (
            <Link
              href={
                job.status === "SCRIPT_REVIEW_REQUIRED" ? "/scripts"
                : job.status === "QC_PENDING"           ? "/qc"
                : "/downloads"
              }
              className="text-xs text-accent hover:underline"
            >
              Review →
            </Link>
          )}
        </div>
        {job.errorMessage && (
          <p className="mt-1 text-xs text-error line-clamp-1">
            {job.errorMessage}
          </p>
        )}
      </td>
      <td className="px-4 py-3 text-xs text-muted">{language}</td>
      <td className="px-4 py-3 text-right text-xs text-muted whitespace-nowrap">
        {job.updatedAt ? timeAgo(job.updatedAt) : "—"}
      </td>
    </tr>
  );
}
