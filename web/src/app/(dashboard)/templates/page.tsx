"use client";

import { useState } from "react";
import { FileText, Save, RefreshCw, ChevronDown, ChevronUp } from "lucide-react";
import { Card, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

interface MockTemplate {
  id: string;
  name: string;
  type: "news" | "exam";
  description: string;
  model: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  userPromptTemplate: string;
  isActive: boolean;
  updatedAt: string;
  version: number;
}

const MOCK_TEMPLATES: MockTemplate[] = [
  {
    id: "tmpl_news",
    name: "News Script Generator",
    type: "news",
    description:
      "Generates 60-second broadcast news scripts (~150 words). Prioritizes clarity, accuracy, and hook-first structure.",
    model: "claude-opus-4-6",
    temperature: 0.7,
    maxTokens: 800,
    isActive: true,
    updatedAt: "2 days ago",
    version: 4,
    systemPrompt: `You are an expert Indian broadcast news scriptwriter for GrowUni, a premium edtech platform serving 3M+ UPSC/competitive exam aspirants.

Your scripts are delivered by an AI news anchor in 60 seconds (~150 words). They must be:
- Broadcast-quality: crisp sentences, no filler, active voice
- Hook-first: open with the most newsworthy fact
- UPSC-relevant: highlight policy, governance, and exam angles
- Verified: never fabricate statistics or quotes
- Closing line: always end with "This is GrowUni. [tagline relevant to story]."

Format: plain prose only. No bullet points, no headers. Exactly 145-155 words.`,
    userPromptTemplate: `Generate a 60-second news script for GrowUni.

Headline: {{headline}}
Category: {{category}}
Language: {{language}}

Context & Facts:
{{description}}

{{#if url}}Source URL: {{url}}{{/if}}

Write the complete broadcast script now. Do not include any preamble or explanation — only the script itself.`,
  },
  {
    id: "tmpl_exam",
    name: "Exam Video Script Generator",
    type: "exam",
    description:
      "Generates structured 2–5 minute educational scripts for exam topics. Pedagogically structured with concept → application → exam angle.",
    model: "claude-opus-4-6",
    temperature: 0.65,
    maxTokens: 3000,
    isActive: true,
    updatedAt: "1 week ago",
    version: 3,
    systemPrompt: `You are an expert Indian competitive exam educator and scriptwriter for GrowUni.

You write video scripts delivered by an AI anchor for UPSC, SSC, JEE, NEET, and Banking exam aspirants. Each script must:
- Open with a strong hook and topic introduction
- Build concept logically: Definition → Context → Key Facts → Exam Angle
- Highlight what specifically gets asked in exams
- Use simple, clear language — no jargon without explanation
- Include mnemonic devices or memory tricks where natural
- Close with: "This is GrowUni. Keep studying smart, and we'll see you in the next video."

Pacing guide:
- 2 min script: ~300 words
- 3 min script: ~450 words
- 4 min script: ~600 words
- 5 min script: ~750 words

Format: plain prose only. Paragraph breaks for natural breath points. No headers or bullets.`,
    userPromptTemplate: `Generate an exam video script for GrowUni.

Target Exam: {{examCategory}}
Subject: {{subjectCategory}}
Topic: {{topic}}
Target Duration: {{targetDurationSec}} seconds (~{{wordTarget}} words)
Language: {{language}}

Context & Facts Provided:
{{contextFacts}}

{{#if keyPoints.length}}Key Points to Cover:
{{#each keyPoints}}- {{this}}
{{/each}}{{/if}}

{{#if customInstructions}}Special Instructions: {{customInstructions}}{{/if}}

Write the complete exam script now. Only the script — no preamble or explanation.`,
  },
  {
    id: "tmpl_news_analysis",
    name: "News Relevance Analyser",
    type: "news",
    description:
      "Scores news articles 0–100 for UPSC/exam relevance. Used by the auto-ingestion pipeline to filter and prioritise news items.",
    model: "claude-haiku-4-5-20251001",
    temperature: 0.2,
    maxTokens: 200,
    isActive: true,
    updatedAt: "3 days ago",
    version: 2,
    systemPrompt: `You are an expert UPSC/competitive exam relevance classifier for Indian news.

Score each news article 0–100 based on its relevance to UPSC, SSC, Banking, JEE, or NEET preparation:
- 80-100: Directly exam-relevant (policy, governance, science, economy, major events)
- 60-79: Moderately relevant (general awareness, significant national news)
- 40-59: Low relevance (sports, entertainment, regional news)
- 0-39: Not relevant (celebrity gossip, crime, sports results)

Respond ONLY with valid JSON: {"score": <number>, "reason": "<one sentence>", "category": "<Politics|Business|Science|Sports|Entertainment|Health|Technology|International>"}`,
    userPromptTemplate: `Score this news article for UPSC/exam relevance:

Headline: {{headline}}
Source: {{source}}
Content: {{content}}`,
  },
];

export default function TemplatesPage() {
  const [templates, setTemplates] = useState(MOCK_TEMPLATES);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editedPrompts, setEditedPrompts] = useState<
    Record<string, { systemPrompt: string; userPromptTemplate: string }>
  >({});
  const [saving, setSaving] = useState<string | null>(null);

  function getEdited(id: string) {
    const tmpl = templates.find((t) => t.id === id)!;
    return (
      editedPrompts[id] ?? {
        systemPrompt: tmpl.systemPrompt,
        userPromptTemplate: tmpl.userPromptTemplate,
      }
    );
  }

  function isDirty(id: string) {
    const tmpl = templates.find((t) => t.id === id)!;
    const edited = editedPrompts[id];
    if (!edited) return false;
    return (
      edited.systemPrompt !== tmpl.systemPrompt ||
      edited.userPromptTemplate !== tmpl.userPromptTemplate
    );
  }

  function handleEdit(id: string, field: "systemPrompt" | "userPromptTemplate", value: string) {
    setEditedPrompts((prev) => ({
      ...prev,
      [id]: { ...getEdited(id), [field]: value },
    }));
  }

  async function handleSave(id: string) {
    setSaving(id);
    await new Promise((r) => setTimeout(r, 800));
    const edited = editedPrompts[id];
    if (edited) {
      setTemplates((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                ...edited,
                version: t.version + 1,
                updatedAt: "just now",
              }
            : t
        )
      );
      setEditedPrompts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
    setSaving(null);
  }

  function handleReset(id: string) {
    setEditedPrompts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <Section
        title="Prompt Templates"
        description="Claude prompt templates used by the production pipeline. Edit with care — changes affect all new jobs immediately."
      />

      <div className="flex flex-col gap-4">
        {templates.map((tmpl) => {
          const isOpen = selectedId === tmpl.id;
          const edited = getEdited(tmpl.id);
          const dirty = isDirty(tmpl.id);

          return (
            <Card key={tmpl.id} className="flex flex-col gap-0 p-0 overflow-hidden">
              {/* Header */}
              <button
                onClick={() => setSelectedId(isOpen ? null : tmpl.id)}
                className="flex w-full items-start justify-between gap-4 p-4 text-left hover:bg-surface-elevated transition-colors"
              >
                <div className="flex items-start gap-3">
                  <FileText className="h-4 w-4 mt-0.5 flex-shrink-0 text-muted" />
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-semibold text-foreground">{tmpl.name}</span>
                      <Badge variant={tmpl.type === "news" ? "info" : "default"}>
                        {tmpl.type}
                      </Badge>
                      <Badge variant={tmpl.isActive ? "success" : "warning"} dot>
                        {tmpl.isActive ? "Active" : "Inactive"}
                      </Badge>
                      {dirty && <Badge variant="warning">Unsaved</Badge>}
                    </div>
                    <p className="text-sm text-muted">{tmpl.description}</p>
                    <div className="mt-1.5 flex items-center gap-3 text-xs text-muted">
                      <code>{tmpl.model}</code>
                      <span>·</span>
                      <span>temp {tmpl.temperature}</span>
                      <span>·</span>
                      <span>max {tmpl.maxTokens} tokens</span>
                      <span>·</span>
                      <span>v{tmpl.version}</span>
                      <span>·</span>
                      <span>Updated {tmpl.updatedAt}</span>
                    </div>
                  </div>
                </div>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 flex-shrink-0 text-muted mt-0.5" />
                ) : (
                  <ChevronDown className="h-4 w-4 flex-shrink-0 text-muted mt-0.5" />
                )}
              </button>

              {/* Expanded editor */}
              {isOpen && (
                <div className="border-t border-surface-border p-4 flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                      System Prompt
                    </label>
                    <textarea
                      className={cn(
                        "w-full min-h-[200px] resize-y rounded-lg bg-surface-elevated px-3 py-2.5",
                        "text-sm text-foreground font-mono leading-relaxed",
                        "placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent"
                      )}
                      value={edited.systemPrompt}
                      onChange={(e) => handleEdit(tmpl.id, "systemPrompt", e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                      User Prompt Template
                      <span className="ml-2 font-normal normal-case text-muted">
                        (use {"{{variable}}"} for dynamic fields)
                      </span>
                    </label>
                    <textarea
                      className={cn(
                        "w-full min-h-[200px] resize-y rounded-lg bg-surface-elevated px-3 py-2.5",
                        "text-sm text-foreground font-mono leading-relaxed",
                        "placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent"
                      )}
                      value={edited.userPromptTemplate}
                      onChange={(e) => handleEdit(tmpl.id, "userPromptTemplate", e.target.value)}
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    {dirty && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleReset(tmpl.id)}
                        icon={<RefreshCw className="h-3.5 w-3.5" />}
                      >
                        Reset
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="sm"
                      loading={saving === tmpl.id}
                      disabled={!dirty}
                      onClick={() => handleSave(tmpl.id)}
                      icon={<Save className="h-3.5 w-3.5" />}
                    >
                      Save Template
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
