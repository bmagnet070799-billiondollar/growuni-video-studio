# GrowUni AI Video Studio — MASTER STATUS & NEXT STEPS

> **This is the single source of truth for the entire project.**
> Last updated: 2026-04-13
> Status: Code 100% complete. Awaiting real-world accounts, assets, and deployment.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Complete File Inventory](#2-complete-file-inventory)
3. [What's Pending](#3-whats-pending)
4. [Optimal Order of Execution](#4-optimal-order-of-execution)
5. [All API Accounts — Detailed Reference](#5-all-api-accounts--detailed-reference)
6. [Cost Summary](#6-cost-summary)
7. [10/10 Quality Checklist](#7-1010-quality-checklist)
8. [Quick Reference Commands](#8-quick-reference-commands)
9. [Troubleshooting Guide](#9-troubleshooting-guide)

---

## 1. Project Overview

| Field | Value |
|-------|-------|
| **Project name** | GrowUni AI Video Studio |
| **Purpose** | Generate broadcast-quality AI news and exam videos at scale |
| **Video format** | 9:16 vertical — 1080×1920 (Reels / YouTube Shorts) |
| **Target output** | 100+ videos/day |
| **Integration with GrowUni app** | None — completely isolated. Videos are downloaded and uploaded manually. |
| **GCP project** | `growuni-video-studio` |
| **AWS bucket** | `growuni-video-studio` (ap-south-1 / Mumbai) |
| **Dashboard** | Next.js 14 deployed to Firebase Hosting |

### Pipeline in One Sentence

> A news headline or exam topic enters the system → Claude writes a script with emotion markup → ElevenLabs voices it with a cloned human voice → HeyGen renders a 4K avatar video → Sync Labs perfects the lip sync → Cloud Run runs a 14-step FFmpeg post-production pipeline → the final 1080×1920 video is ready to download in ~20 minutes.

### Architecture Summary

```
Dashboard (Next.js)  →  Firebase Cloud Functions  →  Claude / ElevenLabs / HeyGen / Sync Labs
                                    ↓
                         Cloud Run (FFmpeg Post-Processor)
                                    ↓
                         AWS S3  →  CloudFront CDN  →  Dashboard Download
```

---

## 2. Complete File Inventory

**Total files created: 91**
All code is written and TypeScript-clean (zero `tsc --noEmit` errors).

### 📁 docs/ — 9 files

| File | Purpose |
|------|---------|
| `docs/ARCHITECTURE.md` | Full system architecture, component contracts, security model, infra specs |
| `docs/API_KEYS_REQUIRED.md` | Every API key needed, how to get it, format, where to store it |
| `docs/DATABASE_SCHEMA.md` | Complete Firestore schema — all collections, fields, and types |
| `docs/PIPELINE_FLOW.md` | Stage-by-stage pipeline documentation with inputs, outputs, timing |
| `docs/10_OUT_OF_10_QUALITY.md` | All 7 quality layers — settings, thresholds, QC checklist |
| `docs/AWS_SETUP.md` | Step-by-step S3 + CloudFront setup (OAC, IAM, signed URLs) |
| `docs/ASSET_REQUIREMENTS.md` | Exact specs for every static asset (intros, LUTs, logo, room tone) |
| `docs/DEPLOYMENT_CHECKLIST.md` | Complete deployment guide with commands, verification, monitoring, backups |
| `docs/MASTER_STATUS_AND_NEXT_STEPS.md` | **This file** — single source of truth |

### 📁 functions/src/ — 22 files

**Config (1 file)**

| File | Purpose |
|------|---------|
| `functions/src/config/constants.ts` | Single source of truth for all enums (JobStatus, NewsStatus), API endpoints, cost rates, thresholds, timeouts |

**Services (6 files)**

| File | Purpose |
|------|---------|
| `functions/src/services/claude.ts` | Anthropic Claude API wrapper — script generation (news + exam), news analysis, scoring |
| `functions/src/services/elevenlabs.ts` | ElevenLabs TTS wrapper — voice synthesis with emotion tags, multilingual |
| `functions/src/services/heygen.ts` | HeyGen API wrapper — avatar render submission, status polling |
| `functions/src/services/synclabs.ts` | Sync Labs wrapper — lip sync submission, polling, wav2lip++ model |
| `functions/src/services/s3.ts` | AWS S3 wrapper — presigned URLs, upload, download, CloudFront signed URL generation |
| `functions/src/services/firestore.ts` | Server-side Firestore helpers — job CRUD, status transitions, atomic updates |

**Functions (14 files)**

| File | Purpose |
|------|---------|
| `functions/src/functions/news/fetchNews.ts` | `ingestNews` (scheduler every 15 min), `approveNewsItem`, `rejectNewsItem`, `onNewsApproved` |
| `functions/src/functions/scripts/generateScript.ts` | `onJobCreated`, `createJob`, `createJobFromNews`, `approveScript`, `rejectJob`, `markAsPublished` |
| `functions/src/functions/scripts/regenerateScript.ts` | `regenerateScript`, `pollLipSyncJobs`, `generatePreviewUrl` |
| `functions/src/functions/pipeline/orchestrator.ts` | `onJobStatusChanged` (central state machine router), `resubmitStage` |
| `functions/src/functions/voice/generateVoice.ts` | ElevenLabs TTS — triggered by orchestrator on `TTS_PENDING` |
| `functions/src/functions/avatar/renderAvatar.ts` | HeyGen render submission — triggered on `HEYGEN_RENDERING` |
| `functions/src/functions/lipsync/enhanceLipSync.ts` | Sync Labs submission + Cloud Tasks polling — triggered on `LIPSYNC_PENDING` |
| `functions/src/functions/webhooks/heygenWebhook.ts` | `webhookHeyGen` — receives HeyGen completion callbacks, downloads video, advances state |
| `functions/src/functions/webhooks/synclabsWebhook.ts` | `webhookSyncLabs` — receives Sync Labs callbacks |
| `functions/src/functions/postprocess/triggerPostProcess.ts` | Sends job to Cloud Run with all S3 asset refs |
| `functions/src/functions/postprocess/postProcessComplete.ts` | `webhookCloudRun`, `approveQC`, `sendToManualEdit` |
| `functions/src/functions/publish/publishVideo.ts` | `onJobQCApproved`, `finalizeJob` — generates CloudFront signed download URLs |
| `functions/src/functions/analytics/trackCosts.ts` | Per-job cost tracking → `analytics_daily` Firestore collection |
| `functions/src/index.ts` | Firebase Functions entry point — exports all functions |

### 📁 cloud-run/post-processor/ — 8 files

| File | Purpose |
|------|---------|
| `cloud-run/post-processor/processor.py` | 14-step FFmpeg pipeline: enforce vertical → color grade → grain → audio master → room tone → concat → watermark → thumbnail → upload |
| `cloud-run/post-processor/app.py` | Flask app — `POST /process` (202 + background thread), `GET /health` |
| `cloud-run/post-processor/config.py` | S3 paths, FFmpeg settings, LUT names, asset keys |
| `cloud-run/post-processor/utils.py` | Shared helpers — `get_video_resolution()`, S3 download/upload, retry logic |
| `cloud-run/post-processor/requirements.txt` | Python deps: flask, gunicorn, boto3, requests, Pillow |
| `cloud-run/post-processor/Dockerfile` | python:3.11-slim + ffmpeg + fonts, gunicorn on port 8080 |
| `cloud-run/post-processor/.dockerignore` | Excludes .git, __pycache__, venv, .env, tests |
| `cloud-run/post-processor/deploy.sh` | `gcloud run deploy` — 4 CPU, 8Gi, 60-min timeout, secrets from Secret Manager |

### 📁 web/src/ — 30 files

**App pages (17 files)**

| File | Purpose |
|------|---------|
| `web/src/app/layout.tsx` | Root layout — font, metadata, providers wrapper |
| `web/src/app/page.tsx` | Root redirect → `/dashboard` |
| `web/src/app/globals.css` | Design token CSS variables (dark theme), Tailwind base |
| `web/src/app/login/page.tsx` | Firebase Auth login page — email/password |
| `web/src/app/(dashboard)/layout.tsx` | Dashboard shell — Sidebar + Header |
| `web/src/app/(dashboard)/dashboard/page.tsx` | Overview — live counts, pipeline status, recent jobs |
| `web/src/app/(dashboard)/news/page.tsx` | News feed — AI-scored articles, approve/reject/produce |
| `web/src/app/(dashboard)/news/new/page.tsx` | Manual news article submission form |
| `web/src/app/(dashboard)/production/page.tsx` | Production queue — all jobs with status/filter |
| `web/src/app/(dashboard)/scripts/page.tsx` | Script review — editor with emotion tag toolbar |
| `web/src/app/(dashboard)/qc/page.tsx` | QC review — video preview + checklist |
| `web/src/app/(dashboard)/downloads/page.tsx` | Ready-to-download jobs — CloudFront signed URLs |
| `web/src/app/(dashboard)/avatars/page.tsx` | Avatar management — toggle active, view IDs |
| `web/src/app/(dashboard)/analytics/page.tsx` | Analytics — costs, volume, pipeline health |
| `web/src/app/(dashboard)/exam/page.tsx` | Exam jobs list |
| `web/src/app/(dashboard)/exam/new/page.tsx` | New exam video creation form |
| `web/src/app/(dashboard)/settings/page.tsx` | API key config, news ingestion settings, infrastructure |
| `web/src/app/(dashboard)/templates/page.tsx` | Script template management |

**Components (7 files)**

| File | Purpose |
|------|---------|
| `web/src/components/layout/Sidebar.tsx` | Navigation sidebar with active state |
| `web/src/components/layout/Header.tsx` | Top bar — page title, user info, sign out |
| `web/src/components/providers.tsx` | React Query client + Firebase auth guard |
| `web/src/components/ui/Badge.tsx` | Status badge (success/warning/error/default) with dot variants |
| `web/src/components/ui/Button.tsx` | Button (primary/secondary/danger/ghost) with loading/icon props |
| `web/src/components/ui/Card.tsx` | Card, StatCard, Section, EmptyState layout primitives |
| `web/src/components/ui/Input.tsx` | Input with leftIcon support, Textarea |

**Hooks (4 files)**

| File | Purpose |
|------|---------|
| `web/src/hooks/useJobs.ts` | `useAllJobs`, `useDashboardJobs`, `useReadyJobs`, `useApproveScript`, `useRejectJob`, `useApproveQC`, `useMarkPublished` |
| `web/src/hooks/useNewsQueue.ts` | `useNewsQueue`, `useApproveNewsItem`, `useRejectNewsItem`, `useCreateJobFromNews` |
| `web/src/hooks/useAvatars.ts` | `useAvatars` (React Query), `useToggleAvatarActive` (optimistic update) |
| `web/src/hooks/useAnalytics.ts` | `useAnalytics`, `sumAnalytics`, `useSettings`, `useUpdateSettings` |

**Lib (3 files)**

| File | Purpose |
|------|---------|
| `web/src/lib/firebase.ts` | Firebase app init — exports `auth`, `db`, `functions` |
| `web/src/lib/firestore.ts` | All Firestore reads/writes/subscriptions + Cloud Function callables + `computeDashboardCounts` |
| `web/src/lib/utils.ts` | `timeAgo`, `getStatusDisplay`, `getPipelineProgress`, `cn`, `PIPELINE_STAGES` |

**Types (1 file)**

| File | Purpose |
|------|---------|
| `web/src/types/index.ts` | All TypeScript types — `Job`, `JobStatus`, `NewsQueueItem`, `Avatar`, `Template`, `StudioSettings`, `DailyAnalytics`, status arrays |

### 📁 scripts/ — 4 files

| File | Purpose |
|------|---------|
| `scripts/create-s3-bucket.sh` | Creates growuni-video-studio bucket, sets encryption, CORS, lifecycle, folder structure |
| `scripts/create-iam-user.sh` | Creates `video-studio-service` IAM user with least-privilege S3 policy |
| `scripts/upload-assets.sh` | Uploads static assets to S3 with ffprobe dimension verification |
| `scripts/iam-policy.json` | IAM policy JSON — split statements for bucket-level and object-level access |

### 📁 Root config — 6 files

| File | Purpose |
|------|---------|
| `firebase.json` | Firebase project config — hosting, functions, firestore, emulators |
| `firestore.rules` | Security rules — authenticated admin whitelist only |
| `firestore.indexes.json` | Composite indexes for jobs and news_queue queries |
| `storage.rules` | Firebase Storage rules (placeholder — assets use S3, not Firebase Storage) |
| `.firebaserc` | Project alias — `default: growuni-video-studio` |
| `.env.example` | Template for all environment variables |
| `README.md` | Project overview and quick start |

---

## 3. What's Pending

Everything in this section is a real-world action — no more code to write.

### AWS Setup

```
🔲 Run ./scripts/create-s3-bucket.sh (creates bucket with all settings)
🔲 Run ./scripts/create-iam-user.sh (creates IAM user, prints credentials — save immediately)
🔲 Create CloudFront distribution (OAC, signed URLs, key group)
🔲 Generate CloudFront RSA key pair (openssl genrsa)
🔲 Upload public key to CloudFront → save Key Pair ID (APKA...)
🔲 Apply OAC S3 bucket policy (CloudFront console provides this after setup)
🔲 Save all AWS values: ACCESS_KEY_ID, SECRET_ACCESS_KEY, CLOUDFRONT_DOMAIN, KEY_PAIR_ID, PRIVATE_KEY
```

### API Accounts

```
🔲 Anthropic — create account at console.anthropic.com, generate API key
🔲 ElevenLabs — sign up, upgrade to Scale plan ($330/mo), create API key
🔲 HeyGen — contact enterprise@heygen.com for API access (1–3 day wait)
🔲 Sync Labs — sign up at synclabs.so, upgrade to Pro ($100/mo), get API key
🔲 Rask.ai — sign up, upgrade to Business ($140/mo), get API key (if Hindi dubbing needed)
🔲 NewsAPI — sign up at newsapi.org, upgrade to Business ($449/mo), get API key
🔲 Firebase/GCP — create project growuni-video-studio, enable Blaze plan
🔲 Collect ALL keys and store in a password manager before proceeding
```

### Branding Assets

```
🔲 Create intro_news.mp4 — 1080×1920, 2–3 sec, branded news opener (see ASSET_REQUIREMENTS.md)
🔲 Create intro_exam.mp4 — 1080×1920, 2–3 sec, branded exam opener
🔲 Create outro_growuni.mp4 — 1080×1920, 3–5 sec, subscribe CTA
🔲 Create growuni_logo.png — transparent PNG, logo positioned on 1080×1920 canvas
🔲 Get or create broadcast.cube — LUT file (use identity LUT for testing — see DEPLOYMENT_CHECKLIST.md §2.8)
🔲 Get or create cinematic.cube — LUT file
🔲 Get or create neutral.cube — LUT file
🔲 Record room_tone.wav — 10 sec of silent room audio (see ASSET_REQUIREMENTS.md)
🔲 Run ./scripts/upload-assets.sh --assets-dir ./local-assets to upload
```

### Avatar — HeyGen Custom Avatar

```
🔲 Contact HeyGen Enterprise sales on Day 1 (wait time 1–3 days for API access)
🔲 Book studio shoot (professional camera, 3-point lighting, green screen)
🔲 Conduct studio shoot — minimum 30 min usable footage (see §1.5 in DEPLOYMENT_CHECKLIST.md)
   🔲 Neutral speaking — 10 min
   🔲 Emotion range (serious/excited/concerned/casual) — 5 min each
   🔲 Gestures — 5 min
   🔲 Silence holds — 2 min
   🔲 Hindi delivery — 10 min (if Hindi videos planned)
🔲 Export footage (4K H.264 or ProRes, no compression artifacts)
🔲 Upload to HeyGen dashboard → Avatar → Create Custom Avatar
🔲 Wait for training: 7–14 business days
🔲 Save HEYGEN_AVATAR_ID when training completes
🔲 Add avatar document to Firestore avatars/ collection
```

### Voice — ElevenLabs Voice Clone

```
🔲 Record 2–3 hours of clean speech (studio mic, treated room, no echo)
   🔲 30 min serious/authoritative
   🔲 30 min excited/energetic
   🔲 30 min concerned/measured
   🔲 30 min educational/explanatory
   🔲 30+ min casual/conversational
   🔲 Include 50+ Indian proper nouns
   🔲 Include Hindi phrases (10% of content)
🔲 Export as 44.1kHz 24-bit WAV mono
🔲 Upload to ElevenLabs → Voices → Professional Voice Clone
🔲 Wait for training: 24–48 hours
🔲 Save ELEVENLABS_VOICE_ID
🔲 Test voice output quality (see DEPLOYMENT_CHECKLIST.md §2.12)
```

### Deployment

```
🔲 Enable all GCP APIs (see DEPLOYMENT_CHECKLIST.md §2.1)
🔲 Create Firestore database (Native mode, nam5 multi-region)
🔲 Set up Firebase Auth + add admin users
🔲 Create admins/ collection in Firestore with operator emails
🔲 Store all 19 secrets in Firebase Secret Manager (see DEPLOYMENT_CHECKLIST.md §2.5)
🔲 Grant Functions service account access to all secrets
🔲 Deploy Cloud Functions: firebase deploy --only functions
🔲 Configure HeyGen webhook URL in HeyGen dashboard
🔲 Deploy Cloud Run: cd cloud-run/post-processor && ./deploy.sh
🔲 Grant Functions service account roles/run.invoker on Cloud Run service
🔲 Store Cloud Run service URL in Secret Manager as CLOUD_RUN_SERVICE_URL
🔲 Run ./scripts/upload-assets.sh (branding assets must be in S3 before first video)
🔲 Create web/.env.local (7 Firebase public values + CloudFront domain)
🔲 Deploy dashboard: firebase deploy --only hosting
🔲 Deploy Firestore rules: firebase deploy --only firestore
🔲 Enable Cloud Scheduler for news ingestion (auto-created with function deploy)
```

### Testing

```
🔲 Trigger news ingestion manually, confirm articles appear in dashboard News Feed
🔲 Run first news pipeline test end-to-end (see DEPLOYMENT_CHECKLIST.md §4.1)
🔲 Run first exam pipeline test end-to-end (see DEPLOYMENT_CHECKLIST.md §4.2)
🔲 Verify downloaded video is 1080×1920 (ffprobe check)
🔲 Verify audio levels are acceptable (-14 LUFS ±2)
🔲 Verify lip sync quality is 9/10+ at 0.5x playback speed
🔲 Verify all S3 artifacts created for a completed job (audio, raw, enhanced, final, thumbnail)
🔲 Verify dashboard all pages work with live data (no console errors)
🔲 Rate video quality on 7-layer checklist (see §7 below) — target all green before going live
🔲 Test auto news ingestion runs every 15 min without intervention
```

---

## 4. Optimal Order of Execution

```
══════════════════════════════════════════════════════════════════
WEEK 1, DAY 1 — Start everything with a waiting period
══════════════════════════════════════════════════════════════════

MORNING (2–3 hours):
  ✦ Create GCP project growuni-video-studio
  ✦ Enable Blaze billing plan
  ✦ Create Firebase web app, collect firebaseConfig
  ✦ Create AWS account / get credentials
  ✦ Run ./scripts/create-s3-bucket.sh
  ✦ Run ./scripts/create-iam-user.sh (save credentials immediately)
  ✦ Set up CloudFront distribution

AFTERNOON (2–3 hours):
  ✦ Sign up: Anthropic, ElevenLabs (Scale), Sync Labs (Pro)
  ✦ Contact HeyGen Enterprise sales → start the approval clock
  ✦ Sign up: NewsAPI (Business), Rask.ai (Business)
  ✦ Collect all API keys into a password manager
  ✦ Generate CLOUD_RUN_API_KEY: openssl rand -hex 32

EVENING (1 hour):
  ✦ Store all 19 secrets in Firebase Secret Manager
  ✦ Grant Functions service account access to secrets

══════════════════════════════════════════════════════════════════
WEEK 1, DAY 2 — Assets + First Deployment
══════════════════════════════════════════════════════════════════

  ✦ Create/commission intro videos and outro (or use placeholders)
  ✦ Create logo PNG (1080×1920 canvas, transparent)
  ✦ Generate identity LUT files for testing (Python script in DEPLOYMENT_CHECKLIST.md §2.8)
  ✦ Record room tone (10 sec, silent room)
  ✦ Deploy Cloud Functions: firebase deploy --only functions
  ✦ Deploy Cloud Run: cd cloud-run/post-processor && ./deploy.sh
  ✦ Configure HeyGen webhook in HeyGen dashboard
  ✦ Upload static assets: ./scripts/upload-assets.sh

══════════════════════════════════════════════════════════════════
WEEK 1, DAY 3 — Dashboard + First Test
══════════════════════════════════════════════════════════════════

  ✦ Create web/.env.local with Firebase + CloudFront values
  ✦ Deploy dashboard: firebase deploy --only hosting
  ✦ Deploy Firestore rules: firebase deploy --only firestore
  ✦ Test news ingestion (trigger manually, confirm articles appear)
  ✦ Run first pipeline test with HeyGen STOCK avatar (not custom yet)
    → Validates the entire pipeline is wired up correctly
  ✦ Fix any pipeline errors using troubleshooting guide (§9)

══════════════════════════════════════════════════════════════════
WEEK 1, DAY 4–5 — Voice Recording
══════════════════════════════════════════════════════════════════

  ✦ Record 2–3 hours of voice training audio (studio quality)
  ✦ Upload to ElevenLabs Professional Voice Clone
  ✦ Wait 24–48 hours for training → clock starts Day 4
  ✦ Meanwhile: refine pipeline issues found in Day 3 tests
  ✦ Prepare branding assets (real intros/outros if commissioned)

══════════════════════════════════════════════════════════════════
WEEK 2, DAY 1–2 — Studio Shoot
══════════════════════════════════════════════════════════════════

  ✦ Conduct studio shoot (30–60 min of usable footage)
    → See DEPLOYMENT_CHECKLIST.md §1.5 for full shot list
  ✦ Export and upload footage to HeyGen custom avatar
  ✦ HeyGen training begins → 7–14 business days
  ✦ ElevenLabs voice clone is ready → test voice output quality
  ✦ Update ELEVENLABS_VOICE_ID in Secret Manager

══════════════════════════════════════════════════════════════════
WEEK 2, DAY 3–5 — Quality Refinement with Custom Voice
══════════════════════════════════════════════════════════════════

  ✦ Test pipeline with custom ElevenLabs voice + HeyGen stock avatar
  ✦ Adjust ElevenLabs voice settings (stability, similarity_boost, style)
  ✦ Adjust Claude prompt tuning for script quality
  ✦ Rate each test video on the 7-layer quality checklist (§7)
  ✦ Iterate until scripts, voice, and post-production all score ✅

══════════════════════════════════════════════════════════════════
WEEK 3 — Custom Avatar Integration (when HeyGen training completes)
══════════════════════════════════════════════════════════════════

  ✦ HeyGen notifies when avatar training is complete
  ✦ Save HEYGEN_AVATAR_ID → update Secret Manager
  ✦ Add avatar document to Firestore avatars/ collection
  ✦ Run full pipeline test with custom avatar
  ✦ Rate full 7-layer quality checklist — all must be ✅
  ✦ Set up monitoring: GCP alerts, budget alerts, daily checks
  ✦ Set up backups: S3 CRR, Firestore daily export (DEPLOYMENT_CHECKLIST.md §5.3)

══════════════════════════════════════════════════════════════════
WEEK 3–4 — Go Live
══════════════════════════════════════════════════════════════════

  ✦ Complete all items in DEPLOYMENT_CHECKLIST.md §5.1
  ✦ Produce 5 test videos — news + exam mix
  ✦ Rate all 5 on quality checklist, all must pass 4/5 stars
  ✦ Confirm cost-per-video tracking in analytics_daily
  ✦ Production is live → run daily operational checks (§5.4 in DEPLOYMENT_CHECKLIST.md)
```

---

## 5. All API Accounts — Detailed Reference

### 1. Anthropic (Claude)

| Field | Details |
|-------|---------|
| **Service** | Anthropic Claude |
| **Website** | console.anthropic.com |
| **Sign Up** | console.anthropic.com → Sign up → Create account |
| **Plan Needed** | Pay-as-you-go (no subscription required) |
| **Monthly Cost** | ~$100–150 (at 3,000 videos/month + 15,000 articles analyzed) |
| **Approval Time** | Instant |
| **What We Use It For** | Script generation (news 140–160 words, exam 300–750 words) with emotion/gesture markup; news article scoring and categorization (0–100 relevance score) |
| **API Key Location** | Console → API Keys → Create Key → name it `growuni-video-studio` |
| **Key Format** | `sk-ant-api03-...` (long string) |
| **Where To Add** | Firebase Secret Manager as `ANTHROPIC_API_KEY` |
| **Spend Limit** | Set a $200/month hard limit under Settings → Limits |
| **Model Used** | `claude-sonnet-4-20250514` |

---

### 2. ElevenLabs

| Field | Details |
|-------|---------|
| **Service** | ElevenLabs |
| **Website** | elevenlabs.io |
| **Sign Up** | elevenlabs.io → Sign Up → Upgrade to Scale |
| **Plan Needed** | **Scale** — $330/month |
| **Monthly Cost** | $330 fixed (includes 2M characters + Professional Voice Clone) |
| **Approval Time** | Instant |
| **What We Use It For** | Text-to-speech with the cloned presenter voice; `eleven_multilingual_v2` model for Hindi/English code-switching and Indian proper noun pronunciation |
| **API Key Location** | Dashboard → Profile (bottom left) → API Keys → Create |
| **Voice ID Location** | Voices → click your cloned voice → Voice ID appears in the URL or settings panel |
| **Key Format** | API Key: `sk_...` (32+ chars) · Voice ID: UUID `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx` |
| **Where To Add** | Secret Manager: `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID` |
| **Voice Settings** | `stability: 0.60, similarity_boost: 0.75, style: 0.40, use_speaker_boost: true` |
| **Voice Training Time** | 24–48 hours after uploading training audio |

---

### 3. HeyGen

| Field | Details |
|-------|---------|
| **Service** | HeyGen |
| **Website** | heygen.com |
| **Sign Up** | heygen.com → Contact Sales (`enterprise@heygen.com`) for Enterprise API access |
| **Plan Needed** | **Enterprise** — $750–$1,500/month depending on usage |
| **Monthly Cost** | $750 minimum (may increase with video volume) |
| **Approval Time** | 1–3 business days for API access; **7–14 business days for custom avatar training** |
| **What We Use It For** | Rendering the talking-head avatar video from audio input; custom avatar trained on studio footage |
| **API Key Location** | HeyGen Dashboard → Settings → API → Create API Key |
| **Avatar ID Location** | Avatars → [your avatar] → shown in URL or details panel |
| **Webhook Secret Location** | Settings → Webhooks → Add webhook → copy the signing secret |
| **Key Format** | API Key: UUID · Avatar ID: UUID |
| **Webhook URL** | `https://us-central1-growuni-video-studio.cloudfunctions.net/webhookHeyGen` |
| **Where To Add** | Secret Manager: `HEYGEN_API_KEY`, `HEYGEN_AVATAR_ID`, `HEYGEN_WEBHOOK_SECRET` |
| **Important** | Request gesture metadata support from HeyGen account team — needed for body language control |

---

### 4. Sync Labs

| Field | Details |
|-------|---------|
| **Service** | Sync Labs |
| **Website** | synclabs.so |
| **Sign Up** | app.synclabs.so → Sign up → Upgrade to Pro |
| **Plan Needed** | **Pro** — $100/month |
| **Monthly Cost** | $100 fixed |
| **Approval Time** | Instant |
| **What We Use It For** | Lip sync enhancement on every video — mandatory post-processing step. Takes HeyGen output from 7/10 to 9.5/10 sync accuracy using `wav2lip++` model |
| **API Key Location** | Dashboard → Settings → API Keys → Create |
| **Key Format** | `sl_...` |
| **Where To Add** | Secret Manager: `SYNCLABS_API_KEY` |
| **Critical Setting** | Always use `"model": "wav2lip++"` — Pro plan only. Never use free-tier `wav2lip` |
| **Processing Time** | 1–3× real-time (60s video = 1–3 min processing) |

---

### 5. NewsAPI

| Field | Details |
|-------|---------|
| **Service** | NewsAPI |
| **Website** | newsapi.org |
| **Sign Up** | newsapi.org → Get API Key → Upgrade to Business |
| **Plan Needed** | **Business** — $449/month |
| **Monthly Cost** | $449 fixed |
| **Approval Time** | Instant (Developer plan is free but blocks server IPs — Business required) |
| **What We Use It For** | Automatic fetching of India top headlines every 15 minutes across 7 categories (general, business, sports, entertainment, science, technology, health) |
| **API Key Location** | Account dashboard → API Key (one key, shown on account page) |
| **Key Format** | 32-char hex string |
| **Endpoint Used** | `GET https://newsapi.org/v2/top-headlines?country=in&apiKey={key}` |
| **Where To Add** | Secret Manager: `NEWSAPI_KEY` |
| **Alternative** | PTI RSS feed and Google News RSS are also used (free) to supplement coverage |

---

### 6. AWS (S3 + CloudFront)

| Field | Details |
|-------|---------|
| **Service** | Amazon Web Services |
| **Website** | console.aws.amazon.com |
| **Sign Up** | Use existing AWS account or create new at aws.amazon.com |
| **Plan Needed** | Pay-as-you-go |
| **Monthly Cost** | ~$50 (S3 storage + CloudFront egress for ~3,000 videos) |
| **Approval Time** | Instant |
| **What We Use It For** | Storage for all pipeline assets (audio, raw video, enhanced video, final video, thumbnails, static assets); CloudFront CDN for secure signed-URL delivery to dashboard |
| **Access Key Location** | IAM → Users → `video-studio-service` → Security credentials → Create access key |
| **CloudFront Key Pair ID** | CloudFront → Key management → Public keys → [your key] → Key pair ID |
| **CloudFront Domain** | CloudFront → Distributions → [your distribution] → Domain name |
| **Key Formats** | Access Key ID: `AKIA...` · Secret: 40-char string · Key Pair ID: `APKA...` · Domain: `d1xxxxx.cloudfront.net` |
| **Where To Add** | Secret Manager: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `CLOUDFRONT_DOMAIN`, `CLOUDFRONT_KEY_PAIR_ID`, `CLOUDFRONT_PRIVATE_KEY`, `AWS_REGION`, `S3_BUCKET_NAME` |
| **Bucket** | `growuni-video-studio` in `ap-south-1` (Mumbai) |
| **Security** | Private bucket — all access via CloudFront signed URLs or IAM user only |

---

## 6. Cost Summary

### Monthly Fixed Costs

| Service | Plan | Cost/Month |
|---------|------|-----------|
| ElevenLabs | Scale | $330 |
| HeyGen | Enterprise | $750–$1,500 |
| Sync Labs | Pro | $100 |
| Rask.ai | Business (optional) | $140 |
| NewsAPI | Business | $449 |
| **Fixed Total** | | **$1,769–$2,519** |

### Per-Video Variable Costs

*(Based on a 60-second news video)*

| Service | What's Used | Cost per Video |
|---------|-------------|---------------|
| Anthropic Claude | ~1,200 tokens total (input + output) | ~$0.004 |
| ElevenLabs | ~200 characters of TTS | ~$0.033 |
| HeyGen | ~1 minute of render time | ~$0.75 |
| Sync Labs | 1 video | ~$0.36 |
| AWS S3 | ~200 MB stored + egress | ~$0.005 |
| Cloud Run | ~4 min of 4-CPU compute | ~$0.04 |
| GCP Functions | ~8 function invocations | ~$0.001 |
| **Total per 60s video** | | **~$1.19** |

*(3-minute exam video: ~$1.85, 5-minute exam video: ~$2.40)*

### At Scale (3,000 videos/month)

| Cost Category | Amount |
|---------------|--------|
| Fixed costs | ~$1,769–$2,519 |
| Variable (3,000 × $1.19) | ~$3,570 |
| **Total monthly** | **~$5,339–$6,089** |
| **Cost per video** | **~$1.78–$2.03** |

### Breakeven Analysis

At 100 videos/day (3,000/month):
- Cost per video: ~$2.00
- If each video generates ₹50 of value (student engagement, brand value): 3,000 × ₹50 = ₹1,50,000/month (~$1,800)
- Infrastructure pays for itself when used for paid courses or subscription products

---

## 7. 10/10 Quality Checklist

Rate each layer before declaring a video ready for production. All 7 layers must be ✅.

### Layer 1 — Premium Source Footage (Foundation)

| Check | Standard | Status |
|-------|----------|--------|
| Camera quality | 4K/60fps — Sony A7S III / Canon R5 or equivalent | 🔲 |
| Lighting setup | 3-point (key + fill + rim), softboxes only, 5600K matched | 🔲 |
| Background | Solid neutral or green screen — no patterns, no shadows | 🔲 |
| Footage duration | Minimum 30 min usable; 60 min recommended | 🔲 |
| Emotion variety | 5+ distinct emotional states recorded, 5 min each | 🔲 |
| No artifacts | No glasses glare, no jewelry reflection, no hand-in-face | 🔲 |

**What good looks like:** Sharp skin detail, natural blinking, genuine micro-expressions, solid background
**What bad looks like:** Blurry, flat lighting with harsh shadows, busy patterned background, frozen expression

---

### Layer 2 — Voice Excellence

| Check | Standard | Status |
|-------|----------|--------|
| Training audio | 2–3 hours, studio condenser mic, 24-bit WAV | 🔲 |
| Training variety | 5 emotions recorded, 50+ Indian proper nouns | 🔲 |
| Voice settings | `stability: 0.60, similarity_boost: 0.75, style: 0.40, use_speaker_boost: true` | 🔲 |
| Model | `eleven_multilingual_v2` (not v1) | 🔲 |
| Natural breathing | Breaths occur at sentence boundaries, not mid-sentence | 🔲 |
| Indian pronunciation | Proper nouns, Hindi words, exam terms correctly pronounced | 🔲 |

**What good looks like:** Indistinguishable from a real human broadcaster, natural rhythm, varied emotion
**What bad looks like:** Robotic monotone, mispronounced Indian names, artificial sounding "s" and "sh" sounds

---

### Layer 3 — Perfect Lip Sync (Mandatory — Never Skip)

| Check | Standard | Status |
|-------|----------|--------|
| Sync Labs version | `wav2lip++` (Pro model) — not free `wav2lip` | 🔲 |
| Audio source | ElevenLabs audio passed to Sync Labs (not HeyGen's internal audio) | 🔲 |
| Sync accuracy | Lips match at 0.5× playback — especially B, P, M consonants | 🔲 |
| Sentence endings | Mouth closes cleanly at end of each sentence | 🔲 |
| No drift | No visible lag or lead greater than 2–3 frames | 🔲 |

**What good looks like:** At 0.5x speed, mouth and audio are in perfect sync for every word
**What bad looks like:** Any visible gap between mouth movement and sound, "dubbing" feeling

---

### Layer 4 — Dynamic Body Language

| Check | Standard | Status |
|-------|----------|--------|
| Head movement | Subtle head drift (1–3°), not perfectly frozen | 🔲 |
| Blinking | Natural rate (15–20/min), randomized timing | 🔲 |
| Shoulder breathing | Subtle chest/shoulder movement every 4–5 seconds | 🔲 |
| Eye contact | 80% direct camera, 20% natural breaks | 🔲 |
| Gestures | Natural gestures at transition phrases, not during B/P/M sounds | 🔲 |

**What good looks like:** Avatar looks like a real person naturally delivering on camera
**What bad looks like:** "Wax figure" effect — everything moves except head and shoulders; dead eyes

---

### Layer 5 — Emotional Scripts

| Check | Standard | Status |
|-------|----------|--------|
| Hook quality | First 5–8 seconds is a surprising fact, question, or bold statement — never "Today we…" | 🔲 |
| Emotion tags used | At least 3 different emotion tags in a 60-second video | 🔲 |
| Script length | News: 140–160 words; Exam: ±10% of target word count | 🔲 |
| Factual accuracy | Every fact verified against source material | 🔲 |
| CTA present | Ends with clear GrowUni call-to-action | 🔲 |
| No filler phrases | None of: "In conclusion", "As we can see", "It is important to note" | 🔲 |

**What good looks like:** Script sounds written for a human to deliver, varied pace and emotion, memorable hook
**What bad looks like:** Generic news-read monotone, starts with "Today in the news…", no emotional variation

---

### Layer 6 — Environmental Realism

| Check | Standard | Status |
|-------|----------|--------|
| Motion background | Looping video background (not static image) | 🔲 |
| Background brightness | ~30–40% luminance — never competes with avatar | 🔲 |
| Room tone | Ambient audio present at -20dBFS (barely perceptible) | 🔲 |
| Pre-roll audio | 0.5s of room tone plays before voice starts | 🔲 |
| Depth effect | Background appears slightly defocused (avatar in sharp foreground) | 🔲 |

**What good looks like:** Feels like a real studio recording — ambient presence, natural environment
**What bad looks like:** Dead silence before speech starts, static background image, avatar floating on a flat backdrop

---

### Layer 7 — Post-Production Polish

| Check | Standard | Status |
|-------|----------|--------|
| Resolution | Output is exactly 1080×1920 (`ffprobe` verified) | 🔲 |
| Color grade applied | LUT applied (`broadcast.cube` for news, `cinematic.cube` for exam) | 🔲 |
| Skin tone natural | Not orange, not blue — within natural range | 🔲 |
| Film grain | Subtle organic grain (alls=6–8 in FFmpeg noise filter, not higher) | 🔲 |
| Audio LUFS | -14 LUFS integrated, -1dBTP true peak limit | 🔲 |
| No distortion | Audio plays cleanly at all volumes — no clipping | 🔲 |
| Watermark | GrowUni logo visible, bottom-right, 70% opacity | 🔲 |
| Lower thirds | Title appears at 1.0s, fades out at 4.5s — not covering avatar face | 🔲 |
| Intro plays | 2–3 second branded opener with clean cut into avatar | 🔲 |
| Outro plays | 3–5 second branded close with subscribe CTA | 🔲 |
| Faststart | `-movflags faststart` on final MP4 (streams before fully downloaded) | 🔲 |

**What good looks like:** Looks like it was edited by a professional post-production studio
**What bad looks like:** Raw digital "too clean" look, inconsistent volume, jarring cuts at intro/outro junctions

---

### Overall Quality Gate

| Stars | Meaning | Action |
|-------|---------|--------|
| ⭐⭐⭐⭐⭐ | Excellent | Approve → Download |
| ⭐⭐⭐⭐ | Acceptable | Approve with notes |
| ⭐⭐⭐ | Borderline | Send to manual edit or regenerate |
| ⭐⭐ | Significant issues | Reject — do not publish |
| ⭐ | Major failure | Reject — investigate pipeline |

**Minimum passing score: 4 stars on every video. Layer 3 (lip sync) is non-negotiable — any lip sync failure is an automatic reject regardless of other scores.**

---

## 8. Quick Reference Commands

```bash
# ── Local Development ──────────────────────────────────────────────────────────

# Start dashboard locally
npm run dev --prefix web
# Opens at http://localhost:3000

# Start Firebase emulators (Firestore + Functions locally)
firebase emulators:start
# Functions: http://localhost:5001
# Firestore: http://localhost:8080

# TypeScript type check (must be zero errors)
npx tsc --noEmit --prefix web

# ── Deployment ─────────────────────────────────────────────────────────────────

# Deploy everything at once
firebase deploy --project growuni-video-studio

# Deploy Cloud Functions only
firebase deploy --only functions --project growuni-video-studio

# Deploy dashboard (Next.js hosting) only
firebase deploy --only hosting --project growuni-video-studio

# Deploy Firestore rules + indexes only
firebase deploy --only firestore --project growuni-video-studio

# Deploy Cloud Run post-processor
cd cloud-run/post-processor && ./deploy.sh

# ── AWS Setup ──────────────────────────────────────────────────────────────────

# Create S3 bucket with all settings
./scripts/create-s3-bucket.sh

# Create IAM user with least-privilege S3 policy
./scripts/create-iam-user.sh

# Upload branding assets to S3
./scripts/upload-assets.sh --assets-dir ./local-assets

# Dry run (shows what would be uploaded, no changes)
./scripts/upload-assets.sh --assets-dir ./local-assets --dry-run

# Verify bucket contents
aws s3 ls s3://growuni-video-studio/ --recursive

# ── Secret Management ──────────────────────────────────────────────────────────

# Store a secret
echo -n "VALUE" | gcloud secrets create SECRET_NAME \
  --data-file=- --project=growuni-video-studio

# Update an existing secret
echo -n "NEW_VALUE" | gcloud secrets versions add SECRET_NAME \
  --data-file=- --project=growuni-video-studio

# Read a secret (verify it's stored correctly)
gcloud secrets versions access latest \
  --secret=SECRET_NAME --project=growuni-video-studio

# List all secrets
gcloud secrets list --project=growuni-video-studio

# ── Logs & Monitoring ──────────────────────────────────────────────────────────

# Cloud Functions logs (all)
firebase functions:log --project growuni-video-studio

# Cloud Functions logs (specific function)
gcloud functions logs read ingestNews \
  --gen2 --region us-central1 --project growuni-video-studio --limit 30

# Cloud Run logs
gcloud run services logs read video-processor \
  --region us-central1 --project growuni-video-studio --limit 30

# Filter for errors only
gcloud functions logs read --gen2 \
  --region us-central1 --project growuni-video-studio \
  --filter "severity=ERROR" --limit 50

# ── News Ingestion ─────────────────────────────────────────────────────────────

# Manually trigger news fetch (don't wait for 15-min schedule)
gcloud scheduler jobs run \
  firebase-schedule-ingestNews-us-central1 \
  --location us-central1 --project growuni-video-studio

# ── Pipeline Testing ───────────────────────────────────────────────────────────

# Verify video is 1080x1920
ffprobe -v quiet -show_streams /path/to/video.mp4 | grep -E "width|height|codec_name"

# Check audio LUFS
ffmpeg -i /path/to/video.mp4 \
  -af loudnorm=I=-14:TP=-1:LRA=11:print_format=json -f null - 2>&1 | tail -15

# Check Cloud Run health
curl https://video-processor-XXXXX-uc.a.run.app/health

# ── Git ────────────────────────────────────────────────────────────────────────

# Status
git status && git log --oneline -5

# Check for secrets accidentally staged (always run before commit)
git diff --cached | grep -E "sk-ant|sk_|AKIA|sl_"
```

---

## 9. Troubleshooting Guide

### News items not appearing in dashboard

| Symptom | Likely Cause | Fix |
|---------|-------------|-----|
| News Feed page shows empty state | Cloud Scheduler not running | Run manually: `gcloud scheduler jobs run firebase-schedule-ingestNews-us-central1 --location us-central1` |
| Articles show PENDING_ANALYSIS forever | `analyzeNews` function failing | Check function logs for Claude API error |
| Articles appear but score is always 0 | Claude response parsing error | Check `fetchNews.ts` for JSON parse error in logs |
| NewsAPI key error | Plan downgraded or key expired | Upgrade to Business plan at newsapi.org |

---

### Job stuck in a status

| Stuck At | Likely Cause | Fix |
|----------|-------------|-----|
| `SCRIPT_GENERATING` > 2 min | Claude API timeout or quota | Check Anthropic spend limits; check function logs |
| `TTS_PENDING` > 5 min | ElevenLabs API error | Check ELEVENLABS_API_KEY and VOICE_ID in Secret Manager |
| `HEYGEN_RENDERING` > 30 min | HeyGen webhook not configured | Check webhook URL in HeyGen dashboard settings |
| `LIPSYNC_PENDING` > 20 min | Sync Labs API error | Check SYNCLABS_API_KEY; check `pollLipSyncJobs` logs |
| `POSTPROCESSING` > 15 min | Cloud Run crashed or OOM | Check Cloud Run logs; may need to increase memory |
| Any status > 1 hour | Stage silently failed | Dashboard → Production Queue → Resubmit Stage |

---

### Cloud Run failures

```bash
# Check recent logs
gcloud run services logs read video-processor \
  --region us-central1 --limit 50

# Common errors and fixes:
```

| Error in Logs | Cause | Fix |
|--------------|-------|-----|
| `NoCredentialsError` | AWS credentials not in Secret Manager | Store AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY |
| `ClientError: NoSuchKey` | S3 asset missing | Run `./scripts/upload-assets.sh` |
| `RuntimeError: output is not 1080x1920` | Source video wrong aspect ratio | Check HeyGen output format — should be 9:16 |
| `subprocess.CalledProcessError: ffmpeg` | FFmpeg command failed | Check Cloud Run logs for full ffmpeg error output |
| `MemoryError` or OOM | Video too large | Cloud Run already has 8Gi — check for runaway intermediate files |
| `ConnectionError` to callback URL | Cloud Functions URL wrong | Check callbackUrl in triggerPostProcess.ts |

---

### Video quality issues

| Issue | Cause | Fix |
|-------|-------|-----|
| Lip sync off | HeyGen variance | Re-run Sync Labs: update job to LIPSYNC_PENDING via Dashboard → Resubmit |
| Voice sounds robotic | ElevenLabs stability too high | Lower to 0.55 in Firestore `avatars/` document voice settings |
| Avatar body frozen | HeyGen micro-movement disabled | Contact HeyGen support to enable motion features on your avatar |
| Script sounds flat | No emotion tags in script | Check Claude prompt in `generateScript.ts` — confirm emotion tags are in the system prompt |
| Film grain looks dirty | Grain value too high | Reduce `noise=alls=` in `processor.py` from 12 to 6–8 |
| Color too orange | LUT over-applied | Switch to `neutral.cube` in Firestore `settings/studio.defaultColorGrade` |
| Audio clipping/distortion | Loudnorm first pass not run | Check Cloud Run logs for loudnorm pass 1 output |
| Lower thirds over avatar's face | Wrong y-offset | Adjust y-position in `processor.py` `_add_title_overlay()` |
| Video is 1920×1080 instead of 1080×1920 | HeyGen rendered in landscape | Set `aspect_ratio: "9:16"` in HeyGen API call in `renderAvatar.ts` |

---

### Dashboard issues

| Issue | Cause | Fix |
|-------|-------|-----|
| Login page loops / auth fails | `admins/` collection missing | Add Firestore document: `admins/{email}` with `{email, role: "admin"}` |
| All pages show "Loading…" forever | Firestore rules blocking reads | Check Firestore rules — `isAdmin()` function must find user email |
| `web/.env.local` values wrong | Copied wrong Firebase project | Go to Firebase Console → Project Settings → Your apps → copy exact values |
| News Feed shows data from wrong project | Wrong `FIREBASE_PROJECT_ID` | Verify `NEXT_PUBLIC_FIREBASE_PROJECT_ID=growuni-video-studio` in `.env.local` |
| Downloads page shows no URL | `downloadUrl` not set | Job must reach READY_TO_DOWNLOAD — `publishVideo.ts` sets the URL |

---

### Secrets not loading in Cloud Functions

```bash
# Check if secret exists
gcloud secrets list --project=growuni-video-studio

# Check if service account has access
gcloud secrets get-iam-policy SECRET_NAME --project=growuni-video-studio

# Grant access if missing
gcloud secrets add-iam-policy-binding SECRET_NAME \
  --member="serviceAccount:growuni-video-studio@appspot.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor" \
  --project=growuni-video-studio

# Verify secret value is correct (not empty, not placeholder)
gcloud secrets versions access latest \
  --secret=SECRET_NAME --project=growuni-video-studio | head -c 20
```

---

*This document is the master reference. When in doubt, read this first.*
*For detailed deployment steps: `docs/DEPLOYMENT_CHECKLIST.md`*
*For architecture decisions: `docs/ARCHITECTURE.md`*
*For quality standards: `docs/10_OUT_OF_10_QUALITY.md`*
