# System Architecture — GrowUni Video Studio

## Overview

GrowUni Video Studio is a cloud-native, event-driven pipeline that converts a topic or news article into a broadcast-quality video. The system is built around:

- A **Firestore job state machine** that drives every stage of production
- **Firebase Cloud Functions** as the orchestration layer — calling AI APIs and managing state transitions
- **Google Cloud Run** for CPU/memory-heavy FFmpeg post-processing
- **AWS S3 + CloudFront** as the media store and CDN
- A **Next.js dashboard** as the operator UI with zero business logic

The system is completely standalone — fresh Firebase project, fresh AWS account, no connection to any existing GrowUni infrastructure.

---

## High-Level Architecture Diagram

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                     GROWUNI VIDEO STUDIO — SYSTEM OVERVIEW                  ║
╚══════════════════════════════════════════════════════════════════════════════╝

  ┌─────────────────────────────────────────────────────────────────────────┐
  │                        OPERATOR DASHBOARD                               │
  │              Next.js 14 · TypeScript · Tailwind · shadcn/ui             │
  │                                                                         │
  │  /dashboard  /news/feed  /news/new  /exam/new  /production              │
  │  /scripts    /qc         /manual-edit  /downloads  /settings            │
  └────────────────────────────┬────────────────────────────────────────────┘
                               │ Firebase SDK (Auth + Firestore + HTTPS callable)
                               ▼
  ┌─────────────────────────────────────────────────────────────────────────┐
  │                   FIREBASE CLOUD FUNCTIONS v2                           │
  │                      Node.js 18 · TypeScript                            │
  │                                                                         │
  │  SCHEDULERS              ORCHESTRATION            WEBHOOKS              │
  │  ─────────────           ─────────────────        ───────────           │
  │  ingestNews()            createJob()              onHeyGenWebhook()     │
  │  (every 15 min)          generateScript()         onCloudRunCallback()  │
  │                          synthesizeVoice()                              │
  │                          renderAvatar()           UTILITIES             │
  │                          lipSync()                ───────────           │
  │                          triggerPostProcess()     finalizeJob()         │
  │                          requestDubbing()         generateDownload()    │
  └──────────┬────────────────────────┬──────────────────────┬─────────────┘
             │                        │                      │
             │ Firestore R/W          │ HTTP (authenticated)  │ S3 via AWS SDK
             │ Secret Manager         │                      │
             ▼                        ▼                      ▼
  ┌──────────────────┐    ┌──────────────────────┐   ┌──────────────────────┐
  │    FIRESTORE     │    │  CLOUD RUN           │   │     AWS S3           │
  │  (nam5 multi-   │    │  FFmpeg Service       │   │  (ap-south-1)        │
  │   region)        │    │  Python 3.11          │   │                      │
  │                  │    │  16 GB RAM · 8 vCPU   │   │  /audio/             │
  │  jobs/           │    │                       │   │  /raw/               │
  │  news_queue/     │    │  composite_bg()       │   │  /enhanced/          │
  │  avatars/        │    │  color_grade()        │   │  /final/             │
  │  templates/      │    │  audio_master()       │   │  /thumbnails/        │
  │  settings/       │    │  add_overlays()       │   │  /assets/            │
  │  analytics/      │    │  apply_grain()        │   │                      │
  └──────────────────┘    │  stitch_segments()    │   └──────────┬───────────┘
                           │  render_final()       │              │
                           └──────────────────────┘              │ CloudFront CDN
                                                                  ▼
              ╔═══════════════════════════════════════════════════════════╗
              ║                  EXTERNAL AI SERVICES                     ║
              ╠═══════════════════╦═══════════════════╦═══════════════════╣
              ║   Anthropic       ║    ElevenLabs      ║     HeyGen        ║
              ║   Claude          ║    Voice Clone     ║     Avatar Render  ║
              ║   (script gen)    ║    (TTS + emotion) ║     (4K video)     ║
              ╠═══════════════════╬═══════════════════╬═══════════════════╣
              ║   Sync Labs       ║    Rask.ai         ║     NewsAPI        ║
              ║   Lip Sync v2     ║    Dubbing         ║     + RSS Feeds    ║
              ║   (mandatory)     ║    (Hindi/regional)║     (news ingest)   ║
              ╚═══════════════════╩═══════════════════╩═══════════════════╝
```

---

## Job State Machine

Every video production run is a document in `jobs/{jobId}`. The `status` field is the single source of truth for pipeline progress. Firestore `onUpdate` triggers advance the pipeline automatically.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         NEWS VIDEO STATE MACHINE                         │
└─────────────────────────────────────────────────────────────────────────┘

  NEWS_FETCHED ──► ANALYSIS_PENDING ──► ANALYSIS_DONE
                                              │
                           ┌──────────────────┴──────────────────────┐
                           │ score ≥ 80 + rules match                │ score < 80
                           ▼                                         ▼
                    SCRIPT_PENDING                          PENDING_NEWS_REVIEW
                           │                                         │
                           │                            [HUMAN: approve/reject/edit]
                           │◄────────────────────────────────────────┘
                           │
                    SCRIPT_DONE ──► SCRIPT_REVIEW_REQUIRED
                           │                    │
                           │      [HUMAN: approve/edit/regenerate]
                           │◄───────────────────┘
                           │
                    VOICE_PENDING ──► VOICE_DONE
                           │
                    AVATAR_PENDING ──► AVATAR_DONE      (HeyGen async, webhook)
                           │
                    LIPSYNC_PENDING ──► LIPSYNC_DONE    (Sync Labs async, poll)
                           │
                    POST_PENDING ──► POST_DONE           (Cloud Run, callback)
                           │
                    DUBBING_PENDING ──► DUBBING_DONE     (Rask.ai, optional)
                           │
                    QC_PENDING ──► [HUMAN: approve / reject / send to manual edit]
                           │
                    ┌──────┴────────────────────────────┐
                    │                                   │
              QC_APPROVED                         MANUAL_EDIT
                    │                                   │
                    │                    [HUMAN: download, edit externally, re-upload]
                    │◄──────────────────────────────────┘
                    │
              READY_TO_DOWNLOAD
                    │
              [HUMAN: download MP4 + thumbnail, upload to GrowUni]
                    │
              PUBLISHED ──────────────────────────────────────► FAILED
```

**On any unrecoverable error:** `status → FAILED`, `error` and `failedStage` fields populated.
**Retryable stages:** All stages except `PUBLISHED` and `FAILED` can be re-triggered via the dashboard.

---

## News Ingestion Sub-System

```
┌──────────────────────────────────────────────────────────────┐
│                   NEWS INGESTION (every 15 min)              │
│               Cloud Scheduler → Cloud Function               │
└──────────────────────────────────────────────────────────────┘

  ┌─────────────┐   ┌─────────────┐   ┌─────────────────────┐
  │  NewsAPI    │   │  PTI RSS    │   │  Google News India  │
  │  /top-      │   │  Feed       │   │  RSS                │
  │  headlines  │   │             │   │                     │
  │  ?country=in│   │             │   │                     │
  └──────┬──────┘   └──────┬──────┘   └──────────┬──────────┘
         │                 │                      │
         └─────────────────┴──────────────────────┘
                           │
                           ▼
                  ┌─────────────────┐
                  │  Deduplication  │
                  │  (URL hash in   │
                  │  Firestore)     │
                  └────────┬────────┘
                           │
                           ▼
                  ┌─────────────────┐
                  │ Claude Analysis │
                  │  · category     │
                  │  · priority 1-3 │
                  │  · emotion      │
                  │  · score 0-100  │
                  │  · should_      │
                  │    produce      │
                  └────────┬────────┘
                           │
              ┌────────────┴────────────┐
              │ score ≥ 80              │ score < 80
              │ + auto rules match      │
              ▼                         ▼
    Auto-queue for           news_queue collection
    script generation        (dashboard: /news/feed)
```

**NewsAPI categories fetched:** general, business, sports, entertainment, science, technology, health

**RSS sources:**
- `https://www.ptinews.com/rss/pti_feed.xml`
- `https://www.aninews.in/rss/`
- `https://news.google.com/rss/search?q=india&hl=en-IN&gl=IN&ceid=IN:en`

---

## Component Contracts

### 1. Dashboard — `web/`

**Role:** Operator UI. No business logic — all writes go through Cloud Functions callables.

**Key design rules:**
- All Firestore reads use real-time `onSnapshot` listeners — no polling
- Scripts written via Cloud Functions, not directly from client
- Video preview uses signed CloudFront URLs with 15-min TTL for QC, 24-hr for downloads
- Script editor supports emotion tag toolbar (insert `[serious]`, `[pause:1s]`, etc.)

**Public environment variables:**
```
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID
NEXT_PUBLIC_CLOUDFRONT_DOMAIN
```

---

### 2. Firebase Cloud Functions — `functions/`

**Role:** Orchestration layer. Owns all AI API calls, state transitions, and S3 asset management.

**Function inventory:**

| Function | Trigger | Timeout | What It Does |
|----------|---------|---------|--------------|
| `ingestNews` | Cloud Scheduler (*/15 * * * *) | 540s | Fetch NewsAPI + RSS, deduplicate, store in news_queue |
| `analyzeNews` | Firestore onCreate `news_queue/{id}` | 60s | Claude analysis: score, category, emotion |
| `createJob` | HTTPS callable | 30s | Creates job doc in Firestore, returns jobId |
| `generateScript` | Firestore onUpdate (→SCRIPT_PENDING) | 120s | Claude script with emotion/pause tags |
| `synthesizeVoice` | Firestore onUpdate (→VOICE_PENDING) | 300s | ElevenLabs TTS, upload .mp3 to S3 |
| `renderAvatar` | Firestore onUpdate (→AVATAR_PENDING) | 60s | Submit to HeyGen, return immediately |
| `onHeyGenWebhook` | HTTPS POST (HeyGen callback) | 60s | Download rendered video, upload to S3, advance state |
| `lipSync` | Firestore onUpdate (→LIPSYNC_PENDING) | 60s | Submit to Sync Labs, poll via Cloud Tasks |
| `pollLipSync` | Cloud Tasks (delayed) | 60s | Check Sync Labs status, retry or advance |
| `triggerPostProcess` | Firestore onUpdate (→POST_PENDING) | 60s | POST to Cloud Run with all asset refs |
| `onCloudRunCallback` | HTTPS POST (Cloud Run callback) | 30s | Receive FFmpeg result, update Firestore |
| `requestDubbing` | HTTPS callable (optional) | 60s | Submit to Rask.ai for Hindi dub |
| `finalizeJob` | HTTPS callable | 30s | Generate 24hr CloudFront signed URL |
| `approveScript` | HTTPS callable | 30s | Advance job from SCRIPT_REVIEW → VOICE_PENDING |
| `approveQC` | HTTPS callable | 30s | Advance job from QC_PENDING → READY_TO_DOWNLOAD |
| `rejectJob` | HTTPS callable | 30s | Set status FAILED with reason |
| `resubmitStage` | HTTPS callable | 30s | Retry a failed stage from the dashboard |

**Secrets stored in Firebase Secret Manager:**
```
ANTHROPIC_API_KEY
ELEVENLABS_API_KEY
ELEVENLABS_VOICE_ID
ELEVENLABS_MODEL_ID            # eleven_multilingual_v2
HEYGEN_API_KEY
HEYGEN_AVATAR_ID
HEYGEN_WEBHOOK_SECRET          # for validating HeyGen callbacks
SYNCLABS_API_KEY
RASK_API_KEY
NEWSAPI_KEY
AWS_ACCESS_KEY_ID
AWS_SECRET_ACCESS_KEY
AWS_REGION                     # ap-south-1
S3_BUCKET_NAME                 # growuni-video-studio-assets
CLOUDFRONT_DOMAIN
CLOUDFRONT_KEY_PAIR_ID
CLOUDFRONT_PRIVATE_KEY
CLOUD_RUN_SERVICE_URL
CLOUD_RUN_OIDC_AUDIENCE        # same as service URL
CLOUD_RUN_API_KEY
```

---

### 3. Cloud Run — FFmpeg Service — `cloud-run/`

**Role:** Stateless, CPU-intensive video post-production. Every request is a single job; no shared state.

**Runtime specs:** Python 3.11 · FastAPI · FFmpeg 6 · 16 GB RAM · 8 vCPU · 60 min timeout · min-instances 0

**API Contract:**

```
POST /process
Authorization: Bearer {CLOUD_RUN_API_KEY}
X-Goog-IAP-JWT-Assertion: {OIDC token}    # verified by Cloud Run
Content-Type: application/json

{
  "jobId":              "abc123",
  "type":               "news" | "exam",
  "language":           "en" | "hi" | "both",
  "syncedVideoS3Key":   "jobs/abc123/enhanced/synced.mp4",
  "audioS3Key":         "jobs/abc123/audio/voice.mp3",
  "backgroundType":     "news_studio" | "exam_classroom" | "custom",
  "backgroundS3Key":    "assets/backgrounds/news_loop_1.mp4",
  "colorGrade":         "broadcast" | "cinematic" | "neutral",
  "lowerThirds": {
    "title":    "Budget 2025 Highlights",
    "subtitle": "Key takeaways for UPSC aspirants"
  },
  "filmGrainIntensity": 0.015,             // 0.01–0.02
  "introS3Key":         "assets/intros/news_intro_en.mp4",
  "outroS3Key":         "assets/outros/news_outro_en.mp4",
  "watermarkS3Key":     "assets/brand/watermark.png",
  "outputS3Key":        "jobs/abc123/final/output.mp4",
  "thumbnailS3Key":     "jobs/abc123/thumbnails/thumb.jpg",
  "callbackUrl":        "https://us-central1-growuni-video-studio.cloudfunctions.net/onCloudRunCallback",
  "callbackSecret":     "{CLOUD_RUN_API_KEY}"
}

→ 202 Accepted:
{ "processingId": "proc_xyz789", "estimatedSeconds": 240 }

Callback (POST to callbackUrl when done):
{
  "jobId": "abc123",
  "status": "success" | "failed",
  "outputS3Key": "jobs/abc123/final/output.mp4",
  "thumbnailS3Key": "jobs/abc123/thumbnails/thumb.jpg",
  "durationMs": 218400,
  "error": null
}
```

**FFmpeg Pipeline (ordered):**

```
1.  S3 Download          — pull syncedVideo, audio, background, intro, outro,
                           watermark, LUT file, fonts
2.  composite_bg         — overlay avatar (with alpha/chroma if needed) on
                           motion background loop; sync loop to video length
3.  prepend_ambient      — add 0.5s room-tone before voice starts
4.  color_grade          — apply .cube LUT via ffmpeg lut3d filter
5.  apply_film_grain     — noise overlay texture at 1–2% opacity
6.  burn_watermark       — logo in corner at 70% opacity
7.  add_lower_thirds     — title/subtitle text overlay (custom font, fade in/out)
8.  eye_enhancement      — subtle sharpen + brightness on face region (FFmpeg crop+eq)
9.  audio_master         — EQ (HPF 80Hz, presence +2dB), multiband compression,
                           de-essing (7kHz dynamic), normalize to -14 LUFS,
                           hard limit at -1dBTP, room tone at -20dBFS
10. stitch_segments      — concat: intro (2–3s) + main + outro (3–5s)
11. render_final         — H.264 High Profile CRF 23, AAC 192k stereo,
                           -movflags faststart, scale 1920x1080 (1080p delivery)
12. generate_thumbnail   — extract frame at T=2.5s, crop 1920x1080,
                           compress JPEG quality 92
13. S3 Upload            — output.mp4, thumb.jpg
14. POST callback        — notify Cloud Functions of completion
```

---

### 4. AWS S3 Structure

```
growuni-video-studio-assets/
│
├── jobs/
│   └── {jobId}/
│       ├── audio/
│       │   └── voice.mp3            # ElevenLabs output
│       ├── raw/
│       │   └── avatar.mp4           # HeyGen output (before lip sync)
│       ├── enhanced/
│       │   └── synced.mp4           # Sync Labs output
│       ├── final/
│       │   ├── output.mp4           # Fully post-processed (English)
│       │   └── output_hi.mp4        # Hindi dub (if requested)
│       └── thumbnails/
│           └── thumb.jpg
│
├── assets/
│   ├── backgrounds/
│   │   ├── news_studio_loop_1.mp4
│   │   ├── news_studio_loop_2.mp4
│   │   ├── exam_classroom_loop_1.mp4
│   │   └── exam_classroom_loop_2.mp4
│   ├── luts/
│   │   ├── broadcast.cube
│   │   ├── cinematic.cube
│   │   └── neutral.cube
│   ├── fonts/
│   │   ├── lower_thirds_bold.ttf
│   │   └── lower_thirds_regular.ttf
│   ├── intros/
│   │   ├── news_intro_en.mp4
│   │   ├── news_intro_hi.mp4
│   │   ├── exam_intro_en.mp4
│   │   └── exam_intro_hi.mp4
│   ├── outros/
│   │   ├── news_outro_en.mp4
│   │   ├── exam_outro_en.mp4
│   │   └── outro_generic.mp4
│   └── brand/
│       ├── watermark.png            # transparent PNG, 1920x1080 canvas
│       ├── logo_color.png
│       └── logo_white.png
│
└── tmp/                             # Lifecycle: delete after 24h
    └── {jobId}/                     # In-progress processing artifacts
```

---

## Infrastructure Specifications

### Google Cloud Platform

| Resource | Config |
|----------|--------|
| GCP Project | `growuni-video-studio` |
| Region | `us-central1` (Functions + Cloud Run co-located) |
| Cloud Functions gen | 2nd gen (supports longer timeouts + concurrency) |
| Functions memory | 1 GiB (standard), 2 GiB (voice/avatar polling functions) |
| Functions timeout | 540s for long-running, 60s for webhooks |
| Cloud Run memory | 16 GiB |
| Cloud Run CPU | 8 vCPU |
| Cloud Run timeout | 3600s (1 hr) |
| Cloud Run min instances | 0 (scale to zero) |
| Cloud Run max instances | 10 (for concurrent jobs) |
| Cloud Scheduler | news ingestion every 15 min |
| Cloud Tasks | lip sync polling (delayed retries, exponential backoff) |

### AWS

| Resource | Config |
|----------|--------|
| S3 Bucket | `growuni-video-studio-assets` |
| S3 Region | `ap-south-1` (Mumbai — low-latency from India) |
| S3 Access | Private (all public access blocked) |
| S3 Encryption | SSE-S3 |
| S3 Lifecycle | Delete `tmp/` objects after 24h |
| CloudFront | Distribution in front of S3 |
| CloudFront Origin | S3 bucket (OAC — Origin Access Control) |
| CloudFront Signed URLs | 15 min TTL (QC preview), 24 hr TTL (download) |
| IAM User | `growuni-video-studio-service` (S3 read/write only) |

### Firebase

| Resource | Config |
|----------|--------|
| Project | `growuni-video-studio` |
| Firestore | Native mode, `nam5` multi-region |
| Auth | Email/password, admin whitelist via Firestore rules |
| Functions plan | Blaze (pay-as-you-go) |
| Secret Manager | All API keys (see API_KEYS_REQUIRED.md) |

---

## Security Model

| Layer | Threat | Control |
|-------|--------|---------|
| Dashboard access | Unauthorized logins | Firebase Auth + email whitelist in Firestore rules |
| Firestore data | Unauthenticated reads | Security Rules: `allow read, write: if request.auth != null && isAdmin()` |
| API keys | Key exposure | Firebase Secret Manager — keys never in source or env vars in production |
| S3 assets | Public exposure | Private bucket — no public ACLs — CloudFront signed URLs only |
| Cloud Run endpoint | Direct public calls | IAM: only `growuni-video-studio@appspot.gserviceaccount.com` has `run.invoker` |
| HeyGen webhooks | Spoofed callbacks | Verify `X-HeyGen-Signature` HMAC-SHA256 header |
| Cloud Run callbacks | Spoofed callbacks | Verify `Authorization: Bearer {CLOUD_RUN_API_KEY}` |
| News content | Harmful content auto-queued | All auto-approved content still shows in dashboard; manual override always available |

---

## Scalability Design

| Concern | Solution |
|---------|---------|
| Concurrent jobs | Cloud Run auto-scales up to 10 instances; each FFmpeg job is isolated |
| HeyGen rate limits | Cloud Tasks queue with per-minute rate limiting |
| Sync Labs polling | Cloud Tasks delayed retries, not Cloud Function sleeps (avoids timeout) |
| Firestore at scale | No collection-group queries on hot paths; job ID–indexed reads |
| Dashboard real-time | Firestore `onSnapshot` — no polling, push updates |
| S3 throughput | CloudFront absorbs all download load; no direct S3 reads from dashboard |
| News volume | Deduplication by URL hash prevents duplicate jobs from multiple sources |
| Cost control | Per-job cost tracking in analytics collection; budget alerts in GCP Console |

---

## Monitoring & Observability

| Signal | Tool |
|--------|------|
| Function logs | Google Cloud Logging (structured JSON) |
| Cloud Run logs | Google Cloud Logging |
| Error alerting | Cloud Monitoring — alert on `status=FAILED` log pattern |
| Job metrics | Firestore analytics collection (cost, duration, API latency per stage) |
| API health | Dashboard `/settings` shows last API call status per service |
| Cost tracking | Per-job API cost tracked in `jobs/{id}/cost` sub-collection |
