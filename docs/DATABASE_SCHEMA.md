# Database Schema — GrowUni Video Studio

Complete Firestore schema for all collections, including TypeScript interfaces, field descriptions, indexes, and security rules.

---

## Collections Overview

| Collection | Purpose | Estimated Volume |
|-----------|---------|-----------------|
| `jobs` | Every video production job | ~3,000/month |
| `news_queue` | Auto-fetched news items awaiting approval | ~500/day |
| `avatars` | AI anchor profiles and voice configs | 5–20 total |
| `templates` | Claude prompt templates per video type | 10–30 total |
| `settings` | Global studio configuration | 1 document |
| `analytics` | Per-job cost and performance metrics | ~3,000/month |
| `admin_users` | Authorized dashboard users | <20 total |

---

## Collection: `jobs`

The central collection. One document per video production run, from creation to download.

**Path:** `jobs/{jobId}`

```typescript
// ── Enums ─────────────────────────────────────────────────────────────────

type JobStatus =
  // News pipeline pre-production
  | 'NEWS_FETCHED'          // Raw news item, analysis not started
  | 'ANALYSIS_PENDING'      // Claude analyzing news item
  | 'ANALYSIS_DONE'         // Analysis complete, awaiting routing
  | 'PENDING_NEWS_REVIEW'   // Low score / manual review required
  | 'NEWS_REJECTED'         // Admin rejected the news item

  // Common pipeline
  | 'SCRIPT_PENDING'        // Claude generating script
  | 'SCRIPT_DONE'           // Script generated
  | 'SCRIPT_REVIEW_REQUIRED'// Confidence below threshold — admin must review
  | 'SCRIPT_APPROVED'       // Script approved, ready for voice

  | 'VOICE_PENDING'         // ElevenLabs job submitted
  | 'VOICE_DONE'            // Audio uploaded to S3

  | 'AVATAR_PENDING'        // HeyGen job submitted (async)
  | 'AVATAR_DONE'           // HeyGen render complete, raw video in S3

  | 'LIPSYNC_PENDING'       // Sync Labs job submitted
  | 'LIPSYNC_DONE'          // Lip-synced video in S3

  | 'POST_PENDING'          // Cloud Run job submitted
  | 'POST_DONE'             // Final video + thumbnail in S3

  | 'DUBBING_PENDING'       // Rask.ai dubbing submitted (optional)
  | 'DUBBING_DONE'          // Hindi dub in S3

  | 'QC_PENDING'            // Awaiting admin QC review
  | 'QC_REJECTED'           // Admin rejected at QC
  | 'MANUAL_EDIT'           // Sent to manual edit queue

  | 'READY_TO_DOWNLOAD'     // Signed download URL generated
  | 'PUBLISHED'             // Downloaded + manually uploaded to GrowUni
  | 'FAILED';               // Unrecoverable error

type JobType = 'news' | 'exam';

type VideoLanguage = 'en' | 'hi' | 'both';

type ExamCategory = 'UPSC' | 'SSC' | 'Banking' | 'JEE' | 'NEET' | 'Other';

type SubjectCategory =
  | 'History' | 'Polity' | 'Geography' | 'Economy'
  | 'Science' | 'Physics' | 'Chemistry' | 'Biology'
  | 'Math' | 'Current Affairs' | 'Environment' | 'General';

type NewsCategory =
  | 'Politics' | 'Business' | 'Sports' | 'Entertainment'
  | 'Science' | 'Technology' | 'Health' | 'Lifestyle'
  | 'Breaking' | 'International';

type ColorGrade = 'broadcast' | 'cinematic' | 'neutral';

type BackgroundType = 'news_studio_1' | 'news_studio_2' | 'exam_classroom_1' | 'exam_classroom_2' | 'custom';

// ── Main Interface ──────────────────────────────────────────────────────────

interface Job {
  // ── Identity ──────────────────────────────────────────────
  id: string;                       // Auto-generated Firestore document ID
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;                // Firebase Auth UID of creator

  // ── Type & Config ─────────────────────────────────────────
  type: JobType;
  language: VideoLanguage;
  avatarId: string;                 // Reference to avatars/{avatarId}
  templateId?: string;              // Reference to templates/{templateId}

  // ── Status & Error ────────────────────────────────────────
  status: JobStatus;
  failedStage?: string;             // Which stage failed (e.g., 'AVATAR_RENDERING')
  error?: string;                   // Human-readable error message
  retryCount: number;               // Times this job has been retried
  lastRetryAt?: Timestamp;

  // ── News-specific Fields ──────────────────────────────────
  newsSourceId?: string;            // Reference to news_queue/{id} if from auto-fetch
  newsHeadline?: string;            // Original headline
  newsUrl?: string;                 // Source article URL
  newsSource?: string;              // "NewsAPI" | "PTI" | "ANI" | "Google News"
  newsCategory?: NewsCategory;
  newsPublishedAt?: Timestamp;
  newsAnalysis?: NewsAnalysis;      // Claude's analysis output

  // ── Exam-specific Fields ──────────────────────────────────
  topic?: string;                   // "Article 370"
  examCategory?: ExamCategory;
  subjectCategory?: SubjectCategory;
  contextFacts?: string;            // Raw facts/context provided by content team
  keyPoints?: string[];             // ["Point 1", "Point 2", ...]
  customInstructions?: string;      // Optional additional prompt guidance
  targetDurationSec?: number;       // 120 | 180 | 240 | 300 (2-5 min)

  // ── Script ───────────────────────────────────────────────
  script?: string;                  // Generated script with emotion/pause tags
  scriptVersion: number;            // Increments on each regeneration (starts at 1)
  scriptConfidenceScore?: number;   // 0-100, from Claude
  scriptApprovedAt?: Timestamp;
  scriptApprovedBy?: string;        // Firebase Auth UID
  scriptReviewNotes?: string;       // Admin notes on script review

  // ── Production Config ─────────────────────────────────────
  colorGrade: ColorGrade;
  backgroundType: BackgroundType;
  filmGrainIntensity: number;       // 0.01–0.02 (1–2%)
  lowerThirds?: {
    title: string;
    subtitle?: string;
  };

  // ── HeyGen ───────────────────────────────────────────────
  heygenJobId?: string;             // HeyGen's internal video ID
  heygenStatus?: string;            // HeyGen's status string

  // ── Sync Labs ────────────────────────────────────────────
  synclabsJobId?: string;           // Sync Labs' internal job ID
  synclabsPollCount?: number;       // How many times we've polled

  // ── Rask.ai ──────────────────────────────────────────────
  raskJobId?: string;               // Rask.ai internal job ID

  // ── S3 Asset References ───────────────────────────────────
  assets: {
    audioKey?: string;              // jobs/{id}/audio/voice.mp3
    avatarRawKey?: string;          // jobs/{id}/raw/avatar.mp4
    avatarSyncedKey?: string;       // jobs/{id}/enhanced/synced.mp4
    finalVideoKey?: string;         // jobs/{id}/final/output.mp4
    finalVideoHiKey?: string;       // jobs/{id}/final/output_hi.mp4 (Hindi dub)
    thumbnailKey?: string;          // jobs/{id}/thumbnails/thumb.jpg
  };

  // ── QC ───────────────────────────────────────────────────
  qcReviewedBy?: string;            // Firebase Auth UID
  qcReviewedAt?: Timestamp;
  qcChecklistResults?: QCChecklist;
  qcNotes?: string;

  // ── Manual Edit ──────────────────────────────────────────
  manualEditDownloadedAt?: Timestamp;
  manualEditReuploadedAt?: Timestamp;
  manualEditBy?: string;

  // ── Download & Delivery ───────────────────────────────────
  downloadUrl?: string;             // CloudFront signed URL (24hr TTL)
  downloadUrlExpiresAt?: Timestamp;
  thumbnailUrl?: string;            // CloudFront signed URL for thumbnail
  downloadedAt?: Timestamp;
  downloadedBy?: string;
  publishedAt?: Timestamp;          // When marked as "uploaded to GrowUni"
  publishedBy?: string;
}

// ── Sub-types ───────────────────────────────────────────────────────────────

interface NewsAnalysis {
  category: NewsCategory;
  priority: 1 | 2 | 3;             // 1=breaking, 2=important, 3=standard
  emotion: 'serious' | 'excited' | 'concerned' | 'casual' | 'urgent';
  relevanceScore: number;           // 0-100
  shouldProduce: boolean;
  autoApproved: boolean;
  reasoning: string;                // Claude's brief reasoning
}

interface QCChecklist {
  lipSyncAccurate: boolean | null;
  audioQualityClear: boolean | null;
  noVisualArtifacts: boolean | null;
  contentAccurate: boolean | null;
  brandingCorrect: boolean | null;
  durationCorrect: boolean | null;
  overallScore: 1 | 2 | 3 | 4 | 5 | null;
}
```

**Indexes required:**
```
# Composite indexes (create in Firebase Console or firestore.indexes.json)

jobs: status ASC + createdAt DESC      # Production queue, ordered
jobs: type ASC + status ASC + createdAt DESC  # Filtered queue views
jobs: createdBy ASC + createdAt DESC   # Per-user history
jobs: status ASC + updatedAt ASC       # Stale job detection
```

---

## Collection: `news_queue`

Stores every fetched news item before it becomes a job. Auto-expired after 7 days.

**Path:** `news_queue/{newsId}`

```typescript
interface NewsQueueItem {
  id: string;
  fetchedAt: Timestamp;
  expiresAt: Timestamp;             // fetchedAt + 7 days (TTL cleanup)

  // Source
  source: 'NewsAPI' | 'PTI_RSS' | 'ANI_RSS' | 'GoogleNews_RSS' | 'Manual';
  sourceId?: string;                // NewsAPI article ID if applicable

  // Content
  headline: string;
  description?: string;
  content?: string;                 // Full article text if available
  url: string;                      // Canonical URL (used for dedup)
  urlHash: string;                  // SHA-256 of url (for dedup index)
  imageUrl?: string;
  publishedAt: Timestamp;

  // Classification
  status: 'PENDING_ANALYSIS' | 'ANALYSIS_DONE' | 'APPROVED' | 'REJECTED' | 'JOB_CREATED';
  analysis?: NewsAnalysis;

  // Action
  reviewedBy?: string;              // UID of admin who approved/rejected
  reviewedAt?: Timestamp;
  jobId?: string;                   // jobs/{jobId} if job was created
  rejectionReason?: string;
}
```

**Indexes required:**
```
news_queue: status ASC + fetchedAt DESC      # Review feed
news_queue: urlHash ASC                      # Deduplication lookup
news_queue: status ASC + analysis.relevanceScore DESC  # Auto-queue by score
```

---

## Collection: `avatars`

Stores AI anchor profiles — one per on-screen presenter.

**Path:** `avatars/{avatarId}`

```typescript
interface Avatar {
  id: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;

  // Identity
  name: string;                     // Display name: "Priya Sharma"
  description?: string;             // "Female anchor, formal style, Hindi+English"
  isActive: boolean;                // Only active avatars shown in job creation
  isDefault: boolean;               // Pre-selected in new job form

  // HeyGen Config
  heygenAvatarId: string;           // HeyGen's avatar UUID
  heygenAvatarStyle: 'normal' | 'happy' | 'sad';  // HeyGen style param

  // ElevenLabs Config
  elevenlabsVoiceId: string;        // ElevenLabs cloned voice UUID
  elevenlabsModelId: string;        // eleven_multilingual_v2
  voiceSettings: {
    stability: number;              // 0.60 recommended
    similarityBoost: number;        // 0.75 recommended
    style: number;                  // 0.40 recommended
    useSpeakerBoost: boolean;       // true
  };

  // Rask.ai Config (for dubbing)
  raskVoiceId?: string;             // Rask.ai cloned voice for dubbing

  // Language Support
  supportedLanguages: VideoLanguage[];

  // Visual
  thumbnailUrl?: string;            // CloudFront URL to avatar preview image
  previewVideoUrl?: string;         // 10-second sample video

  // Usage Stats (denormalized for dashboard)
  totalJobsCreated: number;
  lastUsedAt?: Timestamp;
}
```

---

## Collection: `templates`

Claude prompt templates for each video type and category. Editable from `/templates` screen.

**Path:** `templates/{templateId}`

```typescript
interface Template {
  id: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  updatedBy: string;                // UID of last editor

  // Identity
  name: string;                     // "UPSC Polity - English"
  description?: string;
  isActive: boolean;
  isDefault: boolean;               // Default for this type+category combo

  // Targeting
  type: JobType;
  examCategory?: ExamCategory;
  subjectCategory?: SubjectCategory;
  newsCategory?: NewsCategory;
  language: VideoLanguage;

  // Prompts
  systemPrompt: string;             // Claude system prompt
  userPromptTemplate: string;       // Handlebars/mustache template with {{variables}}

  // Available template variables:
  // News: {{headline}}, {{description}}, {{category}}, {{emotion}}, {{targetWords}}
  // Exam: {{topic}}, {{contextFacts}}, {{keyPoints}}, {{examCategory}}, {{targetDurationSec}}, {{targetWords}}

  // Quality Config
  model: string;                    // claude-sonnet-4-20250514
  temperature: number;              // 0.7–1.0
  maxTokens: number;                // 1000–4000
  confidenceThreshold: number;      // 0–100, below this = manual review required

  // Emotion Tag Config (which tags are allowed for this template)
  allowedEmotionTags: string[];     // ['serious', 'excited', 'concerned', ...]
  defaultOpeningEmotion: string;    // Emotion tag for first sentence
  defaultClosingEmotion: string;    // Emotion tag for CTA/summary

  // Version
  version: number;                  // Increments on each save
  changeLog?: string;               // What was changed in latest version
}
```

---

## Collection: `settings`

Single document with global studio configuration.

**Path:** `settings/studio`

```typescript
interface StudioSettings {
  // ── News Auto-Processing Rules ─────────────────────────────
  news: {
    fetchEnabled: boolean;          // Toggle news auto-fetch
    fetchIntervalMinutes: number;   // 15 (Cloud Scheduler interval)
    autoApproveThreshold: number;   // Score ≥ this = auto-approve (default: 80)
    autoApproveCategories: NewsCategory[];  // Categories that can be auto-approved
    maxDailyAutoProduced: number;   // Safety cap (default: 50 videos/day)
    sources: {
      newsapiEnabled: boolean;
      ptiRssEnabled: boolean;
      aniRssEnabled: boolean;
      googleNewsEnabled: boolean;
    };
    categories: NewsCategory[];     // Which categories to fetch
  };

  // ── Script Review Rules ────────────────────────────────────
  script: {
    autoApproveThreshold: number;   // Confidence score ≥ this = skip review (default: 85)
    alwaysReviewCategories: NewsCategory[];  // Always manual review these
    defaultLanguage: VideoLanguage;
    defaultColorGrade: ColorGrade;
    defaultBackgroundType: BackgroundType;
  };

  // ── Post-Production Defaults ───────────────────────────────
  postProduction: {
    filmGrainIntensity: number;     // 0.015 default
    audioTargetLufs: number;        // -14 default
    audioTruePeakLimit: number;     // -1 default
    videoCodec: 'h264';
    videoCrf: number;               // 23 default
    videoPreset: 'medium' | 'slow' | 'veryslow';
    resolution: '1920x1080' | '3840x2160';
    ambientAudioDb: number;         // -20 default
    ambientPrerollMs: number;       // 500 default
  };

  // ── Download Settings ─────────────────────────────────────
  download: {
    signedUrlTtlHours: number;      // 24 default
    qcPreviewUrlTtlMinutes: number; // 15 default
    allowBulkDownload: boolean;
  };

  // ── Notifications ─────────────────────────────────────────
  notifications: {
    emailOnJobFailed: boolean;
    emailOnQCReady: boolean;
    emailOnDownloadReady: boolean;
    adminEmails: string[];
  };

  // ── API Health ────────────────────────────────────────────
  apiHealth: {
    lastCheckedAt: Timestamp;
    anthropic: 'ok' | 'error' | 'unknown';
    elevenlabs: 'ok' | 'error' | 'unknown';
    heygen: 'ok' | 'error' | 'unknown';
    synclabs: 'ok' | 'error' | 'unknown';
    rask: 'ok' | 'error' | 'unknown';
    newsapi: 'ok' | 'error' | 'unknown';
  };

  updatedAt: Timestamp;
  updatedBy: string;
}
```

---

## Collection: `analytics`

One document per completed job. Used for cost tracking, performance monitoring, and reporting.

**Path:** `analytics/{jobId}`

```typescript
interface JobAnalytics {
  jobId: string;                    // Same as jobs/{jobId}
  createdAt: Timestamp;
  completedAt?: Timestamp;
  type: JobType;
  language: VideoLanguage;
  status: JobStatus;

  // ── Timing (milliseconds) ─────────────────────────────────
  timing: {
    totalMs?: number;
    scriptGenerationMs?: number;
    voiceSynthesisMs?: number;
    avatarRenderingMs?: number;
    lipSyncMs?: number;
    postProcessingMs?: number;
    dubbingMs?: number;
    scriptReviewWaitMs?: number;    // Time from SCRIPT_DONE to SCRIPT_APPROVED
    qcReviewWaitMs?: number;        // Time from QC_PENDING to decision
  };

  // ── API Usage ─────────────────────────────────────────────
  usage: {
    claude: {
      inputTokens: number;
      outputTokens: number;
      cost: number;                 // USD
    };
    elevenlabs: {
      charactersUsed: number;
      cost: number;
    };
    heygen: {
      durationSeconds: number;
      cost: number;
    };
    synclabs: {
      durationSeconds: number;
      cost: number;
    };
    rask?: {
      durationSeconds: number;
      targetLanguage: string;
      cost: number;
    };
    cloudRun: {
      cpuSeconds: number;
      memoryGbSeconds: number;
      cost: number;
    };
    s3: {
      storageMb: number;
      transferMb: number;
      cost: number;
    };
  };

  // ── Totals ────────────────────────────────────────────────
  totalCostUsd: number;
  totalCostInr: number;             // Converted at time of completion

  // ── Quality Signals ───────────────────────────────────────
  scriptConfidenceScore?: number;
  qcScore?: number;                 // 1-5 from QC checklist
  retryCount: number;
  wasManuallyEdited: boolean;
}
```

**Indexes required:**
```
analytics: createdAt DESC                          # Recency queries
analytics: type ASC + createdAt DESC               # Per-type reports
analytics: status ASC + createdAt DESC             # Success rate reports
```

---

## Collection: `admin_users`

Authorized dashboard users. Managed only via Firebase Admin SDK — never writable from client.

**Path:** `admin_users/{uid}`

```typescript
interface AdminUser {
  uid: string;                      // Firebase Auth UID
  email: string;
  displayName?: string;
  role: 'viewer' | 'editor' | 'admin';
  createdAt: Timestamp;
  createdBy: string;                // UID of admin who added this user
  lastLoginAt?: Timestamp;
  isActive: boolean;

  // Permissions (derived from role, can be overridden)
  permissions: {
    canApproveNews: boolean;
    canApproveScripts: boolean;
    canApproveQC: boolean;
    canDownload: boolean;
    canManageTemplates: boolean;
    canManageAvatars: boolean;
    canManageSettings: boolean;
    canManageUsers: boolean;
  };
}
```

**Role defaults:**

| Permission | viewer | editor | admin |
|-----------|--------|--------|-------|
| canApproveNews | false | true | true |
| canApproveScripts | false | true | true |
| canApproveQC | false | true | true |
| canDownload | true | true | true |
| canManageTemplates | false | true | true |
| canManageAvatars | false | false | true |
| canManageSettings | false | false | true |
| canManageUsers | false | false | true |

---

## Firestore Security Rules

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // ── Helper functions ────────────────────────────────────

    function isAuthenticated() {
      return request.auth != null;
    }

    function isAdmin() {
      return isAuthenticated() &&
        exists(/databases/$(database)/documents/admin_users/$(request.auth.uid)) &&
        get(/databases/$(database)/documents/admin_users/$(request.auth.uid)).data.isActive == true;
    }

    function hasRole(role) {
      return isAdmin() &&
        get(/databases/$(database)/documents/admin_users/$(request.auth.uid)).data.role == role;
    }

    function hasPermission(permission) {
      return isAdmin() &&
        get(/databases/$(database)/documents/admin_users/$(request.auth.uid)).data.permissions[permission] == true;
    }

    // ── jobs ────────────────────────────────────────────────
    match /jobs/{jobId} {
      allow read: if isAdmin();
      // All writes go through Cloud Functions (Admin SDK bypasses rules)
      allow write: if false;
    }

    // ── news_queue ──────────────────────────────────────────
    match /news_queue/{newsId} {
      allow read: if isAdmin();
      allow write: if false;
    }

    // ── avatars ─────────────────────────────────────────────
    match /avatars/{avatarId} {
      allow read: if isAdmin();
      allow write: if hasPermission('canManageAvatars');
    }

    // ── templates ───────────────────────────────────────────
    match /templates/{templateId} {
      allow read: if isAdmin();
      allow write: if hasPermission('canManageTemplates');
    }

    // ── settings ────────────────────────────────────────────
    match /settings/{doc} {
      allow read: if isAdmin();
      allow write: if hasPermission('canManageSettings');
    }

    // ── analytics ───────────────────────────────────────────
    match /analytics/{jobId} {
      allow read: if isAdmin();
      allow write: if false;
    }

    // ── admin_users ─────────────────────────────────────────
    match /admin_users/{uid} {
      // Users can read their own doc (for permission checks)
      allow read: if request.auth.uid == uid || hasPermission('canManageUsers');
      allow write: if hasPermission('canManageUsers');
    }

    // ── Deny everything else ────────────────────────────────
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

---

## Firestore Indexes (`firestore.indexes.json`)

```json
{
  "indexes": [
    {
      "collectionGroup": "jobs",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "jobs",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "type", "order": "ASCENDING" },
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "jobs",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "createdBy", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "news_queue",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "fetchedAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "news_queue",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "urlHash", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "analytics",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "type", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}
```
