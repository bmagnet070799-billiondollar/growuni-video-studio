// =============================================================================
// GrowUni Video Studio — TypeScript Types
// Mirrors Firestore schema and Cloud Functions status constants exactly.
// =============================================================================

import type { Timestamp } from "firebase/firestore";

// ─── Job Status ───────────────────────────────────────────────────────────────
// Must match JOB_STATUS constants in functions/src/config/constants.ts

export type JobStatus =
  | "CREATED"
  | "SCRIPT_GENERATING"
  | "SCRIPT_REVIEW_REQUIRED"
  | "SCRIPT_APPROVED"
  | "TTS_PENDING"
  | "TTS_DONE"
  | "HEYGEN_RENDERING"
  | "HEYGEN_DONE"
  | "LIPSYNC_PENDING"
  | "LIPSYNC_DONE"
  | "POSTPROCESSING"
  | "QC_PENDING"
  | "QC_APPROVED"
  | "READY_TO_DOWNLOAD"
  | "PUBLISHED"
  | "FAILED"
  | "CANCELLED"
  | "MANUAL_EDIT_PENDING";

export type JobType = "news" | "exam";

export type VideoLanguage = "en" | "hi" | "both";

export type ExamCategory =
  | "UPSC"
  | "SSC"
  | "Banking"
  | "JEE"
  | "NEET"
  | "Other";

export type SubjectCategory =
  | "History"
  | "Polity"
  | "Geography"
  | "Economy"
  | "Science"
  | "Physics"
  | "Chemistry"
  | "Biology"
  | "Math"
  | "Current Affairs"
  | "Environment"
  | "General";

export type NewsCategory =
  | "Politics"
  | "Business"
  | "Sports"
  | "Entertainment"
  | "Science"
  | "Technology"
  | "Health"
  | "Lifestyle"
  | "Breaking"
  | "International";

export type ColorGrade = "broadcast" | "cinematic" | "neutral";

export type BackgroundType =
  | "news_studio_1"
  | "news_studio_2"
  | "exam_classroom_1"
  | "exam_classroom_2"
  | "custom";

// ─── News Queue ───────────────────────────────────────────────────────────────
// Must match NEWS_STATUS constants in functions/src/config/constants.ts

export type NewsQueueStatus =
  | "PENDING_ANALYSIS"
  | "ANALYSIS_DONE"
  | "APPROVED"
  | "REJECTED"
  | "PRODUCED";

export interface NewsAnalysis {
  category: NewsCategory;
  priority: 1 | 2 | 3;
  emotion: "serious" | "excited" | "concerned" | "casual" | "urgent";
  relevanceScore: number;
  shouldProduce: boolean;
  autoApproved: boolean;
  reasoning: string;
}

export interface NewsQueueItem {
  id: string;
  fetchedAt: Timestamp;
  expiresAt?: Timestamp;
  source: string;
  sourceId?: string;
  headline: string;
  description?: string;
  content?: string;
  url: string;
  urlHash: string;
  imageUrl?: string;
  publishedAt?: Timestamp;
  status: NewsQueueStatus;
  analysis?: NewsAnalysis;
  category?: string;
  score?: number;
  reviewedBy?: string;
  reviewedAt?: Timestamp;
  jobId?: string;
  rejectionReason?: string;
  [key: string]: unknown;
}

// ─── Job ─────────────────────────────────────────────────────────────────────

export interface QCChecklist {
  lipSyncAccurate: boolean | null;
  audioQualityClear: boolean | null;
  noVisualArtifacts: boolean | null;
  contentAccurate: boolean | null;
  brandingCorrect: boolean | null;
  durationCorrect: boolean | null;
  overallScore: 1 | 2 | 3 | 4 | 5 | null;
}

export interface JobAssets {
  audioS3Key?: string;
  rawVideoS3Key?: string;
  enhancedVideoS3Key?: string;
  finalVideoS3Key?: string;
  thumbnailS3Key?: string;
}

export interface Job {
  id: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy?: string;

  // Type & Config
  type: JobType;
  language: VideoLanguage;
  avatarId: string;
  title?: string;

  // Status
  status: JobStatus;
  failedStage?: string;
  errorMessage?: string;
  retryCount: number;

  // News-specific
  newsId?: string;
  headline?: string;
  description?: string;
  url?: string;
  newsCategory?: string;

  // Exam-specific
  topic?: string;
  examCategory?: ExamCategory;
  subjectCategory?: SubjectCategory;
  contextFacts?: string;
  keyPoints?: string[];
  customInstructions?: string;
  targetDurationSec?: number;

  // Script
  script?: string;
  scriptTagged?: string;
  scriptVersion: number;
  scriptConfidence?: number;
  scriptEmotion?: string;
  wordCount?: number;
  scriptApprovedAt?: Timestamp;
  scriptApprovedBy?: string;
  humanEdited?: boolean;

  // Production config
  colorGrade?: ColorGrade;
  backgroundType?: BackgroundType;

  // External job IDs
  heygenJobId?: string;
  synclabsJobId?: string;
  raskJobId?: string;

  // Assets (S3 keys)
  assets: JobAssets;

  // QC
  qcReviewedBy?: string;
  qcReviewedAt?: Timestamp;
  qcChecklistResults?: QCChecklist;
  qcNotes?: string;

  // Download & delivery
  downloadUrl?: string;
  downloadUrlExpiresAt?: Timestamp;
  thumbnailUrl?: string;
  downloadedAt?: Timestamp;
  publishedAt?: Timestamp;
  publishedBy?: string;

  // Cancellation
  cancelledBy?: string;
  cancelledAt?: string;
  cancellationReason?: string;

  [key: string]: unknown;
}

// ─── Avatar ───────────────────────────────────────────────────────────────────

export interface VoiceSettings {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
}

export interface Avatar {
  id: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  name: string;
  description?: string;
  gender?: "male" | "female";
  isActive: boolean;
  isDefault?: boolean;
  heygenAvatarId: string;
  elevenlabsVoiceId: string;
  elevenlabsModelId?: string;
  voiceSettings: VoiceSettings;
  raskVoiceId?: string;
  language?: string[];
  supportedLanguages?: VideoLanguage[];
  thumbnailUrl?: string;
  previewVideoUrl?: string;
  totalJobsCreated?: number;
  lastUsedAt?: Timestamp;
}

// ─── Template ─────────────────────────────────────────────────────────────────

export interface Template {
  id: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  updatedBy?: string;
  name: string;
  description?: string;
  isActive: boolean;
  isDefault?: boolean;
  type: JobType;
  examCategory?: ExamCategory;
  newsCategory?: NewsCategory;
  language?: VideoLanguage;
  systemPrompt: string;
  userPromptTemplate: string;
  model: string;
  temperature: number;
  maxTokens: number;
  confidenceThreshold?: number;
  version?: number;
  changeLog?: string;
}

// ─── Studio Settings ──────────────────────────────────────────────────────────

export interface StudioSettings {
  apiKeys: {
    anthropic: string;
    elevenlabs: string;
    heygen: string;
    heygenWebhookSecret: string;
    synclabs: string;
    rask: string;
    newsapi: string;
  };
  aws: {
    accessKeyId: string;
    secretAccessKey: string;
    region: string;
    bucket: string;
  };
  cloudfront: {
    distributionDomain: string;
    keyPairId?: string;
    privateKey?: string;
  };
  cloudRun: {
    url: string;
    apiKey: string;
  };
  newsIngestion: {
    intervalMin: number;
    minScore: number;
    autoApproveAbove: number;
    autoApproveEnabled: boolean;
    maxItemsPerRun: number;
  };
}

// ─── Admin User ───────────────────────────────────────────────────────────────

export type AdminRole = "viewer" | "editor" | "admin";

export interface AdminUser {
  uid: string;
  email: string;
  displayName?: string;
  role: AdminRole;
  createdAt: Timestamp;
  isActive: boolean;
}

// ─── Analytics ────────────────────────────────────────────────────────────────

export interface DailyAnalytics {
  date: string; // "YYYY-MM-DD"
  videosProduced: number;
  videosFailed: number;
  newsVideos: number;
  examVideos: number;
  totalCostUsd: number;
  anthropicCostUsd: number;
  elevenlabsCostUsd: number;
  heygenCostUsd: number;
  synclabsCostUsd: number;
  cloudRunCostUsd: number;
}

export interface JobCostEntry {
  jobId: string;
  service: string;
  amount: number;
  units: string;
  timestamp: Timestamp;
}

// ─── UI Helpers ───────────────────────────────────────────────────────────────

export interface StatusDisplay {
  label: string;
  variant: "success" | "warning" | "error" | "info" | "default";
}

export const JOB_STATUS_DISPLAY: Record<JobStatus, StatusDisplay> = {
  CREATED:                { label: "Created",          variant: "default"  },
  SCRIPT_GENERATING:      { label: "Scripting",        variant: "warning"  },
  SCRIPT_REVIEW_REQUIRED: { label: "Review Script",    variant: "info"     },
  SCRIPT_APPROVED:        { label: "Script OK",        variant: "success"  },
  TTS_PENDING:            { label: "Generating Voice", variant: "warning"  },
  TTS_DONE:               { label: "Voice Done",       variant: "default"  },
  HEYGEN_RENDERING:       { label: "Rendering Avatar", variant: "warning"  },
  HEYGEN_DONE:            { label: "Avatar Done",      variant: "default"  },
  LIPSYNC_PENDING:        { label: "Lip Sync",         variant: "warning"  },
  LIPSYNC_DONE:           { label: "Lip Sync Done",    variant: "default"  },
  POSTPROCESSING:         { label: "Post-Processing",  variant: "warning"  },
  QC_PENDING:             { label: "QC Review",        variant: "info"     },
  QC_APPROVED:            { label: "QC Approved",      variant: "success"  },
  READY_TO_DOWNLOAD:      { label: "Ready",            variant: "success"  },
  PUBLISHED:              { label: "Published",        variant: "success"  },
  FAILED:                 { label: "Failed",           variant: "error"    },
  CANCELLED:              { label: "Cancelled",        variant: "error"    },
  MANUAL_EDIT_PENDING:    { label: "Manual Edit",      variant: "info"     },
};

// Pipeline stage groups
export const ACTIVE_STATUSES: JobStatus[] = [
  "SCRIPT_GENERATING",
  "TTS_PENDING",
  "TTS_DONE",
  "HEYGEN_RENDERING",
  "HEYGEN_DONE",
  "LIPSYNC_PENDING",
  "LIPSYNC_DONE",
  "POSTPROCESSING",
];

export const REVIEW_STATUSES: JobStatus[] = [
  "SCRIPT_REVIEW_REQUIRED",
  "QC_PENDING",
  "MANUAL_EDIT_PENDING",
];

export const DONE_STATUSES: JobStatus[] = [
  "READY_TO_DOWNLOAD",
  "PUBLISHED",
];

export const FAILED_STATUSES: JobStatus[] = [
  "FAILED",
  "CANCELLED",
];

/** Create job form payload (news type) */
export interface CreateNewsJobPayload {
  type: "news";
  newsHeadline: string;
  newsUrl?: string;
  newsCategory: NewsCategory;
  language: VideoLanguage;
  avatarId: string;
  colorGrade: ColorGrade;
  backgroundType: BackgroundType;
}

/** Create job form payload (exam type) */
export interface CreateExamJobPayload {
  type: "exam";
  topic: string;
  contextFacts: string;
  keyPoints: string[];
  examCategory: ExamCategory;
  subjectCategory: SubjectCategory;
  targetDurationSec: number;
  language: VideoLanguage;
  avatarId: string;
  colorGrade: ColorGrade;
  backgroundType: BackgroundType;
  customInstructions?: string;
}
