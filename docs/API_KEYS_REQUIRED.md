# API Keys & Credentials Required — GrowUni Video Studio

Complete reference for every external service. Obtain all keys before starting development.

**Storage rule:** Local development → `.env` files (never committed). Production → Firebase Secret Manager.

---

## Master Checklist

| # | Service | Plan | Monthly Cost | Keys Needed | Status |
|---|---------|------|-------------|-------------|--------|
| 1 | Anthropic Claude | Pay-as-you-go | ~$10–50 | API key | [ ] |
| 2 | ElevenLabs | Scale ($330/mo) | $330 | API key + Voice ID | [ ] |
| 3 | HeyGen | Enterprise | $750–1,500 | API key + Avatar ID | [ ] |
| 4 | Sync Labs | Pro ($100/mo) | $100 | API key | [ ] |
| 5 | Rask.ai | Business ($140/mo) | $140 | API key | [ ] |
| 6 | NewsAPI | Business ($449/mo) | $449 | API key | [ ] |
| 7 | AWS S3 + IAM | Pay-as-you-go | ~$30–50 | Access key + secret | [ ] |
| 8 | AWS CloudFront | Pay-as-you-go | ~$10–20 | Key pair ID + private key | [ ] |
| 9 | Firebase Admin | Free (GCP project) | — | Service account JSON | [ ] |
| 10 | Firebase Client | Free | — | Web app config (7 values) | [ ] |
| 11 | Cloud Run Auth | Free (GCP IAM) | — | Shared secret | [ ] |

**Total fixed monthly AI/data costs: ~$1,769–2,469 before usage-based fees**

---

## 1. Anthropic Claude

**Used for:** Script generation with emotion/pause/emphasis markup, news analysis and scoring, category detection.

**Model:** `claude-sonnet-4-20250514`

**Sign up:** `console.anthropic.com` → API Keys → Create Key

**Keys needed:**

| Variable | Value Format | Where Set |
|----------|-------------|-----------|
| `ANTHROPIC_API_KEY` | `sk-ant-api03-...` | `functions/.env` + Secret Manager |

**Setup steps:**
1. Create account at `console.anthropic.com`
2. Navigate to **API Keys** → **Create Key** → name it `growuni-video-studio`
3. Copy immediately — shown only once
4. Set a monthly **spend limit** under Settings → Limits (recommend $100 cap initially)
5. Enable **Usage alerts** at 50% and 80% of limit

**Usage estimates:**
- Script generation: ~800 input tokens + ~400 output = ~$0.003/video
- News analysis: ~500 tokens = ~$0.002/article
- At 100 videos/day + 500 articles/day analyzed: ~$3.50/day → ~$105/month

---

## 2. ElevenLabs

**Used for:** Professional voice cloning and text-to-speech with emotion control, natural breathing, and multilingual support (Hindi + English).

**Plan required:** **Scale** ($330/mo) — includes 2M chars/month, Professional Voice Clone, priority rendering

**Sign up:** `elevenlabs.io` → Sign Up → Upgrade to Scale plan

**Keys needed:**

| Variable | Value Format | Where Set |
|----------|-------------|-----------|
| `ELEVENLABS_API_KEY` | `sk_...` (32 chars) | `functions/.env` + Secret Manager |
| `ELEVENLABS_VOICE_ID` | UUID format | `functions/.env` + Secret Manager |
| `ELEVENLABS_MODEL_ID` | `eleven_multilingual_v2` | `functions/.env` |

**How to get Voice ID:**
1. Log in → **Voices** → **Add Voice** → **Professional Voice Clone**
2. Upload 2–3 hours of clean training audio (studio quality, no background noise)
3. Wait for clone processing (24–48 hours)
4. Go to **Voices** → click your clone → copy the Voice ID from the URL or API

**Voice settings for 10/10 quality:**
```json
{
  "stability": 0.60,
  "similarity_boost": 0.75,
  "style": 0.40,
  "use_speaker_boost": true
}
```

**API call example:**
```bash
POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}
xi-api-key: {ELEVENLABS_API_KEY}
{
  "text": "[serious] Today's top story...",
  "model_id": "eleven_multilingual_v2",
  "voice_settings": { "stability": 0.6, "similarity_boost": 0.75, "style": 0.4 }
}
```

**Notes:**
- Enable **Professional Voice Clone** add-on (included in Scale)
- Use `eleven_multilingual_v2` for Hindi — best Indian language support
- Emotion tags in text affect delivery — test each emotion variant before production

---

## 3. HeyGen

**Used for:** Rendering a 4K avatar video with gestures, eye contact, and body language synchronized to the ElevenLabs audio.

**Plan required:** **Enterprise** ($750–1,500/mo depending on credits) — required for API access, custom avatars, 4K output, and webhook support

**Sign up:** `heygen.com` → Contact Sales for Enterprise API access

**Keys needed:**

| Variable | Value Format | Where Set |
|----------|-------------|-----------|
| `HEYGEN_API_KEY` | UUID format | `functions/.env` + Secret Manager |
| `HEYGEN_AVATAR_ID` | UUID format | `functions/.env` + Secret Manager |
| `HEYGEN_WEBHOOK_SECRET` | 32-char hex | `functions/.env` + Secret Manager |

**Base URL:** `https://api.heygen.com/v2`

**How to get Avatar ID:**
1. Enterprise account setup call with HeyGen team
2. Submit studio shoot footage (4K/60fps, 30–60 min, multiple emotions/gestures)
3. HeyGen trains custom avatar (1–2 weeks)
4. Avatar ID provided in dashboard or via `GET /v2/avatars`

**How to get Webhook Secret:**
1. HeyGen Dashboard → Settings → Webhooks
2. Add webhook URL: `https://us-central1-growuni-video-studio.cloudfunctions.net/onHeyGenWebhook`
3. Copy the signing secret

**Video generation payload:**
```json
{
  "video_inputs": [{
    "character": {
      "type": "avatar",
      "avatar_id": "{HEYGEN_AVATAR_ID}",
      "avatar_style": "normal"
    },
    "voice": {
      "type": "audio",
      "audio_url": "https://s3.ap-south-1.amazonaws.com/...presigned-url..."
    },
    "background": {
      "type": "color",
      "value": "#1a1a2e"
    }
  }],
  "dimension": { "width": 1920, "height": 1080 },
  "aspect_ratio": "16:9",
  "callback_id": "{jobId}"
}
```

**Notes:**
- Rendering is async — 5–15 min for a 60s video
- Webhook delivers completion with download URL
- Pass the ElevenLabs .mp3 URL as audio input for perfect voice match
- Request gesture metadata support from HeyGen team for body language control

---

## 4. Sync Labs

**Used for:** Mandatory lip-sync enhancement pass on every video. Takes HeyGen output from ~7/10 to 9.5/10 sync accuracy. Non-negotiable for 10/10 quality.

**Plan required:** **Pro** ($100/mo) — includes API access, v2 model, priority queue

**Sign up:** `synclabs.so` → Request API Access → Upgrade to Pro

**Keys needed:**

| Variable | Value Format | Where Set |
|----------|-------------|-----------|
| `SYNCLABS_API_KEY` | `sl_...` | `functions/.env` + Secret Manager |

**Base URL:** `https://api.synclabs.so`

**Lip sync request:**
```bash
POST https://api.synclabs.so/lipsync
x-api-key: {SYNCLABS_API_KEY}
{
  "videoUrl": "https://...heygen-output-presigned...",
  "audioUrl": "https://...elevenlabs-output-presigned...",
  "model": "wav2lip++",        # highest quality
  "synergize": true,           # enhanced sync
  "webhookUrl": null           # use polling
}
```

**Polling:**
```bash
GET https://api.synclabs.so/lipsync/{id}
→ { "status": "pending" | "processing" | "completed" | "failed", "videoUrl": "..." }
```

**Notes:**
- Use `wav2lip++` model (Pro plan) — not the free `wav2lip` model
- Processing: ~1–3× real-time (60s video → 1–3 min)
- Always pass ElevenLabs audio (not HeyGen's internal audio) for consistent sync
- Optimized for Hindi: test with sample Hindi audio before production

---

## 5. Rask.ai

**Used for:** Dubbing the final English video into Hindi and other Indian regional languages with voice cloning and lip-sync.

**Plan required:** **Business** ($140/mo) — API access, 10 languages, voice cloning in dubbing

**Sign up:** `rask.ai` → Sign Up → Business plan

**Keys needed:**

| Variable | Value Format | Where Set |
|----------|-------------|-----------|
| `RASK_API_KEY` | Bearer token | `functions/.env` + Secret Manager |

**Supported target languages:**
`hi` (Hindi), `ta` (Tamil), `te` (Telugu), `bn` (Bengali), `mr` (Marathi), `gu` (Gujarati), `kn` (Kannada), `ml` (Malayalam), `pa` (Punjabi), `or` (Odia)

**Usage:**
- Only triggered when job `language = 'both'`
- Input: final English video post-lip-sync
- Output: new video with dubbed audio track

**Notes:**
- Rask.ai adds their own lip-sync on the dubbed track
- Keep original English audio track as fallback
- Test Hindi output quality before enabling in production

---

## 6. NewsAPI

**Used for:** Automatic fetching of top India headlines every 15 minutes, with category filtering for news video production.

**Plan required:** **Business** ($449/mo) — required for `/top-headlines` endpoint, 500k requests/month, commercial use

**Sign up:** `newsapi.org` → Get API Key → Upgrade to Business

**Keys needed:**

| Variable | Value Format | Where Set |
|----------|-------------|-----------|
| `NEWSAPI_KEY` | 32-char hex | `functions/.env` + Secret Manager |

**Endpoints used:**
```bash
# Top headlines India (all categories)
GET https://newsapi.org/v2/top-headlines?country=in&apiKey={key}&pageSize=100

# By category
GET https://newsapi.org/v2/top-headlines?country=in&category=business&apiKey={key}

# Categories: general, business, sports, entertainment, science, technology, health
```

**Notes:**
- Business plan required for server-side requests (Developer plan blocks server IPs)
- Fetched every 15 min via Cloud Scheduler → Cloud Function
- Deduplicate by article URL before processing
- Supplement with PTI and ANI RSS feeds (free) for broader coverage

---

## 7. AWS S3 + IAM

**Used for:** Storing all video and audio assets across the entire pipeline — from raw audio to final post-produced video.

**Bucket name:** `growuni-video-studio-assets`
**Region:** `ap-south-1` (Mumbai)

**Sign up:** `console.aws.amazon.com` → Create Account (or use existing)

**Setup steps:**

1. **Create S3 bucket:**
   - Name: `growuni-video-studio-assets`
   - Region: `ap-south-1`
   - Block all public access: **ON**
   - Server-side encryption: SSE-S3 (`AES256`)
   - Versioning: OFF (saves cost)
   - Lifecycle rule: delete objects in `tmp/` prefix after 24 hours

2. **Create IAM user:** `growuni-video-studio-service`

3. **Attach inline policy:**
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "S3BucketAccess",
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:ListBucket",
        "s3:GetObjectAttributes"
      ],
      "Resource": [
        "arn:aws:s3:::growuni-video-studio-assets",
        "arn:aws:s3:::growuni-video-studio-assets/*"
      ]
    }
  ]
}
```

4. **Create access key:**
   - IAM → Users → `growuni-video-studio-service` → Security credentials
   - Create access key → "Application running outside AWS"
   - Download CSV immediately

**Keys needed:**

| Variable | Value | Where Set |
|----------|-------|-----------|
| `AWS_ACCESS_KEY_ID` | `AKIA...` | `functions/.env` + `cloud-run/.env` + Secret Manager |
| `AWS_SECRET_ACCESS_KEY` | 40-char string | `functions/.env` + `cloud-run/.env` + Secret Manager |
| `AWS_REGION` | `ap-south-1` | `functions/.env` + `cloud-run/.env` |
| `S3_BUCKET_NAME` | `growuni-video-studio-assets` | `functions/.env` + `cloud-run/.env` |

---

## 8. AWS CloudFront

**Used for:** CDN delivery of final videos to the dashboard and operators, using signed URLs (15-min TTL for QC preview, 24-hr TTL for downloads).

**Setup steps:**

1. **Generate RSA key pair** (local):
```bash
openssl genrsa -out cloudfront-private-key.pem 2048
openssl rsa -pubout -in cloudfront-private-key.pem -out cloudfront-public-key.pem
# Store private key in Secret Manager; delete local copies after
```

2. **Upload public key to CloudFront:**
   - AWS Console → CloudFront → **Key management** → **Public keys** → Create public key
   - Paste content of `cloudfront-public-key.pem`
   - Copy the **Key Pair ID** (starts with `APKA`)

3. **Create Key Group:**
   - CloudFront → Key management → Key groups → Create → add your key

4. **Create CloudFront distribution:**
   - Origin: S3 bucket `growuni-video-studio-assets`
   - Origin Access: **Origin Access Control (OAC)** — not legacy OAI
   - Viewer protocol policy: Redirect HTTP to HTTPS
   - Cache policy: CachingOptimized
   - Restrict viewer access: **Yes** → Trusted key group → your key group
   - Update S3 bucket policy with OAC policy from CloudFront console

**Keys needed:**

| Variable | Value | Where Set |
|----------|-------|-----------|
| `CLOUDFRONT_DOMAIN` | `d1abc123.cloudfront.net` | `functions/.env` + Secret Manager |
| `CLOUDFRONT_KEY_PAIR_ID` | `APKA...` | `functions/.env` + Secret Manager |
| `CLOUDFRONT_PRIVATE_KEY` | Full PEM content | Secret Manager only (never .env) |
| `NEXT_PUBLIC_CLOUDFRONT_DOMAIN` | `d1abc123.cloudfront.net` | `web/.env.local` |

---

## 9. Firebase Admin SDK

**Used for:** Server-side Firestore reads/writes, Auth token verification, and Secret Manager access from Cloud Functions.

**How to obtain:**
1. Firebase Console → Project: `growuni-video-studio`
2. **Project Settings** (gear icon) → **Service accounts** tab
3. **Generate new private key** → download JSON
4. Store JSON content in Secret Manager as `FIREBASE_SERVICE_ACCOUNT_JSON`

**Keys needed:**

| Variable | Value | Where Set |
|----------|-------|-----------|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Full JSON string | Local: `GOOGLE_APPLICATION_CREDENTIALS` env var pointing to file |

**Production note:** Cloud Functions auto-use Application Default Credentials — no service account JSON needed in production. Only required for local development.

**Local setup:**
```bash
export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/gcloud/growuni-video-studio-sa.json"
```

---

## 10. Firebase Client Config (Dashboard)

**Used for:** Next.js dashboard — Firebase Auth login, Firestore real-time listeners, HTTPS callable functions.

**How to obtain:**
1. Firebase Console → `growuni-video-studio` → Project Settings
2. **General** tab → **Your apps** → Web app → `</>` icon
3. Click **Add app** if none exists → name it `dashboard`
4. Copy all values from the `firebaseConfig` object

**Keys needed (all public — safe for client bundle):**

| Variable | Example Value |
|----------|--------------|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | `AIzaSy...` |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `growuni-video-studio.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `growuni-video-studio` |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | `growuni-video-studio.appspot.com` |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | `1234567890` |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | `1:123:web:abc` |
| `NEXT_PUBLIC_CLOUDFRONT_DOMAIN` | `d1abc.cloudfront.net` |

**Note:** These are intentionally public. Firebase Security Rules (not these keys) protect your data.

---

## 11. Cloud Run Authentication Secret

**Used for:** Authenticating HTTP requests from Cloud Functions to Cloud Run, and Cloud Run callbacks back to Cloud Functions.

**Generate:**
```bash
openssl rand -hex 32
# Example output: a3f8c2d1e9b4...
```

**Keys needed:**

| Variable | Set In | Purpose |
|----------|--------|---------|
| `CLOUD_RUN_API_KEY` | `functions/.env` + Secret Manager | Verify incoming callbacks from Cloud Run |
| `CLOUD_RUN_API_KEY` | Cloud Run env vars (GCP Console) | Sign outgoing callbacks to Cloud Functions |
| `CLOUD_RUN_SERVICE_URL` | `functions/.env` + Secret Manager | `https://video-processor-xxx-uc.a.run.app` |

---

## Firebase Secret Manager — Production Setup

Store every secret using the gcloud CLI:

```bash
PROJECT="growuni-video-studio"

# Store a secret
echo -n "YOUR_VALUE_HERE" | gcloud secrets create SECRET_NAME \
  --data-file=- \
  --project=$PROJECT

# Grant Cloud Functions service account access
SA="$PROJECT@appspot.gserviceaccount.com"
gcloud secrets add-iam-policy-binding SECRET_NAME \
  --member="serviceAccount:$SA" \
  --role="roles/secretmanager.secretAccessor" \
  --project=$PROJECT
```

**Secrets to create:**
```
ANTHROPIC_API_KEY
ELEVENLABS_API_KEY
ELEVENLABS_VOICE_ID
ELEVENLABS_MODEL_ID
HEYGEN_API_KEY
HEYGEN_AVATAR_ID
HEYGEN_WEBHOOK_SECRET
SYNCLABS_API_KEY
RASK_API_KEY
NEWSAPI_KEY
AWS_ACCESS_KEY_ID
AWS_SECRET_ACCESS_KEY
CLOUDFRONT_DOMAIN
CLOUDFRONT_KEY_PAIR_ID
CLOUDFRONT_PRIVATE_KEY
CLOUD_RUN_SERVICE_URL
CLOUD_RUN_API_KEY
```

**Access in Cloud Functions:**
```typescript
import { defineSecret } from 'firebase-functions/params';

const anthropicKey = defineSecret('ANTHROPIC_API_KEY');

export const generateScript = onCall(
  { secrets: [anthropicKey] },
  async (request) => {
    const key = anthropicKey.value();
    // use key
  }
);
```

---

## Local .env Templates

### `functions/.env`

```bash
# ── Anthropic ──────────────────────────────────────────────
ANTHROPIC_API_KEY=sk-ant-api03-

# ── ElevenLabs ─────────────────────────────────────────────
ELEVENLABS_API_KEY=sk_
ELEVENLABS_VOICE_ID=
ELEVENLABS_MODEL_ID=eleven_multilingual_v2

# ── HeyGen ─────────────────────────────────────────────────
HEYGEN_API_KEY=
HEYGEN_AVATAR_ID=
HEYGEN_WEBHOOK_SECRET=

# ── Sync Labs ──────────────────────────────────────────────
SYNCLABS_API_KEY=sl_

# ── Rask.ai ────────────────────────────────────────────────
RASK_API_KEY=

# ── NewsAPI ────────────────────────────────────────────────
NEWSAPI_KEY=

# ── AWS ────────────────────────────────────────────────────
AWS_ACCESS_KEY_ID=AKIA
AWS_SECRET_ACCESS_KEY=
AWS_REGION=ap-south-1
S3_BUCKET_NAME=growuni-video-studio-assets

# ── CloudFront ─────────────────────────────────────────────
CLOUDFRONT_DOMAIN=
CLOUDFRONT_KEY_PAIR_ID=APKA
CLOUDFRONT_PRIVATE_KEY=

# ── Cloud Run ──────────────────────────────────────────────
CLOUD_RUN_SERVICE_URL=https://video-processor-xxx-uc.a.run.app
CLOUD_RUN_API_KEY=
```

### `cloud-run/.env`

```bash
# ── AWS ────────────────────────────────────────────────────
AWS_ACCESS_KEY_ID=AKIA
AWS_SECRET_ACCESS_KEY=
AWS_REGION=ap-south-1
S3_BUCKET_NAME=growuni-video-studio-assets

# ── Auth ───────────────────────────────────────────────────
CLOUD_RUN_API_KEY=

# ── Service ────────────────────────────────────────────────
PORT=8080
FUNCTIONS_CALLBACK_BASE_URL=https://us-central1-growuni-video-studio.cloudfunctions.net
```

### `web/.env.local`

```bash
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=growuni-video-studio.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=growuni-video-studio
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=growuni-video-studio.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_CLOUDFRONT_DOMAIN=
```

---

## Monthly Cost Summary

| Service | Plan / Pricing | Est. Monthly (3,000 videos) |
|---------|---------------|---------------------------|
| Anthropic Claude | Pay-as-you-go | ~$105 |
| ElevenLabs | Scale $330/mo | $330 |
| HeyGen | Enterprise $750–1,500/mo | $750–$1,500 |
| Sync Labs | Pro $100/mo | $100 |
| Rask.ai | Business $140/mo | $140 |
| NewsAPI | Business $449/mo | $449 |
| AWS S3 + CloudFront | Pay-as-you-go | ~$50 |
| Google Cloud Run | Pay-as-you-go (~$0.04/job) | ~$120 |
| Firebase Functions | Blaze PAYG | ~$30 |
| Cloud Tasks | PAYG | ~$5 |
| **Total** | | **~$2,079–$2,829/month** |
