# GrowUni Video Studio — Deployment Checklist

Complete step-by-step guide to deploy the system from zero to first production video.
Work through each section in order — later sections depend on earlier ones.

**Time estimate:** 3–5 days total (dominated by HeyGen avatar training: 1–2 weeks).
Start the HeyGen studio shoot and avatar submission on Day 1 so training runs in parallel.

---

## Table of Contents

1. [Pre-Deployment Requirements](#1-pre-deployment-requirements)
2. [Step-by-Step Deployment](#2-step-by-step-deployment)
3. [API Key Setup](#3-api-key-setup)
4. [First Video Test](#4-first-video-test)
5. [Go-Live Checklist](#5-go-live-checklist)

---

## 1. Pre-Deployment Requirements

Complete everything in this section before starting deployment. Items marked **[BLOCKING]** must be done first.

### 1.1 Accounts to Create

| # | Service | URL | Plan | Approx. Wait | Status |
|---|---------|-----|------|-------------|--------|
| 1 | Google Cloud / Firebase | console.firebase.google.com | Blaze (PAYG) | Instant | [ ] |
| 2 | AWS | console.aws.amazon.com | PAYG | Instant | [ ] |
| 3 | Anthropic | console.anthropic.com | PAYG | Instant | [ ] |
| 4 | ElevenLabs | elevenlabs.io | Scale ($330/mo) | Instant | [ ] |
| 5 | **HeyGen [BLOCKING]** | heygen.com | Enterprise (contact sales) | **1–3 business days** | [ ] |
| 6 | Sync Labs | synclabs.so | Pro ($100/mo) | Instant | [ ] |
| 7 | Rask.ai | rask.ai | Business ($140/mo) | Instant | [ ] |
| 8 | NewsAPI | newsapi.org | Business ($449/mo) | Instant | [ ] |

> **HeyGen note:** Enterprise API access requires a sales call. Contact `enterprise@heygen.com` or use the website chat on Day 1. Avatar training after the studio shoot takes an additional 1–2 weeks.

### 1.2 All API Keys Needed

Collect every value below before starting deployment.

**Google Cloud / Firebase**
- [ ] Firebase project ID (`growuni-video-studio`)
- [ ] Firebase web app config (7 values: apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId)
- [ ] Service account JSON (for local development)

**AWS**
- [ ] AWS Access Key ID (created in §2.3)
- [ ] AWS Secret Access Key (created in §2.3)
- [ ] CloudFront Key Pair ID (created in §2.4)
- [ ] CloudFront Private Key PEM (created in §2.4)
- [ ] CloudFront domain (`d1xxxxxxxxx.cloudfront.net`)
- [ ] S3 bucket name (`growuni-video-studio`)

**AI Services**
- [ ] `ANTHROPIC_API_KEY` — `sk-ant-api03-...`
- [ ] `ELEVENLABS_API_KEY` — `sk_...`
- [ ] `ELEVENLABS_VOICE_ID` — UUID (after voice clone training)
- [ ] `HEYGEN_API_KEY` — UUID
- [ ] `HEYGEN_AVATAR_ID` — UUID (after avatar training)
- [ ] `HEYGEN_WEBHOOK_SECRET` — 32-char hex
- [ ] `SYNCLABS_API_KEY` — `sl_...`
- [ ] `RASK_API_KEY` — Bearer token
- [ ] `NEWSAPI_KEY` — 32-char hex

**Internal**
- [ ] `CLOUD_RUN_API_KEY` — generate: `openssl rand -hex 32`

### 1.3 GCP Access Requirements

- [ ] GCP project created: `growuni-video-studio`
- [ ] Billing account linked (required for Blaze plan)
- [ ] APIs to enable (done in §2.1):
  - Cloud Functions API
  - Cloud Run API
  - Cloud Build API
  - Cloud Scheduler API
  - Cloud Tasks API
  - Secret Manager API
  - Artifact Registry API
- [ ] `gcloud` CLI installed and authenticated: `gcloud auth login`
- [ ] Firebase CLI installed: `npm install -g firebase-tools`
- [ ] Node.js 18+ installed (for Functions deployment)
- [ ] Docker installed (for Cloud Run deployment)

### 1.4 AWS Access Requirements

- [ ] AWS CLI installed: `brew install awscli` (macOS)
- [ ] AWS account authenticated: `aws configure`
- [ ] Region set to `ap-south-1` (Mumbai)
- [ ] Sufficient IAM permissions to create: S3 buckets, IAM users, IAM policies, CloudFront distributions

### 1.5 Avatar Studio Shoot Requirements **[BLOCKING — Start Day 1]**

This is the longest dependency in the entire system. Book and complete the shoot before anything else.

**Shoot specs for HeyGen custom avatar:**

| Requirement | Spec |
|-------------|------|
| Camera | 4K/60fps minimum (Sony A7 series, RED, or equivalent) |
| Resolution | 3840×2160 (4K) — HeyGen downsamples; more detail = better avatar |
| Background | Solid green screen or solid neutral grey/white — no patterns |
| Framing | Mid-shot: head to just below chest, centred, eye-level |
| Lighting | Softbox key light at 45°, fill light opposite, no harsh shadows on face |
| Audio | Lavalier mic or directional mic — clean room, no echo |
| Duration | **Minimum 30 minutes of usable footage; 60 minutes recommended** |

**Content to record (all in one session):**

```
1. NEUTRAL STANDING — 10 min
   - Speak naturally about any topic (read news articles aloud)
   - Include natural head nods, blinks, micro-expressions
   - Vary speaking pace — slow, medium, fast
   - Minimal arm movement

2. EMOTIONS — 5 min each
   - Serious / authoritative (news delivery tone)
   - Excited / upbeat (sports scores, good news)
   - Concerned / grave (serious breaking news)
   - Casual / conversational (lifestyle content)

3. GESTURES — 5 min
   - Natural hand gestures while explaining concepts
   - Pointing left/right (for graphics that will be added in post)
   - Nodding agreement, shaking head disagreement

4. SILENCE HOLDS — 2 min
   - Stand still, natural resting expression, no talking
   - Used by HeyGen for idle state / gap filling

5. HINDI DELIVERY — 10 min (if Hindi videos planned)
   - Same content as English but in Hindi
   - Helps HeyGen tune mouth shapes for Hindi phonemes
```

**After the shoot:**
- [ ] Export footage as MP4 (H.264 or ProRes) — NO compression artifacts
- [ ] Trim to remove unusable takes (camera adjustments, coughs, etc.)
- [ ] Upload to HeyGen Enterprise dashboard → Avatar → Create Custom Avatar
- [ ] Note: HeyGen training takes **7–14 business days**
- [ ] Save the `HEYGEN_AVATAR_ID` from the dashboard when training completes

---

## 2. Step-by-Step Deployment

### Step 2.1 — Firebase Project Setup

**Estimated time: 30 minutes**

```bash
# 1. Install Firebase CLI (if not already installed)
npm install -g firebase-tools

# 2. Log in
firebase login

# 3. Create project (or link existing)
firebase projects:create growuni-video-studio --display-name "GrowUni Video Studio"

# 4. Set as active project
firebase use growuni-video-studio
```

**Enable required GCP APIs:**
```bash
gcloud config set project growuni-video-studio

gcloud services enable \
  cloudfunctions.googleapis.com \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  cloudscheduler.googleapis.com \
  cloudtasks.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  firebase.googleapis.com \
  firestore.googleapis.com
```

**Create Firestore database:**
```bash
# In Firebase Console: Firestore Database → Create database
# Mode: Native mode
# Location: nam5 (United States, multi-region)
```

Or via CLI:
```bash
gcloud firestore databases create \
  --location=nam5 \
  --type=firestore-native \
  --project=growuni-video-studio
```

**Verification:**
```bash
firebase projects:list
# Should show: growuni-video-studio (current)

gcloud services list --enabled | grep -E "run|functions|secretmanager|cloudtasks"
# Should list all 4 services as ENABLED
```

---

### Step 2.2 — Firebase Web App & Auth Setup

**Estimated time: 20 minutes**

1. Go to Firebase Console → Project Settings → General → Your apps
2. Click **Add app** → Web (`</>`)
3. Name it `dashboard` → Register app
4. Copy the `firebaseConfig` object — you'll need all 7 values for `web/.env.local`

**Set up Authentication:**
1. Firebase Console → Authentication → Get Started
2. Enable **Email/Password** sign-in method
3. Add your operator email accounts under Authentication → Users → Add user

**Create initial admin whitelist in Firestore:**
```
Collection: admins
Document ID: your-email@company.com
Fields: { email: "your-email@company.com", role: "admin", createdAt: <timestamp> }
```

**Verification:**
```bash
# Confirm Auth is enabled
firebase auth:export --project growuni-video-studio /tmp/auth-test.json 2>&1
# Should succeed without error (empty if no users yet)
```

---

### Step 2.3 — AWS S3 Bucket Setup

**Estimated time: 20 minutes**

```bash
# Set your AWS region
export AWS_DEFAULT_REGION=ap-south-1

# Run the automated setup script
chmod +x scripts/create-s3-bucket.sh
./scripts/create-s3-bucket.sh
```

The script will:
- Create the `growuni-video-studio` bucket in `ap-south-1`
- Block all public access
- Enable SSE-S3 encryption
- Create lifecycle rule (delete `tmp/` after 24h)
- Set CORS policy
- Initialize folder structure with `.keep` files

**Verification:**
```bash
aws s3 ls s3://growuni-video-studio/
# Should list: assets/, jobs/, tmp/

aws s3api get-bucket-encryption --bucket growuni-video-studio
# Should show: SSEAlgorithm: AES256

aws s3api get-public-access-block --bucket growuni-video-studio
# Should show all four: true
```

---

### Step 2.4 — AWS IAM User & CloudFront Setup

**Estimated time: 30 minutes**

**Create IAM user:**
```bash
chmod +x scripts/create-iam-user.sh
./scripts/create-iam-user.sh
```

The script creates `video-studio-service` user with scoped S3 permissions and prints credentials. **Save them immediately — they are shown only once.**

**Generate CloudFront key pair:**
```bash
# Generate RSA key pair locally
openssl genrsa -out /tmp/cloudfront-private-key.pem 2048
openssl rsa -pubout \
  -in /tmp/cloudfront-private-key.pem \
  -out /tmp/cloudfront-public-key.pem

# Read the public key content
cat /tmp/cloudfront-public-key.pem
```

**Upload public key to CloudFront (AWS Console):**
1. AWS Console → CloudFront → Key management → **Public keys** → Create public key
2. Name: `growuni-video-studio-key`
3. Paste content of `cloudfront-public-key.pem`
4. Save the **Key Pair ID** (format: `APKA...`)

**Create Key Group:**
1. CloudFront → Key management → **Key groups** → Create key group
2. Name: `growuni-video-studio-keygroup`
3. Add your public key → Create

**Create CloudFront distribution:**
1. CloudFront → Create distribution
2. Origin domain: select `growuni-video-studio.s3.ap-south-1.amazonaws.com`
3. Origin access: **Origin Access Control (OAC)** → Create new OAC
4. Viewer protocol: Redirect HTTP to HTTPS
5. Cache policy: CachingOptimized
6. Restrict viewer access: **Yes** → Trusted key groups → your key group
7. Price class: **Price Class 200** (US, Europe, Asia)
8. Create distribution → note the domain name (`d1xxxxx.cloudfront.net`)
9. **Copy the S3 bucket policy** shown after creation and apply it to your bucket:

```bash
# Apply OAC bucket policy (replace policy content from CloudFront console)
aws s3api put-bucket-policy \
  --bucket growuni-video-studio \
  --policy file://cloudfront-bucket-policy.json
```

**Store private key securely — delete local copies:**
```bash
# Store private key content — you'll add to Secret Manager in §3
cat /tmp/cloudfront-private-key.pem

# Delete local copies
rm /tmp/cloudfront-private-key.pem /tmp/cloudfront-public-key.pem
```

**Verification:**
```bash
aws cloudfront list-distributions \
  --query "DistributionList.Items[*].{Domain:DomainName,Status:Status}"
# Should show your distribution with Status: Deployed (takes 5-10 min)
```

---

### Step 2.5 — Store All Secrets in Firebase Secret Manager

**Estimated time: 30 minutes**

```bash
export PROJECT="growuni-video-studio"

# Helper function
store_secret() {
  local name=$1
  local value=$2
  echo -n "$value" | gcloud secrets create "$name" \
    --data-file=- \
    --project="$PROJECT" 2>/dev/null \
  || echo -n "$value" | gcloud secrets versions add "$name" \
      --data-file=- \
      --project="$PROJECT"
}

# AI Services
store_secret ANTHROPIC_API_KEY       "sk-ant-api03-YOUR_KEY"
store_secret ELEVENLABS_API_KEY      "sk_YOUR_KEY"
store_secret ELEVENLABS_VOICE_ID     "YOUR_VOICE_UUID"
store_secret ELEVENLABS_MODEL_ID     "eleven_multilingual_v2"
store_secret HEYGEN_API_KEY          "YOUR_HEYGEN_UUID"
store_secret HEYGEN_AVATAR_ID        "YOUR_AVATAR_UUID"
store_secret HEYGEN_WEBHOOK_SECRET   "YOUR_32_CHAR_HEX"
store_secret SYNCLABS_API_KEY        "sl_YOUR_KEY"
store_secret RASK_API_KEY            "YOUR_RASK_TOKEN"
store_secret NEWSAPI_KEY             "YOUR_NEWSAPI_HEX"

# AWS
store_secret AWS_ACCESS_KEY_ID       "AKIA_YOUR_KEY"
store_secret AWS_SECRET_ACCESS_KEY   "YOUR_SECRET"
store_secret AWS_REGION              "ap-south-1"
store_secret S3_BUCKET_NAME         "growuni-video-studio"
store_secret CLOUDFRONT_DOMAIN       "d1xxxxx.cloudfront.net"
store_secret CLOUDFRONT_KEY_PAIR_ID  "APKAxxxxxxxxx"
store_secret CLOUDFRONT_PRIVATE_KEY  "$(cat /path/to/private-key.pem)"

# Internal
store_secret CLOUD_RUN_API_KEY       "$(openssl rand -hex 32)"
# Note CLOUD_RUN_SERVICE_URL — set this AFTER Cloud Run deploy in Step 2.7
```

**Grant Functions service account access to all secrets:**
```bash
SA="${PROJECT}@appspot.gserviceaccount.com"

for secret in \
  ANTHROPIC_API_KEY ELEVENLABS_API_KEY ELEVENLABS_VOICE_ID ELEVENLABS_MODEL_ID \
  HEYGEN_API_KEY HEYGEN_AVATAR_ID HEYGEN_WEBHOOK_SECRET \
  SYNCLABS_API_KEY RASK_API_KEY NEWSAPI_KEY \
  AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_REGION S3_BUCKET_NAME \
  CLOUDFRONT_DOMAIN CLOUDFRONT_KEY_PAIR_ID CLOUDFRONT_PRIVATE_KEY \
  CLOUD_RUN_SERVICE_URL CLOUD_RUN_API_KEY
do
  gcloud secrets add-iam-policy-binding "$secret" \
    --member="serviceAccount:${SA}" \
    --role="roles/secretmanager.secretAccessor" \
    --project="$PROJECT"
done
```

**Verification:**
```bash
gcloud secrets list --project=$PROJECT
# Should list all 19 secrets

gcloud secrets versions access latest \
  --secret=ANTHROPIC_API_KEY \
  --project=$PROJECT
# Should print your key (confirms access works)
```

---

### Step 2.6 — Deploy Firebase Cloud Functions

**Estimated time: 15–25 minutes**

```bash
cd functions

# Install dependencies
npm install

# Build TypeScript
npm run build

# Verify build succeeds with no errors
npx tsc --noEmit
```

**Set up local environment for testing (optional — skip for direct deploy):**
```bash
cp .env.example .env
# Fill in all values from §1.2
```

**Deploy all functions:**
```bash
cd ..
firebase deploy --only functions --project growuni-video-studio
```

**Deploy specific function groups if needed:**
```bash
firebase deploy --only functions:ingestNews,functions:onJobCreated \
  --project growuni-video-studio
```

**Configure HeyGen webhook URL:**
After deploy, note the `webhookHeyGen` URL from the output:
```
✔  functions[webhookHeyGen(us-central1)]: ...
    Function URL: https://us-central1-growuni-video-studio.cloudfunctions.net/webhookHeyGen
```

1. HeyGen Dashboard → Settings → Webhooks
2. Add webhook URL: the `webhookHeyGen` URL above
3. Copy the signing secret → store as `HEYGEN_WEBHOOK_SECRET` in Secret Manager

**Verification:**
```bash
firebase functions:list --project growuni-video-studio
# Should list all exported functions with their trigger type

# Test the health of a callable function
curl -X POST \
  "https://us-central1-growuni-video-studio.cloudfunctions.net/createJob" \
  -H "Content-Type: application/json" \
  -d '{"data": {}}' 2>&1 | head -5
# Expected: UNAUTHENTICATED error (confirms function is deployed and running)
```

---

### Step 2.7 — Deploy Cloud Run Post-Processor

**Estimated time: 20–30 minutes (includes Docker build)**

```bash
cd cloud-run/post-processor

# Retrieve the CLOUD_RUN_API_KEY you stored in Secret Manager
CLOUD_RUN_API_KEY=$(gcloud secrets versions access latest \
  --secret=CLOUD_RUN_API_KEY \
  --project=growuni-video-studio)

# Deploy (builds container via Cloud Build — no local Docker needed)
chmod +x deploy.sh
./deploy.sh
```

The deploy script runs:
```
gcloud run deploy video-processor \
  --source . \
  --region us-central1 \
  --platform managed \
  --cpu 4 \
  --memory 8Gi \
  --timeout 3600 \
  --min-instances 0 \
  --max-instances 10 \
  --no-allow-unauthenticated \
  --set-secrets ...
```

**After deploy, save the service URL:**
```bash
SERVICE_URL=$(gcloud run services describe video-processor \
  --region us-central1 \
  --format="value(status.url)")

echo "Cloud Run URL: $SERVICE_URL"

# Store in Secret Manager
echo -n "$SERVICE_URL" | gcloud secrets versions add CLOUD_RUN_SERVICE_URL \
  --data-file=- \
  --project=growuni-video-studio
```

**Grant Functions service account permission to invoke Cloud Run:**
```bash
SA="growuni-video-studio@appspot.gserviceaccount.com"

gcloud run services add-iam-policy-binding video-processor \
  --region us-central1 \
  --member="serviceAccount:${SA}" \
  --role="roles/run.invoker"
```

**Verification:**
```bash
# Health check (Cloud Run is public for /health — update if restricted)
curl "${SERVICE_URL}/health"
# Expected: { "status": "ok", "uptime_seconds": ... }

gcloud run services list --region us-central1
# Should show: video-processor  READY
```

---

### Step 2.8 — Upload Static Assets to S3

**Estimated time: 30–60 minutes (depends on asset preparation)**

See `docs/ASSET_REQUIREMENTS.md` for full technical specs for each asset.

**Minimum required assets for first test:**
- [ ] `growuni_logo.png` — 1080×1920 canvas, logo in corner, transparent background
- [ ] `broadcast.cube` — color LUT (identity LUT works for testing — see ASSET_REQUIREMENTS.md)
- [ ] `room_tone.wav` — 10s of silent/ambient room audio at -60 LUFS

**Highly recommended (gracefully skipped if missing):**
- [ ] `intro_news.mp4` — 2–3s branded news opener, 1080×1920 vertical
- [ ] `intro_exam.mp4` — 2–3s branded exam opener, 1080×1920 vertical
- [ ] `outro_growuni.mp4` — 3–5s branded outro with subscribe CTA, 1080×1920 vertical

**Upload assets:**
```bash
chmod +x scripts/upload-assets.sh

# Dry run first (shows what would be uploaded)
./scripts/upload-assets.sh --assets-dir ./local-assets --dry-run

# Upload for real
./scripts/upload-assets.sh --assets-dir ./local-assets
```

**Generate a test identity LUT (if you don't have a real LUT yet):**
```python
# Run this Python script to generate a no-op broadcast.cube
import numpy as np

size = 33
with open("broadcast.cube", "w") as f:
    f.write("LUT_3D_SIZE 33\n")
    for b in np.linspace(0, 1, size):
        for g in np.linspace(0, 1, size):
            for r in np.linspace(0, 1, size):
                f.write(f"{r:.6f} {g:.6f} {b:.6f}\n")
```

**Verification:**
```bash
aws s3 ls s3://growuni-video-studio/assets/ --recursive | head -20
# Should show uploaded asset files

# Spot check a file
aws s3api head-object \
  --bucket growuni-video-studio \
  --key assets/brand/growuni_logo.png
# Should return metadata (size, content-type, last-modified)
```

---

### Step 2.9 — Deploy Next.js Dashboard

**Estimated time: 20 minutes**

**Create environment file:**
```bash
cd web
cp .env.example .env.local   # if .env.example exists, otherwise create:
```

```bash
cat > web/.env.local << 'EOF'
NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSy_YOUR_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=growuni-video-studio.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=growuni-video-studio
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=growuni-video-studio.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=YOUR_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID=1:YOUR_APP_ID
NEXT_PUBLIC_CLOUDFRONT_DOMAIN=d1xxxxx.cloudfront.net
EOF
```

**Test locally first:**
```bash
cd web
npm install
npm run dev
# Open http://localhost:3000 — should show login page
```

**Deploy to Firebase Hosting:**
```bash
cd web
npm run build

cd ..
firebase deploy --only hosting --project growuni-video-studio
```

**Verification:**
```bash
firebase hosting:channel:list --project growuni-video-studio
# Shows live URL

# Open the deployed URL — login with your admin email
# Dashboard should load and show "No jobs yet" (empty state)
```

---

### Step 2.10 — Deploy Firestore Security Rules

**Estimated time: 10 minutes**

```bash
# Review rules before deploying
cat firestore.rules

# Deploy rules and indexes
firebase deploy --only firestore --project growuni-video-studio
```

**Firestore rules must allow:**
- Authenticated admin users: full read/write
- Unauthenticated: no access

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAdmin() {
      return request.auth != null
        && exists(/databases/$(database)/documents/admins/$(request.auth.token.email));
    }
    match /{document=**} {
      allow read, write: if isAdmin();
    }
  }
}
```

**Verification:**
```bash
firebase firestore:rules:get --project growuni-video-studio
# Shows currently deployed rules

# Test from dashboard: should be able to read but not write directly
# (writes go through Cloud Functions callables)
```

---

### Step 2.11 — Configure News Ingestion Scheduler

**Estimated time: 10 minutes**

The `ingestNews` Cloud Scheduler job is automatically created by Firebase when the function is deployed with `onSchedule`. Verify it exists:

```bash
gcloud scheduler jobs list \
  --location us-central1 \
  --project growuni-video-studio
```

Expected output shows `firebase-schedule-ingestNews-us-central1` with schedule `*/15 * * * *`.

**Trigger a manual test run:**
```bash
gcloud scheduler jobs run \
  firebase-schedule-ingestNews-us-central1 \
  --location us-central1 \
  --project growuni-video-studio
```

**Check the function ran successfully:**
```bash
gcloud functions logs read ingestNews \
  --gen2 \
  --region us-central1 \
  --project growuni-video-studio \
  --limit 20
```

**Verification:**
```bash
# Wait 2 minutes after triggering, then check Firestore
# Firebase Console → Firestore → news_queue
# Should contain fetched news articles with status: PENDING_ANALYSIS or ANALYSIS_DONE
```

---

### Step 2.12 — ElevenLabs Voice Clone Setup

**Estimated time: 2–3 days (recording + training)**

This step runs in parallel with HeyGen avatar training.

**Prepare training audio:**
- [ ] Record 2–3 hours of clean speech in a soundproofed room
- [ ] Content: read news articles, textbooks, anything with varied pacing and tone
- [ ] Format: WAV 44.1kHz, 24-bit — no compression artifacts
- [ ] Silence between sentences: 0.5–1.0 seconds
- [ ] No background noise, music, or room echo

**Upload to ElevenLabs:**
1. ElevenLabs → Voices → Add Voice → Professional Voice Clone
2. Upload your audio files (minimum 30 minutes, 2–3 hours recommended)
3. Enable `use_speaker_boost: true` for better quality
4. Submit for training (24–48 hours)

**After training:**
1. Voices → click your cloned voice → copy Voice ID from URL
2. Store in Secret Manager: `store_secret ELEVENLABS_VOICE_ID "YOUR_UUID"`

**Test the voice:**
```bash
VOICE_ID="your-voice-uuid"
API_KEY="your-elevenlabs-key"

curl -X POST \
  "https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}" \
  -H "xi-api-key: ${API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{"text":"Breaking news: GrowUni Video Studio is now live.","model_id":"eleven_multilingual_v2","voice_settings":{"stability":0.6,"similarity_boost":0.75,"style":0.4,"use_speaker_boost":true}}' \
  --output /tmp/test-voice.mp3

# Play the file and verify it sounds like the target speaker
afplay /tmp/test-voice.mp3   # macOS
```

---

## 3. API Key Setup

### 3.1 Where to Get Each Key

| Service | URL | Navigation Path |
|---------|-----|----------------|
| Anthropic | console.anthropic.com | API Keys → Create Key |
| ElevenLabs | elevenlabs.io | Profile → API Keys |
| ElevenLabs Voice ID | elevenlabs.io | Voices → [your voice] → URL contains UUID |
| HeyGen | app.heygen.com | Settings → API → Create API Key |
| HeyGen Avatar ID | app.heygen.com | Avatars → [your avatar] → URL contains UUID |
| HeyGen Webhook Secret | app.heygen.com | Settings → Webhooks → Add Webhook → copy secret |
| Sync Labs | app.synclabs.so | Settings → API Keys |
| Rask.ai | app.rask.ai | Settings → API |
| NewsAPI | newsapi.org | Account → API Key |
| AWS Access Key | console.aws.amazon.com | IAM → Users → video-studio-service → Security credentials |
| CloudFront Key Pair ID | console.aws.amazon.com | CloudFront → Key management → Public keys |
| CloudFront Domain | console.aws.amazon.com | CloudFront → Distributions → [your dist] → Domain name |

### 3.2 How to Update Keys in Secret Manager

**To update a key after initial setup:**
```bash
# Update a secret (creates a new version)
echo -n "NEW_VALUE_HERE" | gcloud secrets versions add SECRET_NAME \
  --data-file=- \
  --project=growuni-video-studio

# Deactivate old versions after confirming new one works
gcloud secrets versions disable VERSION_NUMBER \
  --secret=SECRET_NAME \
  --project=growuni-video-studio
```

**To update a key in the Firestore settings document (via dashboard):**
1. Log in to the dashboard at your Firebase Hosting URL
2. Navigate to **Settings** → relevant section
3. The `ANTHROPIC_API_KEY`, `ELEVENLABS_VOICE_ID`, `HEYGEN_AVATAR_ID` fields are surfaced in the API Keys section
4. Enter new value → Save
5. Note: The settings document stores a `configured: true` flag — actual secrets remain in Secret Manager

### 3.3 Environment Variable Reference

**`functions/.env` (local development only — never commit):**
```bash
ANTHROPIC_API_KEY=sk-ant-api03-...
ELEVENLABS_API_KEY=sk_...
ELEVENLABS_VOICE_ID=<uuid>
ELEVENLABS_MODEL_ID=eleven_multilingual_v2
HEYGEN_API_KEY=<uuid>
HEYGEN_AVATAR_ID=<uuid>
HEYGEN_WEBHOOK_SECRET=<32-char hex>
SYNCLABS_API_KEY=sl_...
RASK_API_KEY=<token>
NEWSAPI_KEY=<32-char hex>
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=<40-char string>
AWS_REGION=ap-south-1
S3_BUCKET_NAME=growuni-video-studio
CLOUDFRONT_DOMAIN=d1xxxxx.cloudfront.net
CLOUDFRONT_KEY_PAIR_ID=APKA...
CLOUDFRONT_PRIVATE_KEY=<full PEM>
CLOUD_RUN_SERVICE_URL=https://video-processor-xxx-uc.a.run.app
CLOUD_RUN_API_KEY=<32-char hex>
```

**`web/.env.local`:**
```bash
NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSy...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=growuni-video-studio.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=growuni-video-studio
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=growuni-video-studio.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=<number>
NEXT_PUBLIC_FIREBASE_APP_ID=1:<number>:web:<hex>
NEXT_PUBLIC_CLOUDFRONT_DOMAIN=d1xxxxx.cloudfront.net
```

---

## 4. First Video Test

Complete these tests in order. Each test validates the end-to-end pipeline.

### 4.1 Test News Pipeline (End-to-End)

**Pre-check — Confirm news items are being fetched:**
```bash
gcloud scheduler jobs run \
  firebase-schedule-ingestNews-us-central1 \
  --location us-central1 \
  --project growuni-video-studio
```

Wait 2 minutes, then check the dashboard → **News Feed**. Should show articles with AI analysis scores.

---

**Test A: News video via dashboard**

**Step 1 — Find a test article**
- Dashboard → News Feed → find a high-score article (score ≥ 80) with status `Pending Review`
- Or add one manually: News Feed → Add Manually → paste a real India news headline

**Step 2 — Create production job**
- Click **Produce →** on the article
- Dashboard redirects to Production Queue
- Verify job appears with status `Script Generating`

**Expected status progression (monitor in Production Queue):**

| Stage | Status | Expected Time | What Happens |
|-------|--------|--------------|--------------|
| Script | `SCRIPT_GENERATING` | 10–30s | Claude writes script with emotion tags |
| Script Review | `SCRIPT_REVIEW_REQUIRED` | Instant | Pauses for human approval |
| Voice | `TTS_PENDING` → `TTS_DONE` | 30–90s | ElevenLabs generates audio |
| Avatar | `HEYGEN_RENDERING` | 5–15 min | HeyGen renders avatar video |
| Lip Sync | `LIPSYNC_PENDING` → `LIPSYNC_DONE` | 2–5 min | Sync Labs enhances lip sync |
| Post-Process | `POSTPROCESSING` | 3–8 min | Cloud Run FFmpeg pipeline |
| QC | `QC_PENDING` | Instant | Pauses for human QC |
| Done | `READY_TO_DOWNLOAD` | After QC pass | Signed URL generated |

**Step 3 — Script Review**
- Dashboard → Scripts → find your job
- Review the generated script for accuracy and tone
- Click **Approve** (or edit and approve)

**Step 4 — Monitor pipeline (automated stages)**
- Dashboard → Production Queue → watch status advance automatically
- If any stage fails: check Cloud Functions logs (Step 4.3)

**Step 5 — QC Review**
- Dashboard → QC → find your job when it reaches `QC_PENDING`
- Open the preview video (CloudFront signed URL)
- Check: lip sync quality, audio levels, vertical framing, branding overlays
- Click **Approve QC**

**Step 6 — Download**
- Dashboard → Downloads → find your job (status: `READY_TO_DOWNLOAD`)
- Click **Download** — opens the CloudFront signed URL
- Verify: 1080×1920 resolution, 9:16 aspect ratio, clean audio, branding intact

```bash
# Verify downloaded video specs
ffprobe -v quiet -print_format json -show_streams \
  /path/to/downloaded-video.mp4 | \
  python3 -c "
import json, sys
data = json.load(sys.stdin)
v = next(s for s in data['streams'] if s['codec_type'] == 'video')
print(f\"Resolution: {v['width']}x{v['height']}\")
print(f\"Codec: {v['codec_name']}\")
print(f\"FPS: {eval(v['r_frame_rate']):.1f}\")
"
# Expected: Resolution: 1080x1920, Codec: h264, FPS: 30.0
```

**Step 7 — Mark as Published**
- Dashboard → Downloads → click **Mark Published**
- Status changes to `PUBLISHED`

---

### 4.2 Test Exam Pipeline (End-to-End)

**Step 1 — Create exam job**
- Dashboard → Production Queue → **New Exam**
- Fill in:
  - Topic: "UPSC 2025 — Indian Economy Current Affairs"
  - Category: UPSC
  - Language: English
  - Key points: paste 3–5 bullet points
- Submit

**Step 2 — Follow the same pipeline as news test (Steps 3–7 above)**

Exam jobs skip the news ingestion and analysis stages. The pipeline starts directly at `SCRIPT_GENERATING`.

---

### 4.3 Verify All Pipeline Stages in Logs

After the first test, verify each stage completed cleanly:

```bash
PROJECT="growuni-video-studio"

# Check all function logs for errors
gcloud functions logs read --gen2 \
  --region us-central1 \
  --project $PROJECT \
  --limit 100 \
  --filter "severity=ERROR" 2>&1

# Check Cloud Run logs
gcloud run services logs read video-processor \
  --region us-central1 \
  --project $PROJECT \
  --limit 50

# Check for any FAILED jobs in Firestore
# Firebase Console → Firestore → jobs → filter by status == FAILED
```

**Check S3 artifacts were created:**
```bash
JOB_ID="your-job-id-from-dashboard"

aws s3 ls "s3://growuni-video-studio/jobs/${JOB_ID}/" --recursive
# Expected output:
# audio/voice.mp3        (ElevenLabs output)
# raw/avatar.mp4         (HeyGen output)
# enhanced/synced.mp4    (Sync Labs output)
# final/output.mp4       (Cloud Run final output)
# thumbnails/thumb.jpg   (extracted thumbnail)
```

**Confirm video is 1080×1920:**
```bash
# Download and check the final output
aws s3 cp "s3://growuni-video-studio/jobs/${JOB_ID}/final/output.mp4" \
  /tmp/test-output.mp4

ffprobe -v quiet -show_streams /tmp/test-output.mp4 | \
  grep -E "width|height|codec_name"
# width=1080, height=1920, codec_name=h264
```

---

### 4.4 Test Hindi Dubbing (Optional)

Only if `RASK_API_KEY` is configured and you have a `language: "both"` job:

- Production Queue → find a READY_TO_DOWNLOAD job
- Click the "Request Hindi Dub" option (if available)
- Monitor: status goes to `DUBBING_PENDING` → `DUBBING_DONE`
- Downloads page will show both English and Hindi download links

---

## 5. Go-Live Checklist

### 5.1 Final Verification

Run through every item before going live:

**Infrastructure**
- [ ] Firebase project on Blaze plan (not Spark)
- [ ] All 19 secrets stored in Secret Manager
- [ ] Cloud Functions deployed — `firebase functions:list` shows all functions
- [ ] Cloud Run deployed — `gcloud run services list` shows `video-processor` as READY
- [ ] Cloud Run has correct IAM permissions for Functions service account
- [ ] S3 bucket created with private access and SSE-S3 encryption
- [ ] CloudFront distribution status: Deployed
- [ ] CloudFront OAC bucket policy applied to S3
- [ ] News ingestion scheduler active (runs every 15 min)

**Authentication & Security**
- [ ] Firebase Auth: Email/Password enabled
- [ ] Admin users added to Firestore `admins` collection
- [ ] Firestore Security Rules deployed — unauthenticated access blocked
- [ ] HeyGen webhook secret stored and verified in webhook handler
- [ ] Cloud Run endpoint: `--no-allow-unauthenticated` (only callable by service account)

**Assets**
- [ ] Logo uploaded: `assets/brand/growuni_logo.png`
- [ ] LUTs uploaded: `assets/luts/broadcast.cube`, `cinematic.cube`, `neutral.cube`
- [ ] Room tone uploaded: `assets/audio/room_tone.wav`
- [ ] Intros uploaded: `assets/intros/intro_news.mp4`, `intro_exam.mp4` (if available)
- [ ] Outro uploaded: `assets/outros/outro_growuni.mp4` (if available)

**Pipeline Test**
- [ ] News pipeline: completed at least one full end-to-end test
- [ ] Exam pipeline: completed at least one full end-to-end test
- [ ] Downloaded video is 1080×1920 (verified with ffprobe)
- [ ] Downloaded video audio levels are acceptable (-14 LUFS ± 2)
- [ ] Lip sync quality: acceptable on test video
- [ ] Thumbnail generated and visible in downloads page

**Dashboard**
- [ ] Login works with admin email
- [ ] News Feed shows live data from Firestore
- [ ] Production Queue shows live job status updates
- [ ] Scripts page shows jobs pending review
- [ ] QC page shows jobs pending QC
- [ ] Downloads page shows completed jobs
- [ ] Settings page loads without error

---

### 5.2 Monitoring Setup

**Set up GCP alerting policies:**

```bash
# Alert on any FAILED job (Cloud Logging → Cloud Monitoring)
gcloud monitoring policies create \
  --notification-channels=YOUR_CHANNEL_ID \
  --display-name="Video Job Failed" \
  --condition-display-name="FAILED status in Firestore" \
  --project=growuni-video-studio
```

For simpler setup via console:
1. GCP Console → Cloud Monitoring → Alerting → Create Policy
2. Condition: Log-based metric on `jsonPayload.status = "FAILED"` in Cloud Functions logs
3. Notification: Email or Slack webhook

**Set up budget alert:**
```bash
# GCP Console → Billing → Budgets & alerts → Create budget
# Amount: $3,000/month (based on expected cost)
# Alerts: at 50%, 75%, 90%, 100%
```

**Set up per-service spend alerts:**

| Service | Where | Alert Threshold |
|---------|-------|----------------|
| HeyGen | heygen.com → Settings → Usage | 80% of monthly credit |
| ElevenLabs | elevenlabs.io → Settings → Usage | 1.6M characters/month |
| Sync Labs | app.synclabs.so → Usage | 80% of plan limit |
| AWS | console.aws.amazon.com → Billing → Budgets | $80/month |
| Anthropic | console.anthropic.com → Settings → Limits | $150/month |

**Dashboard monitoring (Firestore):**

The `analytics_daily` collection tracks per-job costs. Check it weekly:
```bash
# Firebase Console → Firestore → analytics_daily
# Each document: date, totalJobs, totalCostUSD, avgCostPerJob, failureRate
```

**Key metrics to watch daily:**
- Jobs completed vs. failed (failure rate should be < 5%)
- Average pipeline time (news: target < 25 min end-to-end, exam: < 20 min)
- S3 storage growth (target: < 50 GB/month for 100 videos/day)

---

### 5.3 Backup Procedures

**What does NOT need backup** (fully reconstructible):
- Firestore `news_queue` — refetched from NewsAPI
- S3 `tmp/` folder — deleted after 24h by lifecycle rule
- S3 `jobs/*/audio/`, `raw/`, `enhanced/` — intermediate files, not final deliverables

**What NEEDS backup:**

| Data | Location | Backup Method | Frequency |
|------|----------|--------------|-----------|
| Final videos | `s3://growuni-video-studio/jobs/*/final/` | S3 Cross-Region Replication | Continuous |
| Thumbnails | `s3://growuni-video-studio/jobs/*/thumbnails/` | S3 CRR | Continuous |
| Firestore `jobs` | Firestore | Scheduled export | Daily |
| Firestore `avatars` | Firestore | Scheduled export | Weekly |
| Firestore `settings` | Firestore | Scheduled export | Weekly |
| Static assets | `s3://growuni-video-studio/assets/` | Manual copy to backup bucket | After any update |
| Secrets | Secret Manager | Automatic versioning | On every update |

**Enable S3 Cross-Region Replication for final videos:**
```bash
# Create destination bucket
aws s3api create-bucket \
  --bucket growuni-video-studio-backup \
  --region ap-southeast-1 \
  --create-bucket-configuration LocationConstraint=ap-southeast-1

# Enable versioning on source (required for CRR)
aws s3api put-bucket-versioning \
  --bucket growuni-video-studio \
  --versioning-configuration Status=Enabled

# Create replication configuration (scope to /final/ and /thumbnails/ prefixes only)
aws s3api put-bucket-replication \
  --bucket growuni-video-studio \
  --replication-configuration file://scripts/s3-replication.json
```

**Enable Firestore daily export:**
```bash
# Set up Cloud Scheduler to export Firestore to GCS daily at 2am IST (8:30pm UTC)
gcloud scheduler jobs create http firestore-daily-backup \
  --schedule="30 20 * * *" \
  --uri="https://firestore.googleapis.com/v1/projects/growuni-video-studio/databases/(default):exportDocuments" \
  --message-body='{"outputUriPrefix":"gs://growuni-video-studio-backups/firestore"}' \
  --oauth-service-account-email="growuni-video-studio@appspot.gserviceaccount.com" \
  --location=us-central1 \
  --project=growuni-video-studio

# Create the GCS backup bucket
gsutil mb -l us-central1 gs://growuni-video-studio-backups/

# Grant service account permission to export
gsutil iam ch \
  serviceAccount:growuni-video-studio@appspot.gserviceaccount.com:roles/storage.admin \
  gs://growuni-video-studio-backups/
```

**Restore procedure (if needed):**
```bash
# Restore Firestore from a specific export
gcloud firestore import gs://growuni-video-studio-backups/firestore/YYYY-MM-DD/ \
  --project=growuni-video-studio

# Restore S3 assets from backup (manual)
aws s3 sync s3://growuni-video-studio-backup/assets/ \
             s3://growuni-video-studio/assets/
```

---

### 5.4 Operational Runbook (First 30 Days)

**Daily checks (5 minutes):**
- [ ] Open dashboard → confirm news articles are appearing (scheduler is running)
- [ ] Check Production Queue for any jobs stuck in the same status for > 1 hour
- [ ] Review any FAILED jobs and note the error message

**Weekly checks (15 minutes):**
- [ ] Review `analytics_daily` Firestore collection — cost per video on target?
- [ ] Check ElevenLabs character usage (Scale: 2M chars/month limit)
- [ ] Check HeyGen credit balance
- [ ] Review Cloud Monitoring for any error spike patterns
- [ ] Prune old `PUBLISHED` jobs from S3 if storage cost is rising

**If a job is stuck:**
```bash
# Check what stage it's stuck on (check Firestore for the job document)
# Then re-trigger from dashboard → Production Queue → [job] → Resubmit

# Or via CLI (for specific stage):
# curl the appropriate Cloud Function callable with your auth token
```

**If news stops appearing:**
```bash
# Manually trigger the scheduler
gcloud scheduler jobs run \
  firebase-schedule-ingestNews-us-central1 \
  --location us-central1

# Check logs
gcloud functions logs read ingestNews \
  --gen2 --region us-central1 --limit 20

# Common cause: NEWSAPI_KEY expired or plan downgraded
```

**If Cloud Run fails:**
```bash
# Check recent logs
gcloud run services logs read video-processor \
  --region us-central1 --limit 30

# Common causes:
# - AWS credentials expired (rotate IAM key)
# - S3 asset missing (upload-assets.sh)
# - FFmpeg out of memory (reduce concurrent jobs)
```

---

## Deployment Complete

When all items in §5.1 are checked off and at least two end-to-end tests have passed (one news, one exam), the system is production-ready.

**Total monthly operating cost (reference):**

| Service | Cost |
|---------|------|
| ElevenLabs Scale | $330 |
| HeyGen Enterprise | $750–$1,500 |
| Sync Labs Pro | $100 |
| Rask.ai Business | $140 |
| NewsAPI Business | $449 |
| Anthropic (usage) | ~$100 |
| AWS S3 + CloudFront | ~$50 |
| GCP (Functions + Cloud Run) | ~$150 |
| **Total** | **~$2,069–$2,819/month** |

At 3,000 videos/month, cost per video ≈ **$0.69–$0.94**.
