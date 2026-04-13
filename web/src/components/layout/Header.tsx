"use client";

import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";

// ─── Route → title map ────────────────────────────────────────────────────────

const ROUTE_TITLES: Record<string, { title: string; description: string }> = {
  "/dashboard": {
    title: "Dashboard",
    description: "Pipeline overview and quick actions",
  },
  "/news": {
    title: "News Feed",
    description: "Review and approve auto-fetched news items",
  },
  "/news/new": {
    title: "Add News",
    description: "Manually submit a news article for production",
  },
  "/exam": {
    title: "Exam Videos",
    description: "Exam video jobs and history",
  },
  "/exam/new": {
    title: "New Exam Video",
    description: "Create a new exam prep video",
  },
  "/production": {
    title: "Production Queue",
    description: "All jobs across every pipeline stage",
  },
  "/scripts": {
    title: "Script Review",
    description: "Review and approve AI-generated scripts",
  },
  "/qc": {
    title: "QC Review",
    description: "Watch and approve finished videos",
  },
  "/downloads": {
    title: "Downloads",
    description: "Ready videos — download and upload to GrowUni",
  },
  "/avatars": {
    title: "Avatars",
    description: "Manage AI anchor profiles and voice configs",
  },
  "/templates": {
    title: "Templates",
    description: "Edit Claude prompt templates per video type",
  },
  "/analytics": {
    title: "Analytics",
    description: "Production stats, costs, and API usage",
  },
  "/settings": {
    title: "Settings",
    description: "API keys, auto-approve rules, and notifications",
  },
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function Header() {
  const pathname = usePathname();
  const meta = ROUTE_TITLES[pathname] ?? {
    title: "GrowUni Studio",
    description: "",
  };

  return (
    <header
      className={cn(
        "flex h-14 flex-shrink-0 items-center justify-between",
        "border-b border-surface-border bg-background px-6"
      )}
    >
      {/* Page title */}
      <div>
        <h1 className="text-sm font-semibold text-foreground">{meta.title}</h1>
        {meta.description && (
          <p className="text-xs text-muted">{meta.description}</p>
        )}
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-3">
        {/* Notification bell — placeholder */}
        <button
          className={cn(
            "relative flex h-8 w-8 items-center justify-center rounded-lg",
            "text-muted transition-colors hover:bg-surface hover:text-foreground"
          )}
          title="Notifications"
        >
          <Bell className="h-4 w-4" />
          {/* Unread dot */}
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />
        </button>

        {/* User avatar placeholder */}
        <div
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-full",
            "bg-accent/20 text-xs font-bold text-accent select-none"
          )}
        >
          GU
        </div>
      </div>
    </header>
  );
}
