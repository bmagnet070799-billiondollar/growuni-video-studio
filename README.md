# GrowUni Video Studio

> Enterprise-grade, fully automated AI video production pipeline for broadcast-quality educational and news content at scale.

**Target scale:** 3M+ end users · **Output rate:** 100+ videos/day · **Quality standard:** 10/10 broadcast grade

---

## What It Is

GrowUni Video Studio is a standalone internal tool that takes a topic or news article and produces a polished, lip-synced, color-graded, post-produced video — completely automated. The only human touchpoints are:

1. **Script review** — approve / edit the AI-generated script before production
2. **QC review** — watch the final video before releasing it for download
3. **Upload** — download the MP4 and manually upload to the GrowUni app

Everything between those gates runs automatically across Claude, ElevenLabs, HeyGen, Sync Labs, and a Cloud Run FFmpeg pipeline.

---

## Video Types

| Type | Duration | Source | Audience |
|------|----------|--------|----------|
| **News Recap** | 60 seconds | Auto (NewsAPI + RSS) or manual paste | All learners |
| **Exam Prep** | 2–5 minutes | Manual input by content team | UPSC / SSC / Banking / JEE / NEET |

---

## The 7 Layers of 10/10 Quality

| # | Layer | Technology | Standard |
|---|-------|-----------|----------|
| 1 | Premium Source Footage | 4K/60fps studio shoot (Sony A7S III / Canon R5) | Cinema camera, 3-point lighting, 50-85mm lens, 30–60 min training footage |
| 2 | Voice Excellence | ElevenLabs Professional Voice Clone | 2–3 hr training audio, 5 emotion variants, Hindi + English, stability 0.6 / similarity 0.75 / style 0.4 |
| 3 | Perfect Lip Sync | Sync Labs API v2 — mandatory on every video | Fixes HeyGen sync delta, Indian language optimized, takes sync from 7/10 → 9.5/10 |
| 4 | Dynamic Body Language | HeyGen gesture triggers in script | Micro-movements, eye contact, 15–20 blinks/min, no frozen shoulders |
| 5 | Emotional Scripts | Claude with full emotion/pause/emphasis markup | `[serious]` `[excited]` `[concerned]` `[urgent]` `[educational]` `[pause:1s]` `[emphasis]word[/emphasis]` |
| 6 | Environmental Realism | Motion background + ambient audio at -20dB | 0.5s ambient pre-roll, professional depth of field, newsroom / classroom loops |
| 7 | Post-Production Polish | Cloud Run / FFmpeg + custom LUT | Color grade, 1–2% film grain, EQ + compression + de-essing + -14 LUFS normalization, branded intro/outro |

---

## Tech Stack

```
Dashboard        Next.js 14 (App Router) · TypeScript strict · Tailwind CSS · shadcn/ui · React Query
Backend          Firebase Cloud Functions v2 (Node.js 18 · TypeScript)
Job Queue        Google Cloud Tasks
Heavy Processing Google Cloud Run (Python 3.11 · FFmpeg 6)
Database         Cloud Firestore (native mode, nam5 multi-region)
Storage          AWS S3 (ap-south-1 Mumbai) + CloudFront CDN
Auth             Firebase Auth — email/password, admin-only
```

### AI Services

| Service | Plan | Role |
|---------|------|------|
| Anthropic Claude (`claude-sonnet-4-20250514`) | Pay-as-you-go | Script generation, news analysis, quality scoring |
| ElevenLabs | Scale ($330/mo) | Professional voice clone, multilingual TTS |
| HeyGen | Enterprise ($750–1500/mo) | 4K avatar rendering, gesture choreography |
| Sync Labs | Pro ($100/mo) | Mandatory lip-sync enhancement pass |
| Rask.ai | Business ($140/mo) | Hindi + regional language dubbing |
| NewsAPI | Business ($449/mo) | Auto-fetch India top headlines every 15 min |
| RSS Feeds (PTI, ANI, Google News) | Free | Supplementary news ingestion |

---

## Dashboard Screens

| Route | Purpose |
|-------|---------|
| `/dashboard` | Overview stats, live pipeline status, quick actions |
| `/news/feed` | Auto-fetched news queue — approve / reject / edit |
| `/news/new` | Manual news article entry |
| `/exam/new` | Exam video topic input form |
| `/production` | All jobs with real-time status |
| `/scripts` | Script review queue (approve / regenerate / edit) |
| `/qc` | Video QC review (player + checklist + approve/reject) |
| `/manual-edit` | Download raw files, re-upload edited video |
| `/downloads` | Ready videos — download MP4 + thumbnail |
| `/avatars` | Manage AI anchors and voice profiles |
| `/templates` | Edit Claude prompt templates |
| `/analytics` | Stats, per-video cost, API usage, error rates |
| `/settings` | API keys, auto-approve rules, notifications |

---

## Production Pipeline (News Videos)

```
[AUTO]  News Ingestion     ← NewsAPI + RSS every 15 min
   │
[AUTO]  Claude Analysis    ← category, priority, score (0-100)
   │
   ├──► Score ≥ 80 ─────────────────────────────────────────┐
   │                                                         │
   └──► Score < 80 → News Feed Queue ← [HUMAN: approve/reject]
                                                             │
[AUTO]  Script Generation  ← Claude (emotion tags, hooks)   │◄──────┘
   │
[HUMAN] Script Review      ← Edit / Regenerate / Approve ───────────┐
   │   (auto-skipped if confidence ≥ threshold)                      │
   │◄──────────────────────────────────────────────────────────────-─┘
[AUTO]  Voice Synthesis    ← ElevenLabs (cloned voice + emotion)
   │
[AUTO]  Avatar Rendering   ← HeyGen async (5–15 min, webhook)
   │
[AUTO]  Lip Sync           ← Sync Labs v2 (mandatory, ~2 min)
   │
[AUTO]  Post-Processing    ← Cloud Run / FFmpeg
   │      color grade · film grain · ambient audio · intro/outro
   │      logo · lower thirds · thumbnail · H.264 CRF 23
   │
[HUMAN] QC Review          ← Watch video, checklist, approve/reject
   │
[AUTO]  Download Ready     ← 24hr signed CloudFront URL
   │
[HUMAN] Upload to GrowUni  ← Manual upload by content team
```

Exam videos skip the ingestion/analysis steps and enter at Script Generation.

---

## Repository Structure

```
growuni-video-studio/
├── web/                          # Next.js 14 dashboard
│   ├── src/
│   │   ├── app/                  # App Router — all 12 route groups
│   │   │   ├── dashboard/
│   │   │   ├── news/
│   │   │   ├── exam/
│   │   │   ├── production/
│   │   │   ├── scripts/
│   │   │   ├── qc/
│   │   │   ├── manual-edit/
│   │   │   ├── downloads/
│   │   │   ├── avatars/
│   │   │   ├── templates/
│   │   │   ├── analytics/
│   │   │   └── settings/
│   │   ├── components/
│   │   │   ├── ui/               # shadcn/ui base components
│   │   │   ├── pipeline/         # Job status, progress indicators
│   │   │   ├── video/            # Player, QC checklist
│   │   │   └── script/           # Script editor with emotion tag toolbar
│   │   ├── lib/
│   │   │   ├── firebase.ts       # Firebase client init
│   │   │   ├── api.ts            # Cloud Functions HTTPS callable wrappers
│   │   │   └── utils.ts
│   │   └── types/
│   │       └── index.ts          # Job, NewsItem, Avatar, etc.
│   ├── public/
│   │   └── brand/                # Logo, favicon, watermark assets
│   └── package.json
│
├── functions/                    # Firebase Cloud Functions
│   ├── src/
│   │   ├── news/
│   │   │   ├── ingest.ts         # NewsAPI + RSS scheduler (every 15 min)
│   │   │   ├── analyze.ts        # Claude news analysis
│   │   │   └── deduplicate.ts
│   │   ├── pipeline/
│   │   │   ├── createJob.ts
│   │   │   ├── generateScript.ts
│   │   │   ├── synthesizeVoice.ts
│   │   │   ├── renderAvatar.ts
│   │   │   ├── lipSync.ts
│   │   │   ├── triggerPostProcess.ts
│   │   │   ├── onCloudRunCallback.ts
│   │   │   └── finalizeJob.ts
│   │   ├── ai/
│   │   │   ├── claude.ts         # Claude API wrapper
│   │   │   ├── elevenlabs.ts     # ElevenLabs wrapper
│   │   │   ├── heygen.ts         # HeyGen wrapper + webhook handler
│   │   │   ├── synclabs.ts       # Sync Labs wrapper
│   │   │   └── rask.ts           # Rask.ai dubbing wrapper
│   │   ├── storage/
│   │   │   ├── s3.ts             # Upload, download, presigned URL
│   │   │   └── cloudfront.ts     # Signed URL generation
│   │   └── index.ts              # All function exports
│   ├── .env.example
│   └── package.json
│
├── cloud-run/                    # FFmpeg post-processing microservice
│   ├── main.py                   # FastAPI entrypoint
│   ├── processors/
│   │   ├── compositor.py         # Background composite + avatar overlay
│   │   ├── color_grade.py        # LUT application (broadcast/cinematic/neutral)
│   │   ├── audio_master.py       # EQ, compression, de-essing, LUFS normalize
│   │   ├── overlays.py           # Logo, lower thirds, watermark burn-in
│   │   ├── grain.py              # Film grain (1–2% noise texture)
│   │   ├── intro_outro.py        # Branded segment stitching
│   │   └── thumbnail.py          # Frame extraction + crop
│   ├── assets/                   # Downloaded at container start from S3
│   │   ├── backgrounds/          # Motion background loops (.mp4)
│   │   ├── luts/                 # .cube LUT files
│   │   ├── fonts/                # Lower thirds typefaces
│   │   ├── intros/               # Intro segment templates
│   │   └── outros/               # Outro segment templates
│   ├── Dockerfile
│   ├── requirements.txt
│   └── .env.example
│
├── docs/
│   ├── ARCHITECTURE.md           # System design, diagrams, component contracts
│   ├── API_KEYS_REQUIRED.md      # Every API with signup links and pricing
│   ├── DATABASE_SCHEMA.md        # All Firestore collections + indexes
│   ├── PIPELINE_FLOW.md          # Step-by-step pipeline with error handling
│   └── 10_OUT_OF_10_QUALITY.md   # Quality standards for every layer
│
├── .gitignore
└── README.md
```

---

## Local Development

### Prerequisites

```bash
node --version   # 18+
python --version # 3.11+
ffmpeg -version  # 6+ (brew install ffmpeg on Mac)
docker --version # for Cloud Run container builds
firebase --version  # npm i -g firebase-tools
gcloud --version    # Google Cloud SDK
```

### Setup

```bash
# 1. Clone and enter project
git clone <repo-url>
cd growuni-video-studio

# 2. Dashboard
cd web
cp .env.example .env.local   # fill in Firebase client config
npm install
npm run dev                  # → http://localhost:3000

# 3. Cloud Functions
cd ../functions
cp .env.example .env
npm install && npm run build
firebase emulators:start --only functions,firestore,auth

# 4. Cloud Run (local)
cd ../cloud-run
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python main.py               # → http://localhost:8080
```

### Environment Files

| File | Contains |
|------|---------|
| `web/.env.local` | Firebase client config (public values) |
| `functions/.env` | All AI API keys, AWS, CloudFront (secret) |
| `cloud-run/.env` | AWS credentials, Cloud Run auth secret |

See [docs/API_KEYS_REQUIRED.md](docs/API_KEYS_REQUIRED.md) for every key needed.

---

## Deployment

### Firebase Cloud Functions

```bash
cd functions
npm run build
firebase deploy --only functions --project growuni-video-studio
```

### Cloud Run (FFmpeg Service)

```bash
cd cloud-run
gcloud builds submit \
  --tag gcr.io/growuni-video-studio/video-processor \
  --project growuni-video-studio

gcloud run deploy video-processor \
  --image gcr.io/growuni-video-studio/video-processor \
  --platform managed \
  --region us-central1 \
  --memory 16Gi \
  --cpu 8 \
  --timeout 3600 \
  --min-instances 0 \
  --max-instances 10 \
  --no-allow-unauthenticated \
  --project growuni-video-studio
```

### Dashboard (Vercel recommended)

```bash
cd web
vercel --prod
# Set env vars in Vercel dashboard → Project → Settings → Environment Variables
```

---

## Security Architecture

| Boundary | Mechanism |
|----------|-----------|
| Dashboard login | Firebase Auth — admin email whitelist only |
| Firestore data | Security Rules — deny all non-admin reads/writes |
| AI API keys | Firebase Secret Manager — never in code |
| S3 assets | Private bucket — CloudFront signed URLs, 24hr TTL |
| Cloud Functions → Cloud Run | OIDC token + shared API key |
| Cloud Run endpoint | No public ingress — Cloud Functions IAM only |
| News queue | Auto-fetched items require manual or rule-based approval |

---

## Cost Structure

### Per Video (60-second news)

| Service | Cost |
|---------|------|
| Claude (script ~800 tokens) | $0.003 |
| ElevenLabs (~180 words, multilingual v2) | $0.25 |
| HeyGen (60s custom avatar) | $0.50 |
| Sync Labs v2 (60s) | $0.10 |
| Cloud Run FFmpeg (~4 min @ 8 vCPU) | $0.04 |
| AWS S3 + CloudFront | $0.02 |
| Firebase Functions (compute) | $0.01 |
| **Total per video** | **~$0.88 (₹74)** |

### Monthly (100 videos/day = 3,000/month)

| Category | Monthly Cost |
|----------|-------------|
| AI APIs (Claude + EL + HeyGen + Sync + Rask) | ~$2,600 |
| News data (NewsAPI Business) | $449 |
| Infrastructure (GCP + AWS) | ~$325 |
| **Total** | **~$3,374/month (~₹2.8L)** |

---

## Documentation Index

| Document | Contents |
|----------|---------|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, ASCII diagrams, state machine, component contracts, infrastructure specs |
| [API_KEYS_REQUIRED.md](docs/API_KEYS_REQUIRED.md) | Every API service — where to sign up, what plan, which keys, .env templates |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | All Firestore collections, TypeScript interfaces, indexes, security rules |
| [PIPELINE_FLOW.md](docs/PIPELINE_FLOW.md) | Step-by-step pipeline with timing, error handling, retry logic, manual gates |
| [10_OUT_OF_10_QUALITY.md](docs/10_OUT_OF_10_QUALITY.md) | Quality standards for all 7 layers — settings, specs, checklist |

---

## Project Info

- **Firebase Project:** `growuni-video-studio` (standalone — no connection to GrowUni main app)
- **AWS Account:** Dedicated IAM user `growuni-video-studio-service`, bucket `growuni-video-studio-assets`
- **GCP Project:** `growuni-video-studio`
- **Status:** Initial scaffolding — documentation complete, implementation in progress
