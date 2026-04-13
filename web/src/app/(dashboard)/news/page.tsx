"use client";

import { useState } from "react";
import Link from "next/link";
import { PlusCircle, Search, AlertCircle, Loader2 } from "lucide-react";
import { Card, EmptyState, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { cn, timeAgo } from "@/lib/utils";
import {
  useNewsQueue,
  useApproveNewsItem,
  useRejectNewsItem,
  useCreateJobFromNews,
} from "@/hooks/useNewsQueue";
import type { NewsQueueItem } from "@/types";

// ─── Status filter options ─────────────────────────────────────────────────────

const STATUS_FILTERS = [
  { value: "all",           label: "All"          },
  { value: "ANALYSIS_DONE", label: "Pending Review" },
  { value: "APPROVED",      label: "Approved"      },
  { value: "REJECTED",      label: "Rejected"      },
] as const;

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function NewsFeedPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { items, loading, error } = useNewsQueue({ status: "all", maxItems: 100 });

  const filtered = items.filter((item) => {
    const matchesSearch = (item.headline ?? "")
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchesStatus =
      statusFilter === "all" || item.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const pendingCount = items.filter((i) => i.status === "ANALYSIS_DONE").length;

  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <div className="flex items-center justify-between">
        <Section
          title="News Feed"
          description={
            loading
              ? "Loading…"
              : `${items.length} items · ${pendingCount} pending review`
          }
        />
        <div className="flex items-center gap-2">
          <Link href="/news/new">
            <Button
              variant="primary"
              size="sm"
              icon={<PlusCircle className="h-3.5 w-3.5" />}
            >
              Add Manually
            </Button>
          </Link>
        </div>
      </div>

      {/* Error */}
      {error && (
        <Card className="flex items-center gap-2 border-error/40 bg-error/5 px-4 py-3">
          <AlertCircle className="h-4 w-4 text-error flex-shrink-0" />
          <p className="text-sm text-error">
            Failed to load news queue: {error.message}
          </p>
        </Card>
      )}

      {/* Filters */}
      <div className="flex items-center gap-3">
        <div className="flex-1 max-w-xs">
          <Input
            placeholder="Search headlines…"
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
      </div>

      {/* Items */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-muted">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="text-sm">Loading news feed…</span>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No news items found"
          description={
            search || statusFilter !== "all"
              ? "Try adjusting your search or filters."
              : "News items will appear here after the scheduled fetch runs."
          }
        />
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((item) => (
            <NewsItemRow key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Row ──────────────────────────────────────────────────────────────────────

function NewsItemRow({ item }: { item: NewsQueueItem }) {
  const approve    = useApproveNewsItem();
  const reject     = useRejectNewsItem();
  const createJob  = useCreateJobFromNews();

  const score      = item.analysis?.relevanceScore ?? item.score ?? 0;
  const category   = item.analysis?.category ?? item.category ?? "";
  const isPending  = item.status === "ANALYSIS_DONE";

  const scoreColor =
    score >= 80 ? "text-success" : score >= 60 ? "text-warning" : "text-muted";

  async function handleProduce() {
    // "Produce" = create a job directly from the news item
    await createJob.mutateAsync({ newsId: item.id });
  }

  async function handleReject() {
    await reject.mutateAsync({ newsId: item.id });
  }

  const actioning =
    createJob.isPending || reject.isPending || approve.isPending;

  return (
    <Card className="flex items-start gap-4">
      {/* Score */}
      <div className="flex-shrink-0 flex flex-col items-center gap-0.5 pt-0.5 min-w-[36px]">
        {score > 0 ? (
          <>
            <span className={cn("text-lg font-bold tabular-nums", scoreColor)}>
              {score}
            </span>
            <span className="text-[10px] text-muted">score</span>
          </>
        ) : (
          <span className="text-xs text-muted">—</span>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <p className="font-medium text-foreground leading-snug">
          {item.headline}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>{item.source}</span>
          {category && (
            <>
              <span>·</span>
              <Badge variant="default">{category}</Badge>
            </>
          )}
          <span>·</span>
          <span>
            {item.fetchedAt ? timeAgo(item.fetchedAt) : "just now"}
          </span>
        </div>
        {item.analysis?.reasoning && (
          <p className="mt-1.5 text-xs text-muted italic line-clamp-2">
            {item.analysis.reasoning}
          </p>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-shrink-0 items-center gap-2">
        {item.status === "PRODUCED" ? (
          <Badge variant="success" dot>Job Created</Badge>
        ) : item.status === "APPROVED" ? (
          <div className="flex items-center gap-2">
            <Badge variant="success" dot>Approved</Badge>
            <Button
              variant="primary"
              size="sm"
              loading={createJob.isPending}
              disabled={actioning}
              onClick={handleProduce}
            >
              Produce →
            </Button>
          </div>
        ) : item.status === "REJECTED" ? (
          <Badge variant="error" dot>Rejected</Badge>
        ) : item.status === "PENDING_ANALYSIS" ? (
          <Badge variant="warning" dot>Analyzing…</Badge>
        ) : isPending ? (
          <>
            <Button
              variant="danger"
              size="sm"
              loading={reject.isPending}
              disabled={actioning}
              onClick={handleReject}
            >
              Reject
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={createJob.isPending}
              disabled={actioning}
              onClick={handleProduce}
            >
              Produce →
            </Button>
          </>
        ) : (
          <Badge variant="default">{item.status}</Badge>
        )}
      </div>
    </Card>
  );
}
