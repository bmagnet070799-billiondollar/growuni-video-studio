"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Card, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Textarea, Select } from "@/components/ui/Input";
import type { NewsCategory, VideoLanguage, ColorGrade, BackgroundType } from "@/types";

const CATEGORY_OPTIONS: { value: NewsCategory; label: string }[] = [
  { value: "Politics", label: "Politics" },
  { value: "Business", label: "Business" },
  { value: "Sports", label: "Sports" },
  { value: "Entertainment", label: "Entertainment" },
  { value: "Science", label: "Science" },
  { value: "Technology", label: "Technology" },
  { value: "Health", label: "Health" },
  { value: "Lifestyle", label: "Lifestyle" },
  { value: "Breaking", label: "Breaking" },
  { value: "International", label: "International" },
];

const LANGUAGE_OPTIONS: { value: VideoLanguage; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "both", label: "English + Hindi" },
];

const COLOR_GRADE_OPTIONS: { value: ColorGrade; label: string }[] = [
  { value: "broadcast", label: "Broadcast (default)" },
  { value: "cinematic", label: "Cinematic" },
  { value: "neutral", label: "Neutral" },
];

const BG_OPTIONS: { value: BackgroundType; label: string }[] = [
  { value: "news_studio_1", label: "News Studio 1" },
  { value: "news_studio_2", label: "News Studio 2" },
];

interface FormState {
  headline: string;
  description: string;
  url: string;
  category: NewsCategory | "";
  language: VideoLanguage;
  colorGrade: ColorGrade;
  backgroundType: BackgroundType;
}

export default function AddNewsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<FormState>({
    headline: "",
    description: "",
    url: "",
    category: "",
    language: "en",
    colorGrade: "broadcast",
    backgroundType: "news_studio_1",
  });

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    // TODO: call createJob Cloud Function callable
    // const fn = httpsCallable(functions, 'createJob');
    // await fn({ type: 'news', ...form });
    await new Promise((r) => setTimeout(r, 800)); // placeholder delay
    router.push("/production");
  }

  const isValid = form.headline.trim().length > 5 && form.category !== "";

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      {/* Back */}
      <Link
        href="/news"
        className="flex items-center gap-1.5 text-sm text-muted hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to News Feed
      </Link>

      <Section
        title="Add News Manually"
        description="Submit a news article to start a 60-second video production."
      />

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* Article details */}
        <Card className="flex flex-col gap-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Article
          </p>
          <Input
            label="Headline"
            value={form.headline}
            onChange={(e) => update("headline", e.target.value)}
            placeholder="Budget 2025: Finance Minister announces key reforms"
            required
            hint="The main headline — used as the script hook."
          />
          <Textarea
            label="Description / Context"
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            placeholder="Paste the article body or key facts here. Claude will use this to generate the 60-second script."
            rows={5}
          />
          <Input
            label="Source URL"
            type="url"
            value={form.url}
            onChange={(e) => update("url", e.target.value)}
            placeholder="https://..."
          />
          <Select
            label="Category"
            value={form.category}
            onChange={(e) => update("category", e.target.value as NewsCategory)}
            options={CATEGORY_OPTIONS}
            placeholder="Select category…"
            required
          />
        </Card>

        {/* Production settings */}
        <Card className="flex flex-col gap-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Production Settings
          </p>
          <div className="grid grid-cols-3 gap-4">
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
          <Link href="/news">
            <Button variant="ghost" size="md">Cancel</Button>
          </Link>
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={loading}
            disabled={!isValid}
          >
            {loading ? "Creating job…" : "Create Video Job →"}
          </Button>
        </div>
      </form>
    </div>
  );
}
