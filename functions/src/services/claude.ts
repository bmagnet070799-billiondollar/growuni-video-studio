/**
 * GrowUni Video Studio — Claude AI Service
 *
 * Generates broadcast-quality scripts for news and exam videos,
 * and analyses news items for relevance scoring.
 *
 * Scripts use inline emotion tags and pause markers:
 *   Emotions : [serious] [excited] [concerned] [casual] [urgent] [educational]
 *   Pauses   : [pause:0.5s] [pause:1s]
 *
 * API key is read from Firestore settings/studio.apiKeys.anthropic.
 */

import Anthropic from "@anthropic-ai/sdk";
import * as logger from "firebase-functions/logger";
import { getSettings, appendJobCost, getActiveTemplate } from "./firestore";
import {
  CLAUDE_MODEL,
  CLAUDE_HAIKU_MODEL,
  COST_RATES,
  THRESHOLDS,
  type NewsCategory,
  type VideoLanguage,
  type ExamCategory,
} from "../config/constants";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ScriptResult {
  title: string;
  /** Script with inline [emotion] and [pause:Xs] tags for TTS guidance */
  script_tagged: string;
  /** Clean plain-text script for display and human review */
  script_clean: string;
  word_count: number;
  /** Dominant emotion for the script: serious | excited | concerned | casual | urgent | educational */
  emotion: string;
  /** 0-1 confidence that the script is publication-ready without human review */
  confidence: number;
  /** Token usage for cost tracking */
  usage: {
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
  };
}

export interface NewsAnalysisResult {
  category: NewsCategory;
  /** Exam relevance score 0-100 */
  score: number;
  /** Priority: high | medium | low */
  priority: "high" | "medium" | "low";
  /** Emotional angle of the story */
  emotion: string;
  /** Whether the pipeline should produce a video for this item */
  shouldProduce: boolean;
  /** One-sentence reason for the score */
  reason: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
  };
}

export interface GenerateScriptOptions {
  type: "news" | "exam";
  jobId: string;
  language: VideoLanguage;
  /** News-specific */
  headline?: string;
  description?: string;
  url?: string;
  newsCategory?: NewsCategory;
  /** Exam-specific */
  topic?: string;
  examCategory?: ExamCategory;
  subjectCategory?: string;
  contextFacts?: string;
  keyPoints?: string[];
  targetDurationSec?: number;
  customInstructions?: string;
}

export interface RegenerateScriptOptions {
  jobId: string;
  originalScript: string;
  feedback: string;
  type: "news" | "exam";
  language: VideoLanguage;
}

// ─── Client Singleton ─────────────────────────────────────────────────────────

let anthropicClient: Anthropic | null = null;

async function getClient(): Promise<Anthropic> {
  if (anthropicClient) return anthropicClient;

  const settings = await getSettings();
  anthropicClient = new Anthropic({ apiKey: settings.apiKeys.anthropic });
  logger.info("Anthropic client initialized");
  return anthropicClient;
}

// ─── Cost Calculator ──────────────────────────────────────────────────────────

function calculateCost(inputTokens: number, outputTokens: number): number {
  return Number(
    (
      inputTokens * COST_RATES.CLAUDE_INPUT_PER_TOKEN +
      outputTokens * COST_RATES.CLAUDE_OUTPUT_PER_TOKEN
    ).toFixed(6)
  );
}

// ─── Strip Tags ───────────────────────────────────────────────────────────────

function stripTags(tagged: string): string {
  return tagged
    .replace(/\[(serious|excited|concerned|casual|urgent|educational)\]/g, "")
    .replace(/\[pause:\d+(\.\d+)?s\]/g, "")
    .replace(/  +/g, " ")
    .trim();
}

// ─── Parse JSON from Claude Response ─────────────────────────────────────────

function extractJson<T>(text: string): T {
  // Claude sometimes wraps JSON in markdown code fences
  const fenced = text.match(/```(?:json)?\s*([\s\S]+?)```/);
  const jsonText = fenced ? fenced[1].trim() : text.trim();
  try {
    return JSON.parse(jsonText) as T;
  } catch {
    throw new Error(`Claude returned non-JSON response: ${jsonText.slice(0, 200)}`);
  }
}

// ─── System Prompts ───────────────────────────────────────────────────────────

const NEWS_SYSTEM_PROMPT = `You are an expert Indian broadcast news scriptwriter for GrowUni, a premium edtech platform for 3M+ UPSC and competitive exam aspirants.

Your scripts are delivered by an AI news anchor in exactly 60 seconds (~150 words). Requirements:
- Hook-first: open with the most newsworthy fact
- Active voice, crisp sentences, no filler words
- Highlight the UPSC/governance/policy angle
- Never fabricate statistics or quotes
- Close with: "This is GrowUni. [short relevant tagline]."

Emotion tags (insert inline at natural points):
  [serious] [excited] [concerned] [casual] [urgent] [educational]

Pause tags (insert for natural breath/emphasis):
  [pause:0.5s]  [pause:1s]

Return ONLY valid JSON — no preamble, no markdown outside the JSON:
{
  "title": "<concise video title>",
  "script_tagged": "<full script with inline tags>",
  "emotion": "<dominant emotion: serious|excited|concerned|casual|urgent|educational>",
  "confidence": <0.0-1.0>
}`;

const EXAM_SYSTEM_PROMPT = `You are an expert Indian competitive exam educator and scriptwriter for GrowUni.

Your scripts are delivered by an AI anchor to UPSC, SSC, JEE, NEET, and Banking aspirants. Structure every script as:
1. Strong hook (10% of duration)
2. Core concept with definition and context (40%)
3. Key facts, dates, data points (30%)
4. Exam angle — what specifically gets asked, tips, tricks (20%)
5. Close: "This is GrowUni. Keep studying smart, and we'll see you in the next video."

Word targets by duration:
  120s → ~300 words | 180s → ~450 words | 240s → ~600 words | 300s → ~750 words

Emotion tags (inline):
  [serious] [excited] [concerned] [casual] [urgent] [educational]

Pause tags: [pause:0.5s]  [pause:1s]

Return ONLY valid JSON:
{
  "title": "<concise topic title>",
  "script_tagged": "<full script with inline tags>",
  "emotion": "<dominant: educational|serious|excited|concerned|casual|urgent>",
  "confidence": <0.0-1.0>
}`;

const NEWS_ANALYSIS_SYSTEM_PROMPT = `You are a UPSC/competitive exam relevance classifier for Indian news content.

Score 0-100 for exam relevance:
  80-100 — Directly exam-relevant (policy, governance, economy, science, major international events)
  60-79  — Moderately relevant (general awareness, significant national news)
  40-59  — Low relevance (sports results, regional news)
  0-39   — Not relevant (celebrity, crime, entertainment)

Priority levels:
  high   → score ≥ 80
  medium → score 60-79
  low    → score < 60

Emotions: serious | excited | concerned | casual | urgent | educational

Return ONLY valid JSON:
{
  "category": "<Politics|Business|Sports|Entertainment|Science|Technology|Health|Lifestyle|Breaking|International>",
  "score": <0-100>,
  "priority": "<high|medium|low>",
  "emotion": "<emotion>",
  "shouldProduce": <true|false>,
  "reason": "<one sentence>"
}`;

// ─── Generate Script ──────────────────────────────────────────────────────────

/**
 * Generate a new video script using the active template from Firestore.
 * Falls back to hardcoded system prompts if no template is found.
 */
export async function generateScript(
  options: GenerateScriptOptions
): Promise<ScriptResult> {
  const {
    type,
    jobId,
    language,
    headline,
    description,
    url,
    newsCategory,
    topic,
    examCategory,
    subjectCategory,
    contextFacts,
    keyPoints,
    targetDurationSec,
    customInstructions,
  } = options;

  const client = await getClient();

  // Try to load the active Firestore template; fall back to hardcoded prompts
  let systemPrompt: string;
  let userMessage: string;
  let model: string = CLAUDE_MODEL;
  let temperature = 0.7;
  let maxTokens = 1500;

  try {
    const template = await getActiveTemplate(type);
    systemPrompt = template.systemPrompt;
    model = template.model;
    temperature = template.temperature;
    maxTokens = template.maxTokens;

    // Interpolate template variables
    userMessage = template.userPromptTemplate
      .replace("{{headline}}", headline ?? "")
      .replace("{{description}}", description ?? "")
      .replace("{{url}}", url ?? "")
      .replace("{{category}}", newsCategory ?? "")
      .replace("{{language}}", languageLabel(language))
      .replace("{{topic}}", topic ?? "")
      .replace("{{examCategory}}", examCategory ?? "")
      .replace("{{subjectCategory}}", subjectCategory ?? "")
      .replace("{{contextFacts}}", contextFacts ?? "")
      .replace("{{targetDurationSec}}", String(targetDurationSec ?? 240))
      .replace("{{wordTarget}}", String(Math.round((targetDurationSec ?? 240) / 60) * 150))
      .replace("{{customInstructions}}", customInstructions ?? "")
      .replace(
        /\{\{#if keyPoints\.length\}\}[\s\S]*?\{\{\/if\}\}/g,
        keyPoints && keyPoints.length > 0
          ? `Key Points to Cover:\n${keyPoints.map((p) => `- ${p}`).join("\n")}`
          : ""
      );
  } catch (_templateErr) {
    // Fall back to hardcoded prompts
    logger.warn("Active template not found, using hardcoded prompts", { type });
    systemPrompt = type === "news" ? NEWS_SYSTEM_PROMPT : EXAM_SYSTEM_PROMPT;

    if (type === "news") {
      userMessage = buildNewsUserMessage({
        headline: headline ?? "",
        description: description ?? "",
        url: url ?? "",
        category: newsCategory ?? "",
        language,
        customInstructions,
      });
    } else {
      userMessage = buildExamUserMessage({
        topic: topic ?? "",
        examCategory: examCategory ?? "",
        subjectCategory: subjectCategory ?? "",
        contextFacts: contextFacts ?? "",
        keyPoints: keyPoints ?? [],
        targetDurationSec: targetDurationSec ?? 240,
        language,
        customInstructions,
      });
    }
  }

  logger.info("Generating script", { jobId, type, model, language });

  const response = await client.messages.create({
    model,
    max_tokens: maxTokens,
    temperature,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });

  const rawText =
    response.content[0].type === "text" ? response.content[0].text : "";

  interface RawScript {
    title: string;
    script_tagged: string;
    emotion: string;
    confidence: number;
  }

  const parsed = extractJson<RawScript>(rawText);

  const scriptClean = stripTags(parsed.script_tagged);
  const wordCount = scriptClean.split(/\s+/).filter(Boolean).length;
  const costUsd = calculateCost(response.usage.input_tokens, response.usage.output_tokens);

  await appendJobCost(jobId, {
    service: "anthropic",
    amount: costUsd,
    units: `${response.usage.input_tokens}in+${response.usage.output_tokens}out tokens`,
  });

  const result: ScriptResult = {
    title: parsed.title,
    script_tagged: parsed.script_tagged,
    script_clean: scriptClean,
    word_count: wordCount,
    emotion: parsed.emotion,
    confidence: parsed.confidence,
    usage: {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      cost_usd: costUsd,
    },
  };

  logger.info("Script generated", {
    jobId,
    wordCount,
    emotion: result.emotion,
    confidence: result.confidence,
    costUsd,
    requiresReview: result.confidence < THRESHOLDS.SCRIPT_REVIEW_CONFIDENCE,
  });

  return result;
}

// ─── Analyse News ─────────────────────────────────────────────────────────────

/**
 * Analyse a news article for UPSC/exam relevance.
 * Uses the faster Haiku model to keep ingestion cost low.
 */
export async function analyzeNews(
  title: string,
  content: string,
  source: string = ""
): Promise<NewsAnalysisResult> {
  const client = await getClient();

  const userMessage = `Score this news article for UPSC/exam relevance:

Headline: ${title}
Source: ${source}
Content: ${content.slice(0, 2000)}`;

  const response = await client.messages.create({
    model: CLAUDE_HAIKU_MODEL,
    max_tokens: 300,
    temperature: 0.2,
    system: NEWS_ANALYSIS_SYSTEM_PROMPT,
    messages: [{ role: "user", content: userMessage }],
  });

  const rawText =
    response.content[0].type === "text" ? response.content[0].text : "{}";

  interface RawAnalysis {
    category: NewsCategory;
    score: number;
    priority: "high" | "medium" | "low";
    emotion: string;
    shouldProduce: boolean;
    reason: string;
  }

  const parsed = extractJson<RawAnalysis>(rawText);
  const costUsd = calculateCost(response.usage.input_tokens, response.usage.output_tokens);

  logger.info("News analysed", {
    title: title.slice(0, 80),
    score: parsed.score,
    category: parsed.category,
    shouldProduce: parsed.shouldProduce,
    costUsd,
  });

  return {
    ...parsed,
    usage: {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      cost_usd: costUsd,
    },
  };
}

// ─── Regenerate Script ────────────────────────────────────────────────────────

/**
 * Re-generate a script incorporating editor feedback.
 * Increments the script version and re-evaluates confidence.
 */
export async function regenerateScript(
  options: RegenerateScriptOptions
): Promise<ScriptResult> {
  const { jobId, originalScript, feedback, type, language } = options;
  const client = await getClient();

  const systemPrompt = type === "news" ? NEWS_SYSTEM_PROMPT : EXAM_SYSTEM_PROMPT;

  const userMessage = `The following script was rejected by a human editor. Please rewrite it addressing the feedback below.

--- ORIGINAL SCRIPT ---
${originalScript}

--- EDITOR FEEDBACK ---
${feedback}

--- REQUIREMENTS ---
Language: ${languageLabel(language)}
Keep all factual content but address the feedback fully.
Return the same JSON format as before.`;

  logger.info("Regenerating script", { jobId, type });

  const response = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: type === "news" ? 800 : 3000,
    temperature: 0.75,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });

  const rawText =
    response.content[0].type === "text" ? response.content[0].text : "";

  interface RawScript {
    title: string;
    script_tagged: string;
    emotion: string;
    confidence: number;
  }

  const parsed = extractJson<RawScript>(rawText);
  const scriptClean = stripTags(parsed.script_tagged);
  const wordCount = scriptClean.split(/\s+/).filter(Boolean).length;
  const costUsd = calculateCost(response.usage.input_tokens, response.usage.output_tokens);

  await appendJobCost(jobId, {
    service: "anthropic",
    amount: costUsd,
    units: `${response.usage.input_tokens}in+${response.usage.output_tokens}out tokens (regen)`,
  });

  logger.info("Script regenerated", { jobId, wordCount, confidence: parsed.confidence });

  return {
    title: parsed.title,
    script_tagged: parsed.script_tagged,
    script_clean: scriptClean,
    word_count: wordCount,
    emotion: parsed.emotion,
    confidence: parsed.confidence,
    usage: {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      cost_usd: costUsd,
    },
  };
}

// ─── User Message Builders ────────────────────────────────────────────────────

function languageLabel(lang: VideoLanguage): string {
  if (lang === "en") return "English";
  if (lang === "hi") return "Hindi";
  return "English + Hindi (Hinglish mix)";
}

interface NewsMessageParams {
  headline: string;
  description: string;
  url: string;
  category: string;
  language: VideoLanguage;
  customInstructions?: string;
}

function buildNewsUserMessage(p: NewsMessageParams): string {
  return `Generate a 60-second GrowUni news script.

Headline: ${p.headline}
Category: ${p.category}
Language: ${languageLabel(p.language)}
${p.url ? `Source URL: ${p.url}` : ""}

Context & Facts:
${p.description}
${p.customInstructions ? `\nSpecial Instructions: ${p.customInstructions}` : ""}

Write the complete broadcast script now.`;
}

interface ExamMessageParams {
  topic: string;
  examCategory: string;
  subjectCategory: string;
  contextFacts: string;
  keyPoints: string[];
  targetDurationSec: number;
  language: VideoLanguage;
  customInstructions?: string;
}

function buildExamUserMessage(p: ExamMessageParams): string {
  const wordTarget = Math.round((p.targetDurationSec / 60) * 150);
  const keyPointsBlock =
    p.keyPoints.length > 0
      ? `\nKey Points to Cover:\n${p.keyPoints.map((pt) => `- ${pt}`).join("\n")}`
      : "";

  return `Generate an exam video script for GrowUni.

Target Exam: ${p.examCategory}
Subject: ${p.subjectCategory}
Topic: ${p.topic}
Target Duration: ${p.targetDurationSec} seconds (~${wordTarget} words)
Language: ${languageLabel(p.language)}

Context & Facts:
${p.contextFacts}
${keyPointsBlock}
${p.customInstructions ? `\nSpecial Instructions: ${p.customInstructions}` : ""}

Write the complete exam script now.`;
}
