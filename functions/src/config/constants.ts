/**
 * GrowUni Video Studio — Global Constants
 *
 * Single source of truth for API endpoints, cost rates, and enumerations
 * used across all pipeline services.
 */

// ─── API Endpoints ────────────────────────────────────────────────────────────

export const ENDPOINTS = {
  ELEVENLABS: {
    BASE: "https://api.elevenlabs.io/v1",
    TTS: (voiceId: string) => `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
    VOICES: "https://api.elevenlabs.io/v1/voices",
  },
  HEYGEN: {
    BASE: "https://api.heygen.com",
    VIDEO_GENERATE: "https://api.heygen.com/v2/video/generate",
    VIDEO_STATUS: (jobId: string) => `https://api.heygen.com/v1/video_status.get?video_id=${jobId}`,
    AVATARS: "https://api.heygen.com/v2/avatars",
  },
  SYNCLABS: {
    BASE: "https://api.sync.so/v2",
    LIPSYNC: "https://api.sync.so/v2/generate",
    STATUS: (jobId: string) => `https://api.sync.so/v2/generate/${jobId}`,
  },
  RASK: {
    BASE: "https://api.rask.ai/v1",
    TRANSLATE: "https://api.rask.ai/v1/task",
    STATUS: (taskId: string) => `https://api.rask.ai/v1/task/${taskId}`,
  },
  NEWSAPI: {
    TOP_HEADLINES: "https://newsapi.org/v2/top-headlines",
    EVERYTHING: "https://newsapi.org/v2/everything",
  },
} as const;

// ─── Cost Rates (USD per unit) ────────────────────────────────────────────────

export const COST_RATES = {
  /** ElevenLabs Scale plan: ~$330/month for 2M chars = $0.000165/char */
  ELEVENLABS_PER_CHAR: 0.000165,

  /** HeyGen Enterprise: ~$750/month ÷ ~250 videos ÷ avg 4 min = $0.75/min */
  HEYGEN_PER_MINUTE: 0.75,

  /** Sync Labs Pro: $100/month ÷ ~280 videos = $0.36/video (flat) */
  SYNCLABS_PER_VIDEO: 0.36,

  /** Rask.ai Business: $140/month ÷ ~80 dubs = $1.75/dub */
  RASK_PER_MINUTE: 0.35,

  /** Anthropic claude-sonnet-4-20250514: $3 per 1M input tokens */
  CLAUDE_INPUT_PER_TOKEN: 0.000003,

  /** Anthropic claude-sonnet-4-20250514: $15 per 1M output tokens */
  CLAUDE_OUTPUT_PER_TOKEN: 0.000015,

  /** AWS S3: $0.023/GB storage + $0.09/GB egress — estimated per video */
  S3_PER_GB_STORAGE: 0.023,
  S3_PER_GB_EGRESS: 0.09,
} as const;

// ─── Claude Model ─────────────────────────────────────────────────────────────

export const CLAUDE_MODEL = "claude-sonnet-4-20250514";
export const CLAUDE_HAIKU_MODEL = "claude-haiku-4-5-20251001";

// ─── ElevenLabs ───────────────────────────────────────────────────────────────

export const ELEVENLABS_MODEL = "eleven_multilingual_v2";

export const DEFAULT_VOICE_SETTINGS = {
  stability: 0.60,
  similarity_boost: 0.75,
  style: 0.40,
  use_speaker_boost: true,
} as const;

// ─── S3 Path Prefixes ─────────────────────────────────────────────────────────

export const S3_PATHS = {
  AUDIO: "audio",
  RAW_VIDEO: "raw",
  ENHANCED_VIDEO: "enhanced",
  FINAL_VIDEO: "final",
  THUMBNAILS: "thumbnails",
  EXPORTS: "exports",
} as const;

// ─── Job Status Enum ──────────────────────────────────────────────────────────

export const JOB_STATUS = {
  CREATED: "CREATED",
  SCRIPT_GENERATING: "SCRIPT_GENERATING",
  SCRIPT_REVIEW_REQUIRED: "SCRIPT_REVIEW_REQUIRED",
  SCRIPT_APPROVED: "SCRIPT_APPROVED",
  TTS_PENDING: "TTS_PENDING",
  TTS_DONE: "TTS_DONE",
  HEYGEN_RENDERING: "HEYGEN_RENDERING",
  HEYGEN_DONE: "HEYGEN_DONE",
  LIPSYNC_PENDING: "LIPSYNC_PENDING",
  LIPSYNC_DONE: "LIPSYNC_DONE",
  POSTPROCESSING: "POSTPROCESSING",
  POST_DONE: "POST_DONE",
  QC_PENDING: "QC_PENDING",
  QC_APPROVED: "QC_APPROVED",
  MANUAL_EDIT_PENDING: "MANUAL_EDIT_PENDING",
  MANUAL_EDIT_DONE: "MANUAL_EDIT_DONE",
  DUBBING_PENDING: "DUBBING_PENDING",
  DUBBING_DONE: "DUBBING_DONE",
  READY_TO_DOWNLOAD: "READY_TO_DOWNLOAD",
  PUBLISHED: "PUBLISHED",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
} as const;

export type JobStatus = (typeof JOB_STATUS)[keyof typeof JOB_STATUS];

// ─── News Queue Status ────────────────────────────────────────────────────────

export const NEWS_STATUS = {
  PENDING_ANALYSIS: "PENDING_ANALYSIS",
  ANALYSIS_DONE: "ANALYSIS_DONE",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  PRODUCED: "PRODUCED",
} as const;

export type NewsQueueStatus = (typeof NEWS_STATUS)[keyof typeof NEWS_STATUS];

// ─── Emotion Tags ─────────────────────────────────────────────────────────────

export const EMOTION_TAGS = [
  "[serious]",
  "[excited]",
  "[concerned]",
  "[casual]",
  "[urgent]",
  "[educational]",
] as const;

export type EmotionTag = (typeof EMOTION_TAGS)[number];

// ─── Exam Categories ──────────────────────────────────────────────────────────

export const EXAM_CATEGORIES = [
  "UPSC",
  "SSC",
  "Banking",
  "JEE",
  "NEET",
  "Other",
] as const;

export type ExamCategory = (typeof EXAM_CATEGORIES)[number];

// ─── News Categories ──────────────────────────────────────────────────────────

export const NEWS_CATEGORIES = [
  "Politics",
  "Business",
  "Sports",
  "Entertainment",
  "Science",
  "Technology",
  "Health",
  "Lifestyle",
  "Breaking",
  "International",
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

// ─── Video Languages ──────────────────────────────────────────────────────────

export const VIDEO_LANGUAGES = ["en", "hi", "both"] as const;
export type VideoLanguage = (typeof VIDEO_LANGUAGES)[number];

// ─── Pipeline Thresholds ──────────────────────────────────────────────────────

export const THRESHOLDS = {
  /** News items below this score are auto-rejected by the analyser */
  NEWS_MIN_SCORE: 50,

  /** News items above this score can be auto-approved (if feature enabled) */
  NEWS_AUTO_APPROVE_SCORE: 85,

  /** Script confidence below this requires human review */
  SCRIPT_REVIEW_CONFIDENCE: 0.80,

  /** Max retries for any pipeline stage before marking FAILED */
  MAX_STAGE_RETRIES: 3,

  /** Cloud Tasks polling intervals (seconds) — exponential backoff */
  POLL_INTERVALS_SEC: [30, 120, 300, 600, 1200],
} as const;

// ─── Request Timeouts (ms) ───────────────────────────────────────────────────

export const TIMEOUTS = {
  CLAUDE: 90_000,
  ELEVENLABS: 120_000,
  HEYGEN_SUBMIT: 30_000,
  SYNCLABS_SUBMIT: 30_000,
  S3_UPLOAD: 180_000,
  HEYGEN_DOWNLOAD: 120_000,
} as const;

// ─── HeyGen Aspect Ratios ─────────────────────────────────────────────────────

export const HEYGEN_ASPECT_RATIOS = {
  PORTRAIT: "9:16",
  LANDSCAPE: "16:9",
  SQUARE: "1:1",
} as const;

// ─── Sync Labs Models ─────────────────────────────────────────────────────────

export const SYNCLABS_MODEL = "wav2lip++" as const;
