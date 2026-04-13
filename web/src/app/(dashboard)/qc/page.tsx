"use client";

import { useState } from "react";
import { Eye, Check, X, ChevronLeft, ChevronRight } from "lucide-react";
import { Card, EmptyState, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

interface QCCheckItem {
  key: string;
  label: string;
  category: "visual" | "audio" | "content" | "technical";
}

const QC_CHECKLIST: QCCheckItem[] = [
  { key: "lip_sync_accurate", label: "Lip sync is accurate throughout", category: "visual" },
  { key: "no_artifacts", label: "No visual artifacts or glitches", category: "visual" },
  { key: "background_clean", label: "Background renders cleanly", category: "visual" },
  { key: "watermark_visible", label: "GrowUni watermark visible", category: "visual" },
  { key: "lower_third_correct", label: "Lower third title is correct", category: "visual" },
  { key: "audio_clear", label: "Voice audio is clear and clean", category: "audio" },
  { key: "no_clipping", label: "No audio clipping or distortion", category: "audio" },
  { key: "loudness_ok", label: "Loudness around -14 LUFS", category: "audio" },
  { key: "script_matches", label: "Audio matches the approved script", category: "content" },
  { key: "facts_accurate", label: "Facts and data are accurate", category: "content" },
  { key: "tone_appropriate", label: "Tone is professional and exam-appropriate", category: "content" },
  { key: "duration_ok", label: "Video duration is within target range", category: "technical" },
  { key: "resolution_ok", label: "Video is 1080p or higher", category: "technical" },
  { key: "no_black_frames", label: "No black frames or cuts", category: "technical" },
];

interface MockQCJob {
  id: string;
  jobId: string;
  type: "news" | "exam";
  title: string;
  examCategory?: string;
  durationSec: number;
  language: string;
  videoUrl: string;
  thumbnailUrl: string;
  createdAt: string;
}

const MOCK_QC_JOBS: MockQCJob[] = [
  {
    id: "qc1",
    jobId: "job_001",
    type: "news",
    title: "Budget 2025: Key Highlights for UPSC Aspirants",
    durationSec: 62,
    language: "English",
    videoUrl: "#",
    thumbnailUrl: "",
    createdAt: "2 min ago",
  },
  {
    id: "qc2",
    jobId: "job_009",
    type: "exam",
    title: "Indian Ocean: Strategic Importance",
    examCategory: "UPSC",
    durationSec: 183,
    language: "Hindi",
    videoUrl: "#",
    thumbnailUrl: "",
    createdAt: "1 hr ago",
  },
];

const CATEGORY_LABELS: Record<QCCheckItem["category"], string> = {
  visual: "Visual",
  audio: "Audio",
  content: "Content",
  technical: "Technical",
};

export default function QCPage() {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [checks, setChecks] = useState<Record<string, boolean | null>>({});
  const [notes, setNotes] = useState("");
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const current = MOCK_QC_JOBS[selectedIndex];

  function handleSelect(index: number) {
    setSelectedIndex(index);
    setChecks({});
    setNotes("");
  }

  function toggleCheck(key: string) {
    setChecks((prev) => ({
      ...prev,
      [key]: prev[key] === true ? false : prev[key] === false ? null : true,
    }));
  }

  const checkedCount = Object.values(checks).filter((v) => v === true).length;
  const failedCount = Object.values(checks).filter((v) => v === false).length;
  const totalChecks = QC_CHECKLIST.length;
  const allChecked = checkedCount + failedCount === totalChecks;
  const canApprove = allChecked && failedCount === 0;
  const canReject = failedCount > 0;

  async function handleApprove() {
    setApproving(true);
    await new Promise((r) => setTimeout(r, 800));
    setApproving(false);
  }

  async function handleReject() {
    setRejecting(true);
    await new Promise((r) => setTimeout(r, 800));
    setRejecting(false);
  }

  const categories = ["visual", "audio", "content", "technical"] as const;

  return (
    <div className="flex max-w-7xl flex-col gap-5">
      <Section
        title="QC Review"
        description={`${MOCK_QC_JOBS.length} videos awaiting quality check`}
      />

      <div className="grid grid-cols-[260px_1fr] gap-5">
        {/* Left: job list */}
        <div className="flex flex-col gap-2">
          {MOCK_QC_JOBS.length === 0 ? (
            <EmptyState
              icon={<Eye className="h-5 w-5" />}
              title="No videos pending QC"
              description="All videos have passed quality review."
            />
          ) : (
            MOCK_QC_JOBS.map((job, i) => (
              <button
                key={job.id}
                onClick={() => handleSelect(i)}
                className={cn(
                  "w-full text-left rounded-xl border p-3 transition-colors",
                  selectedIndex === i
                    ? "border-accent bg-accent/5"
                    : "border-surface-border bg-surface hover:bg-surface-elevated"
                )}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                      job.type === "news"
                        ? "bg-info/10 text-info"
                        : "bg-accent/10 text-accent"
                    )}
                  >
                    {job.type}
                  </span>
                  {job.examCategory && <Badge variant="default">{job.examCategory}</Badge>}
                </div>
                <p className="text-sm font-medium text-foreground leading-snug line-clamp-2">
                  {job.title}
                </p>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
                  <span>{Math.floor(job.durationSec / 60)}m {job.durationSec % 60}s</span>
                  <span>·</span>
                  <span>{job.createdAt}</span>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Right: QC panel */}
        <div className="flex flex-col gap-4">
          {/* Video preview placeholder */}
          <Card className="p-0 overflow-hidden">
            <div className="aspect-video bg-surface-elevated flex items-center justify-center">
              <div className="text-center">
                <Eye className="h-8 w-8 text-muted mx-auto mb-2" />
                <p className="text-sm text-muted">Video player</p>
                <p className="text-xs text-muted mt-1">Presigned S3 URL loaded at review time</p>
              </div>
            </div>
            <div className="border-t border-surface-border px-4 py-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">{current.title}</p>
                <p className="text-xs text-muted mt-0.5">
                  {Math.floor(current.durationSec / 60)}m {current.durationSec % 60}s · {current.language}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  loading={rejecting}
                  disabled={!canReject}
                  onClick={handleReject}
                  icon={<X className="h-3.5 w-3.5" />}
                >
                  Fail QC
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={approving}
                  disabled={!canApprove}
                  onClick={handleApprove}
                  icon={<Check className="h-3.5 w-3.5" />}
                >
                  Pass QC →
                </Button>
              </div>
            </div>
          </Card>

          {/* Progress bar */}
          <div className="flex items-center gap-3 text-xs">
            <div className="flex-1 h-1.5 rounded-full bg-surface-elevated overflow-hidden">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${((checkedCount + failedCount) / totalChecks) * 100}%` }}
              />
            </div>
            <span className="text-muted whitespace-nowrap">
              {checkedCount + failedCount}/{totalChecks} checked
              {failedCount > 0 && (
                <span className="ml-2 text-error">{failedCount} failed</span>
              )}
            </span>
          </div>

          {/* Checklist */}
          <div className="grid grid-cols-2 gap-3">
            {categories.map((cat) => {
              const items = QC_CHECKLIST.filter((c) => c.category === cat);
              return (
                <Card key={cat} className="flex flex-col gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                    {CATEGORY_LABELS[cat]}
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {items.map((item) => {
                      const val = checks[item.key];
                      return (
                        <button
                          key={item.key}
                          onClick={() => toggleCheck(item.key)}
                          className={cn(
                            "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                            val === true && "bg-success/10",
                            val === false && "bg-error/10",
                            val == null && "hover:bg-surface-elevated"
                          )}
                        >
                          <div
                            className={cn(
                              "h-4 w-4 flex-shrink-0 rounded flex items-center justify-center border transition-colors",
                              val === true && "border-success bg-success",
                              val === false && "border-error bg-error",
                              val == null && "border-surface-border"
                            )}
                          >
                            {val === true && <Check className="h-2.5 w-2.5 text-white" />}
                            {val === false && <X className="h-2.5 w-2.5 text-white" />}
                          </div>
                          <span
                            className={cn(
                              "leading-snug",
                              val === true && "text-success",
                              val === false && "text-error",
                              val == null && "text-foreground"
                            )}
                          >
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Notes */}
          <Card className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              QC Notes <span className="text-muted font-normal normal-case">(optional)</span>
            </p>
            <textarea
              className={cn(
                "w-full h-20 resize-none rounded-lg bg-surface-elevated px-3 py-2 text-sm text-foreground",
                "placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent"
              )}
              placeholder="Note any issues for the team…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Card>

          {/* Navigation */}
          <div className="flex items-center justify-between text-xs text-muted">
            <button
              onClick={() => handleSelect(Math.max(0, selectedIndex - 1))}
              disabled={selectedIndex === 0}
              className="flex items-center gap-1 disabled:opacity-30 hover:text-foreground transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <span>{selectedIndex + 1} / {MOCK_QC_JOBS.length}</span>
            <button
              onClick={() => handleSelect(Math.min(MOCK_QC_JOBS.length - 1, selectedIndex + 1))}
              disabled={selectedIndex === MOCK_QC_JOBS.length - 1}
              className="flex items-center gap-1 disabled:opacity-30 hover:text-foreground transition-colors"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
