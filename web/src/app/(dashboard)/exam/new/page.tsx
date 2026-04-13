"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Plus, X } from "lucide-react";
import { Card, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Textarea, Select } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import type {
  ExamCategory,
  SubjectCategory,
  VideoLanguage,
  ColorGrade,
  BackgroundType,
} from "@/types";

const EXAM_OPTIONS: { value: ExamCategory; label: string }[] = [
  { value: "UPSC", label: "UPSC" },
  { value: "SSC", label: "SSC CGL / CHSL" },
  { value: "Banking", label: "Banking (IBPS / SBI)" },
  { value: "JEE", label: "JEE Main / Advanced" },
  { value: "NEET", label: "NEET UG" },
  { value: "Other", label: "Other" },
];

const SUBJECT_OPTIONS: { value: SubjectCategory; label: string }[] = [
  { value: "History", label: "History" },
  { value: "Polity", label: "Polity & Governance" },
  { value: "Geography", label: "Geography" },
  { value: "Economy", label: "Economy" },
  { value: "Science", label: "General Science" },
  { value: "Physics", label: "Physics" },
  { value: "Chemistry", label: "Chemistry" },
  { value: "Biology", label: "Biology" },
  { value: "Math", label: "Mathematics" },
  { value: "Current Affairs", label: "Current Affairs" },
  { value: "Environment", label: "Environment & Ecology" },
  { value: "General", label: "General" },
];

const DURATION_OPTIONS = [
  { value: "120", label: "2 minutes" },
  { value: "180", label: "3 minutes" },
  { value: "240", label: "4 minutes" },
  { value: "300", label: "5 minutes" },
];

const LANGUAGE_OPTIONS: { value: VideoLanguage; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "both", label: "English + Hindi" },
];

const COLOR_GRADE_OPTIONS: { value: ColorGrade; label: string }[] = [
  { value: "broadcast", label: "Broadcast" },
  { value: "cinematic", label: "Cinematic" },
  { value: "neutral", label: "Neutral" },
];

const BG_OPTIONS: { value: BackgroundType; label: string }[] = [
  { value: "exam_classroom_1", label: "Classroom 1" },
  { value: "exam_classroom_2", label: "Classroom 2" },
];

interface FormState {
  topic: string;
  contextFacts: string;
  keyPoints: string[];
  examCategory: ExamCategory | "";
  subjectCategory: SubjectCategory | "";
  targetDurationSec: string;
  language: VideoLanguage;
  colorGrade: ColorGrade;
  backgroundType: BackgroundType;
  customInstructions: string;
}

export default function NewExamPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [newPoint, setNewPoint] = useState("");
  const [form, setForm] = useState<FormState>({
    topic: "",
    contextFacts: "",
    keyPoints: [],
    examCategory: "",
    subjectCategory: "",
    targetDurationSec: "240",
    language: "en",
    colorGrade: "broadcast",
    backgroundType: "exam_classroom_1",
    customInstructions: "",
  });

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function addKeyPoint() {
    const trimmed = newPoint.trim();
    if (!trimmed || form.keyPoints.includes(trimmed)) return;
    update("keyPoints", [...form.keyPoints, trimmed]);
    setNewPoint("");
  }

  function removeKeyPoint(index: number) {
    update("keyPoints", form.keyPoints.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    // TODO: call createJob Cloud Function callable
    await new Promise((r) => setTimeout(r, 1000)); // placeholder
    router.push("/production");
  }

  const isValid =
    form.topic.trim().length > 3 &&
    form.contextFacts.trim().length > 10 &&
    form.examCategory !== "" &&
    form.subjectCategory !== "";

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <Link
        href="/exam"
        className="flex items-center gap-1.5 text-sm text-muted hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Exam Videos
      </Link>

      <Section
        title="New Exam Video"
        description="Provide topic and context — Claude will generate a structured 2–5 minute script."
      />

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* Topic */}
        <Card className="flex flex-col gap-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Topic & Content
          </p>
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Target Exam"
              value={form.examCategory}
              onChange={(e) => update("examCategory", e.target.value as ExamCategory)}
              options={EXAM_OPTIONS}
              placeholder="Select exam…"
              required
            />
            <Select
              label="Subject"
              value={form.subjectCategory}
              onChange={(e) => update("subjectCategory", e.target.value as SubjectCategory)}
              options={SUBJECT_OPTIONS}
              placeholder="Select subject…"
              required
            />
          </div>
          <Input
            label="Topic Name"
            value={form.topic}
            onChange={(e) => update("topic", e.target.value)}
            placeholder="Article 370 — Constitutional Analysis"
            required
            hint="The video title. Keep it concise and exam-relevant."
          />
          <Textarea
            label="Context & Facts"
            value={form.contextFacts}
            onChange={(e) => update("contextFacts", e.target.value)}
            placeholder="Paste all facts, history, dates, data points, and context that Claude should include. The richer this is, the better the script."
            rows={6}
            required
          />

          {/* Key points */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-foreground">
              Key Points <span className="ml-1 text-muted">(optional)</span>
            </label>
            <div className="flex gap-2">
              <input
                className={cn(
                  "flex-1 h-9 rounded-lg border border-surface-border bg-surface px-3 text-sm text-foreground",
                  "placeholder:text-muted focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                )}
                value={newPoint}
                onChange={(e) => setNewPoint(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addKeyPoint())}
                placeholder="Add a key point to cover…"
              />
              <Button type="button" variant="secondary" size="sm" onClick={addKeyPoint}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
            {form.keyPoints.length > 0 && (
              <ul className="flex flex-col gap-1.5 mt-1">
                {form.keyPoints.map((point, i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between rounded-lg bg-surface-elevated px-3 py-2 text-sm"
                  >
                    <span className="text-foreground">{point}</span>
                    <button
                      type="button"
                      onClick={() => removeKeyPoint(i)}
                      className="ml-2 text-muted hover:text-error transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Textarea
            label="Custom Instructions"
            value={form.customInstructions}
            onChange={(e) => update("customInstructions", e.target.value)}
            placeholder="Optional: any specific tone, emphasis, or structure notes for Claude."
            rows={2}
          />
        </Card>

        {/* Production settings */}
        <Card className="flex flex-col gap-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Production Settings
          </p>
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Duration"
              value={form.targetDurationSec}
              onChange={(e) => update("targetDurationSec", e.target.value)}
              options={DURATION_OPTIONS}
            />
            <Select
              label="Language"
              value={form.language}
              onChange={(e) => update("language", e.target.value as VideoLanguage)}
              options={LANGUAGE_OPTIONS}
            />
            <Select
              label="Color Grade"
              value={form.colorGrade}
              onChange={(e) => update("colorGrade", e.target.value as ColorGrade)}
              options={COLOR_GRADE_OPTIONS}
            />
            <Select
              label="Background"
              value={form.backgroundType}
              onChange={(e) => update("backgroundType", e.target.value as BackgroundType)}
              options={BG_OPTIONS}
            />
          </div>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Link href="/exam">
            <Button variant="ghost">Cancel</Button>
          </Link>
          <Button
            type="submit"
            variant="primary"
            loading={loading}
            disabled={!isValid}
          >
            {loading ? "Creating job…" : "Generate Script →"}
          </Button>
        </div>
      </form>
    </div>
  );
}
