"use client";

import { useState } from "react";
import { FileText, ChevronLeft, ChevronRight, Check, X, RefreshCw } from "lucide-react";
import { Card, EmptyState, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

interface MockScript {
  id: string;
  jobId: string;
  type: "news" | "exam";
  title: string;
  examCategory?: string;
  subjectCategory?: string;
  wordCount: number;
  estimatedDurationSec: number;
  script: string;
  createdAt: string;
  version: number;
}

const MOCK_SCRIPTS: MockScript[] = [
  {
    id: "s1",
    jobId: "job_004",
    type: "exam",
    title: "Fundamental Rights — Articles 12 to 35",
    examCategory: "UPSC",
    subjectCategory: "Polity",
    wordCount: 612,
    estimatedDurationSec: 306,
    version: 1,
    createdAt: "42 min ago",
    script: `Namaste, and welcome to GrowUni.

Today, we're diving deep into one of the most critical sections of the Indian Constitution — Fundamental Rights, specifically Articles 12 to 35. This is an absolute must-know for UPSC Prelims and Mains.

Let's start with Article 12 — the definition of State. The Constitution doesn't protect Fundamental Rights just against the Central Government — it protects them against the entire State machinery. Article 12 defines "State" broadly to include Parliament, State Legislatures, and all local or other authorities within India or under the control of the Government of India. This is significant because it means public sector undertakings, statutory bodies, and even instrumentalities of State can be challenged for Fundamental Rights violations.

Article 13 is the cornerstone — it renders any law inconsistent with Fundamental Rights void to the extent of the inconsistency. This is the doctrine of judicial review. The Supreme Court in Kesavananda Bharati case clarified that even Constitutional amendments cannot abridge the basic structure of the Constitution.

Now, Articles 14 to 18 deal with Right to Equality. Article 14 guarantees equality before law and equal protection of laws — note the distinction: equality before law is a negative concept borrowed from British common law, while equal protection is a positive concept from the American Constitution.

Article 15 prohibits discrimination on grounds of religion, race, caste, sex, or place of birth. Crucially, clause 3 allows special provisions for women and children, and clause 4 — added by the First Amendment — allows reservations for socially and educationally backward classes.

Article 16 guarantees equality of opportunity in public employment. The enabling provisions for reservations under 16(4) and 16(4A) — added by the 77th Amendment — allow reservations in promotion for SCs and STs.

Article 17 abolishes untouchability — a unique and powerful provision. The Protection of Civil Rights Act 1955 gives it teeth.

Article 18 abolishes titles — no citizen shall accept a title from a foreign state, and military and academic distinctions are the only exceptions.

For your exam, remember: Right to Equality is enforceable against State action, not private action — that's a common trick question.

This is GrowUni. Keep studying smart, and we'll see you in the next video.`,
  },
  {
    id: "s2",
    jobId: "job_001",
    type: "news",
    title: "Budget 2025: Key Highlights for UPSC Aspirants",
    wordCount: 148,
    estimatedDurationSec: 59,
    version: 2,
    createdAt: "2 min ago",
    script: `The Union Budget 2025 was presented by Finance Minister Nirmala Sitharaman today, marking her eighth consecutive budget — a record in Indian history.

The headline number: a ₹2 lakh crore infrastructure push, with major allocations to railways, highways, and urban housing. The fiscal deficit target has been retained at 4.5% of GDP for FY26, signalling continued fiscal consolidation.

For UPSC aspirants, the key takeaways: the Capital Expenditure outlay has been raised to ₹11.1 lakh crore — a 17% increase. The PM Gati Shakti framework gets a significant boost. And the new Income Tax bill announced will simplify the direct tax code — something to watch for your General Studies Paper 3.

Agriculture gets ₹1.52 lakh crore, with a focus on natural farming and digital crop surveys. The education budget sees a 7% rise, with an emphasis on skill development and AI integration in curriculum.

This is GrowUni. Budget 2025 — decoded.`,
  },
];

export default function ScriptsPage() {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [editedScript, setEditedScript] = useState(MOCK_SCRIPTS[0].script);
  const [isDirty, setIsDirty] = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const current = MOCK_SCRIPTS[selectedIndex];

  function handleScriptChange(val: string) {
    setEditedScript(val);
    setIsDirty(val !== current.script);
  }

  function handleSelect(index: number) {
    setSelectedIndex(index);
    setEditedScript(MOCK_SCRIPTS[index].script);
    setIsDirty(false);
  }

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

  async function handleRegenerate() {
    setRegenerating(true);
    await new Promise((r) => setTimeout(r, 1200));
    setRegenerating(false);
  }

  const words = editedScript.trim().split(/\s+/).filter(Boolean).length;
  const estimatedSec = Math.round((words / 150) * 60);

  return (
    <div className="flex max-w-7xl flex-col gap-5">
      <Section
        title="Script Review"
        description={`${MOCK_SCRIPTS.length} scripts awaiting review`}
      />

      <div className="grid grid-cols-[280px_1fr] gap-5">
        {/* Left: script list */}
        <div className="flex flex-col gap-2">
          {MOCK_SCRIPTS.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="No scripts pending"
              description="All scripts have been reviewed."
            />
          ) : (
            MOCK_SCRIPTS.map((s, i) => (
              <button
                key={s.id}
                onClick={() => handleSelect(i)}
                className={cn(
                  "w-full text-left rounded-xl border p-3 transition-colors",
                  selectedIndex === i
                    ? "border-accent bg-accent/5"
                    : "border-surface-border bg-surface hover:bg-surface-elevated"
                )}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                      s.type === "news"
                        ? "bg-info/10 text-info"
                        : "bg-accent/10 text-accent"
                    )}
                  >
                    {s.type}
                  </span>
                  {s.examCategory && (
                    <Badge variant="default">{s.examCategory}</Badge>
                  )}
                  <span className="ml-auto text-[10px] text-muted">v{s.version}</span>
                </div>
                <p className="text-sm font-medium text-foreground leading-snug line-clamp-2">
                  {s.title}
                </p>
                <p className="mt-1.5 text-xs text-muted">{s.createdAt}</p>
              </button>
            ))
          )}
        </div>

        {/* Right: editor */}
        <div className="flex flex-col gap-4">
          {/* Header */}
          <Card className="flex items-start justify-between gap-4 py-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                    current.type === "news"
                      ? "bg-info/10 text-info"
                      : "bg-accent/10 text-accent"
                  )}
                >
                  {current.type}
                </span>
                {current.examCategory && (
                  <Badge variant="default">{current.examCategory}</Badge>
                )}
                {current.subjectCategory && (
                  <Badge variant="info">{current.subjectCategory}</Badge>
                )}
              </div>
              <h2 className="font-semibold text-foreground">{current.title}</h2>
              <div className="mt-1 flex items-center gap-3 text-xs text-muted">
                <span>{words} words</span>
                <span>·</span>
                <span>~{Math.floor(estimatedSec / 60)}m {estimatedSec % 60}s</span>
                <span>·</span>
                <span>Version {current.version}</span>
                {isDirty && (
                  <>
                    <span>·</span>
                    <span className="text-warning">Unsaved edits</span>
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-shrink-0 items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                loading={regenerating}
                onClick={handleRegenerate}
                icon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Regenerate
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={rejecting}
                onClick={handleReject}
                icon={<X className="h-3.5 w-3.5" />}
              >
                Reject
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={approving}
                onClick={handleApprove}
                icon={<Check className="h-3.5 w-3.5" />}
              >
                {isDirty ? "Save & Approve" : "Approve Script →"}
              </Button>
            </div>
          </Card>

          {/* Script editor */}
          <Card className="p-0 overflow-hidden">
            <div className="border-b border-surface-border px-4 py-2.5 flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 text-muted" />
              <span className="text-xs font-medium text-muted uppercase tracking-wider">Script</span>
            </div>
            <div className="p-4">
              <textarea
                className={cn(
                  "w-full min-h-[520px] resize-y bg-transparent text-sm text-foreground leading-relaxed",
                  "placeholder:text-muted focus:outline-none font-mono"
                )}
                value={editedScript}
                onChange={(e) => handleScriptChange(e.target.value)}
                spellCheck
              />
            </div>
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
            <span>
              {selectedIndex + 1} / {MOCK_SCRIPTS.length}
            </span>
            <button
              onClick={() => handleSelect(Math.min(MOCK_SCRIPTS.length - 1, selectedIndex + 1))}
              disabled={selectedIndex === MOCK_SCRIPTS.length - 1}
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
