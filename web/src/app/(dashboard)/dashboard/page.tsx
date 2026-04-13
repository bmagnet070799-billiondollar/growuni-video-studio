"use client";

import Link from "next/link";
import {
  Video,
  Newspaper,
  GraduationCap,
  Eye,
  Download,
  FileText,
  Clapperboard,
  TrendingUp,
  AlertCircle,
  Clock,
  Loader2,
} from "lucide-react";
import { StatCard, Card, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn, getStatusDisplay, timeAgo } from "@/lib/utils";
import { useDashboardJobs } from "@/hooks/useJobs";

// ─── Greeting ─────────────────────────────────────────────────────────────────

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { recentJobs, counts, loading, error } = useDashboardJobs();

  const stats = [
    {
      title: "Videos Today",
      value: loading ? "—" : String(counts.videosToday),
      sub: "jobs updated today",
      icon: <Video className="h-4 w-4" />,
      accent: true,
    },
    {
      title: "Pending Review",
      value: loading ? "—" : String(counts.pendingReview),
      sub: "scripts + QC combined",
      icon: <Eye className="h-4 w-4" />,
    },
    {
      title: "Ready to Download",
      value: loading ? "—" : String(counts.readyToDownload),
      sub: "awaiting upload to GrowUni",
      icon: <Download className="h-4 w-4" />,
    },
    {
      title: "Published This Month",
      value: loading ? "—" : String(counts.publishedThisMonth),
      sub: "videos published",
      icon: <TrendingUp className="h-4 w-4" />,
    },
  ];

  const pipeline = [
    {
      stage: "Script Review",
      count: counts.scriptReview,
      href: "/scripts",
      icon: FileText,
      color: "text-info",
    },
    {
      stage: "Rendering",
      count: counts.rendering,
      href: "/production",
      icon: Clapperboard,
      color: "text-warning",
    },
    {
      stage: "QC Review",
      count: counts.qcPending,
      href: "/qc",
      icon: Eye,
      color: "text-info",
    },
    {
      stage: "Failed",
      count: counts.failed,
      href: "/production",
      icon: AlertCircle,
      color: "text-error",
    },
  ];

  return (
    <div className="flex flex-col gap-6 max-w-6xl">
      {/* Welcome bar */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">
            {greeting()} 👋
          </h1>
          <p className="text-sm text-muted">
            {new Date().toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/news/new">
            <Button
              variant="secondary"
              size="sm"
              icon={<Newspaper className="h-3.5 w-3.5" />}
            >
              Add News
            </Button>
          </Link>
          <Link href="/exam/new">
            <Button
              variant="primary"
              size="sm"
              icon={<GraduationCap className="h-3.5 w-3.5" />}
            >
              New Exam Video
            </Button>
          </Link>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <Card className="flex items-center gap-2 border-error/40 bg-error/5 px-4 py-3">
          <AlertCircle className="h-4 w-4 text-error flex-shrink-0" />
          <p className="text-sm text-error">
            Failed to load data: {error.message}. Check your Firestore
            permissions.
          </p>
        </Card>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <StatCard key={stat.title} {...stat} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent jobs */}
        <div className="lg:col-span-2 flex flex-col gap-3">
          <Section
            title="Recent Jobs"
            description="Latest pipeline activity"
            action={
              <Link href="/production">
                <Button variant="ghost" size="sm">
                  View all →
                </Button>
              </Link>
            }
          />

          <Card className="p-0 overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="text-sm">Loading jobs…</span>
              </div>
            ) : recentJobs.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted">
                No jobs yet.{" "}
                <Link href="/exam/new" className="text-accent hover:underline">
                  Create your first video →
                </Link>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-border">
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted">
                      Job
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted">
                      Status
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-muted">
                      Updated
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {recentJobs.map((job) => {
                    const { label, variant } = getStatusDisplay(job.status);
                    const title =
                      job.title ?? job.headline ?? job.topic ?? "Untitled";
                    return (
                      <tr
                        key={job.id}
                        className="group transition-colors hover:bg-surface-elevated"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                "flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                                job.type === "news"
                                  ? "bg-info/10 text-info"
                                  : "bg-accent/10 text-accent"
                              )}
                            >
                              {job.type}
                            </span>
                            <Link
                              href="/production"
                              className="line-clamp-1 font-medium text-foreground hover:text-accent transition-colors"
                            >
                              {title}
                            </Link>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={variant} dot>
                            {label}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-muted whitespace-nowrap">
                          {job.updatedAt ? timeAgo(job.updatedAt) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Card>
        </div>

        {/* Pipeline snapshot */}
        <div className="flex flex-col gap-3">
          <Section title="Pipeline" description="Items needing attention" />
          <div className="flex flex-col gap-2">
            {pipeline.map(({ stage, count, href, icon: Icon, color }) => (
              <Link key={stage} href={href}>
                <Card
                  hoverable
                  className="flex items-center justify-between py-3 px-4"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className={cn("h-4 w-4", color)} />
                    <span className="text-sm text-foreground">{stage}</span>
                  </div>
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted" />
                  ) : (
                    <span
                      className={cn(
                        "text-lg font-bold",
                        count === 0 ? "text-muted" : "text-foreground"
                      )}
                    >
                      {count}
                    </span>
                  )}
                </Card>
              </Link>
            ))}
          </div>

          {/* Quick actions */}
          <Section title="Quick Actions" className="mt-2" />
          <div className="flex flex-col gap-2">
            <Link href="/scripts">
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-start gap-2"
              >
                <FileText className="h-4 w-4 text-muted" />
                Review Scripts
                {!loading && counts.scriptReview > 0 && (
                  <span className="ml-auto text-info font-bold">
                    {counts.scriptReview}
                  </span>
                )}
              </Button>
            </Link>
            <Link href="/qc">
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-start gap-2"
              >
                <Eye className="h-4 w-4 text-muted" />
                QC Review
                {!loading && counts.qcPending > 0 && (
                  <span className="ml-auto text-info font-bold">
                    {counts.qcPending}
                  </span>
                )}
              </Button>
            </Link>
            <Link href="/downloads">
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-start gap-2"
              >
                <Download className="h-4 w-4 text-muted" />
                Download Videos
                {!loading && counts.readyToDownload > 0 && (
                  <span className="ml-auto text-success font-bold">
                    {counts.readyToDownload}
                  </span>
                )}
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Status bar */}
      <Card className="flex items-center justify-between py-3 px-4">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 animate-pulse rounded-full bg-success" />
          <span className="text-sm text-foreground">Live pipeline</span>
          <span className="text-sm text-muted">·</span>
          <span className="text-sm text-muted">
            Real-time updates via Firestore
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted">
          <Clock className="h-3.5 w-3.5" />
          News fetch: every 15 min
        </div>
      </Card>
    </div>
  );
}
