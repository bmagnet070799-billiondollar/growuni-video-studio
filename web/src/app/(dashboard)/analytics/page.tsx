"use client";

import { DollarSign, Clock, Video, Zap } from "lucide-react";
import { Card, Section, StatCard } from "@/components/ui/Card";
import { cn } from "@/lib/utils";

// ─── Mock analytics data ──────────────────────────────────────────────────────

const STATS = [
  {
    title: "Videos This Month",
    value: "284",
    sub: "vs 251 last month",
    icon: <Video className="h-4 w-4" />,
    trend: { value: 13, label: "vs last month" },
    accent: true,
  },
  {
    title: "Total Cost This Month",
    value: "₹2,48,650",
    sub: "$2,979 USD",
    icon: <DollarSign className="h-4 w-4" />,
    trend: { value: 11, label: "vs last month" },
  },
  {
    title: "Avg Cost / Video",
    value: "₹875",
    sub: "$10.49 USD",
    icon: <Zap className="h-4 w-4" />,
    trend: { value: -2, label: "vs last month" },
  },
  {
    title: "Avg Pipeline Time",
    value: "38 min",
    sub: "script to download",
    icon: <Clock className="h-4 w-4" />,
    trend: { value: -8, label: "vs last month" },
  },
];

interface ApiCostRow {
  service: string;
  monthlyCost: string;
  perVideo: string;
  usage: string;
  color: string;
}

const API_COSTS: ApiCostRow[] = [
  {
    service: "HeyGen",
    monthlyCost: "$1,200",
    perVideo: "$4.22",
    usage: "284 videos rendered",
    color: "bg-accent",
  },
  {
    service: "Sync Labs",
    monthlyCost: "$100",
    perVideo: "$0.35",
    usage: "284 lip-syncs",
    color: "bg-info",
  },
  {
    service: "ElevenLabs",
    monthlyCost: "$330",
    perVideo: "$1.16",
    usage: "2.1M characters generated",
    color: "bg-success",
  },
  {
    service: "Anthropic (Claude)",
    monthlyCost: "$890",
    perVideo: "$3.13",
    usage: "284 scripts · 2.8M tokens",
    color: "bg-warning",
  },
  {
    service: "Cloud Run (FFmpeg)",
    monthlyCost: "$145",
    perVideo: "$0.51",
    usage: "284 post-processing jobs",
    color: "bg-muted",
  },
  {
    service: "AWS S3 + CloudFront",
    monthlyCost: "$82",
    perVideo: "$0.29",
    usage: "1.2 TB stored · 3.8 TB egress",
    color: "bg-surface-border",
  },
  {
    service: "Rask.ai (Dubbing)",
    monthlyCost: "$140",
    perVideo: "$0.49",
    usage: "72 Hindi dubs this month",
    color: "bg-error",
  },
  {
    service: "NewsAPI",
    monthlyCost: "$449",
    perVideo: "—",
    usage: "Flat subscription",
    color: "bg-surface-border",
  },
];

interface DailyRow {
  date: string;
  news: number;
  exam: number;
  total: number;
  cost: string;
}

const DAILY_DATA: DailyRow[] = [
  { date: "Apr 13", news: 9, exam: 4, total: 13, cost: "$136" },
  { date: "Apr 12", news: 11, exam: 3, total: 14, cost: "$147" },
  { date: "Apr 11", news: 8, exam: 5, total: 13, cost: "$136" },
  { date: "Apr 10", news: 10, exam: 4, total: 14, cost: "$147" },
  { date: "Apr 9", news: 12, exam: 3, total: 15, cost: "$157" },
  { date: "Apr 8", news: 7, exam: 4, total: 11, cost: "$115" },
  { date: "Apr 7", news: 6, exam: 2, total: 8, cost: "$84" },
];

interface StatusBreakdownRow {
  label: string;
  count: number;
  percent: number;
  color: string;
}

const STATUS_BREAKDOWN: StatusBreakdownRow[] = [
  { label: "Published", count: 251, percent: 88, color: "bg-success" },
  { label: "Ready to Download", count: 7, percent: 2.5, color: "bg-info" },
  { label: "In Production", count: 18, percent: 6, color: "bg-warning" },
  { label: "Failed", count: 8, percent: 3, color: "bg-error" },
  { label: "Cancelled", count: 2, percent: 0.7, color: "bg-muted" },
];

const MAX_DAILY = Math.max(...DAILY_DATA.map((d) => d.total));

export default function AnalyticsPage() {
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <div className="flex items-center justify-between">
        <Section
          title="Analytics"
          description="Production metrics and API cost breakdown for this month"
        />
        <div className="text-xs text-muted">April 2026</div>
      </div>

      {/* Top stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {STATS.map((stat) => (
          <StatCard key={stat.title} {...stat} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Daily bar chart */}
        <div className="lg:col-span-2 flex flex-col gap-3">
          <Section title="Daily Production" description="Last 7 days" />
          <Card className="flex flex-col gap-4">
            {/* Bar chart */}
            <div className="flex items-end gap-2 h-36">
              {DAILY_DATA.map((day) => (
                <div key={day.date} className="flex-1 flex flex-col items-center gap-1.5">
                  <div
                    className="w-full flex flex-col justify-end rounded-sm overflow-hidden"
                    style={{ height: `${(day.total / MAX_DAILY) * 128}px` }}
                  >
                    <div
                      className="w-full bg-accent/80 rounded-t-sm"
                      style={{ height: `${(day.exam / day.total) * 100}%` }}
                    />
                    <div
                      className="w-full bg-info/80"
                      style={{ height: `${(day.news / day.total) * 100}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-muted">{day.date.split(" ")[1]}</span>
                </div>
              ))}
            </div>
            {/* Legend */}
            <div className="flex items-center gap-4 pt-1 border-t border-surface-border">
              <div className="flex items-center gap-1.5">
                <div className="h-2.5 w-2.5 rounded-sm bg-info/80" />
                <span className="text-xs text-muted">News</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="h-2.5 w-2.5 rounded-sm bg-accent/80" />
                <span className="text-xs text-muted">Exam</span>
              </div>
            </div>
            {/* Table */}
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-surface-border">
                  <th className="py-2 text-left font-medium text-muted">Date</th>
                  <th className="py-2 text-center font-medium text-muted">News</th>
                  <th className="py-2 text-center font-medium text-muted">Exam</th>
                  <th className="py-2 text-center font-medium text-muted">Total</th>
                  <th className="py-2 text-right font-medium text-muted">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {DAILY_DATA.map((row) => (
                  <tr key={row.date}>
                    <td className="py-2 text-foreground">{row.date}</td>
                    <td className="py-2 text-center text-muted">{row.news}</td>
                    <td className="py-2 text-center text-muted">{row.exam}</td>
                    <td className="py-2 text-center font-semibold text-foreground">{row.total}</td>
                    <td className="py-2 text-right text-muted">{row.cost}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        {/* Status breakdown */}
        <div className="flex flex-col gap-3">
          <Section title="Job Outcomes" description="All time" />
          <Card className="flex flex-col gap-3">
            {STATUS_BREAKDOWN.map((row) => (
              <div key={row.label} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-foreground">{row.label}</span>
                  <span className="text-muted">{row.count} ({row.percent}%)</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface-elevated overflow-hidden">
                  <div
                    className={cn("h-full rounded-full", row.color)}
                    style={{ width: `${row.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </Card>
        </div>
      </div>

      {/* API cost breakdown */}
      <div className="flex flex-col gap-3">
        <Section title="API Cost Breakdown" description="This month's spend by service" />
        <Card className="p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border">
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">Service</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">Usage</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted">Per Video</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted">Monthly Total</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {API_COSTS.map((row) => {
                // rough total for percentage calculation
                const numericCost = parseFloat(row.monthlyCost.replace(/[$,]/g, "")) || 0;
                const grandTotal = API_COSTS.reduce(
                  (acc, r) => acc + (parseFloat(r.monthlyCost.replace(/[$,]/g, "")) || 0),
                  0
                );
                const pct = grandTotal > 0 ? ((numericCost / grandTotal) * 100).toFixed(1) : "—";
                return (
                  <tr key={row.service} className="hover:bg-surface-elevated transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className={cn("h-2.5 w-2.5 rounded-sm flex-shrink-0", row.color)} />
                        <span className="font-medium text-foreground">{row.service}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">{row.usage}</td>
                    <td className="px-4 py-3 text-right text-sm text-muted">{row.perVideo}</td>
                    <td className="px-4 py-3 text-right font-semibold text-foreground">
                      {row.monthlyCost}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-muted">{pct}%</td>
                  </tr>
                );
              })}
              <tr className="border-t-2 border-surface-border bg-surface-elevated">
                <td className="px-4 py-3 font-semibold text-foreground">Total</td>
                <td className="px-4 py-3" />
                <td className="px-4 py-3 text-right font-semibold text-foreground">$10.49</td>
                <td className="px-4 py-3 text-right font-semibold text-accent">$3,336</td>
                <td className="px-4 py-3 text-right text-xs text-muted">100%</td>
              </tr>
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
