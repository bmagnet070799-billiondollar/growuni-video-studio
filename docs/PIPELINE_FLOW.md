# Pipeline Flow — GrowUni Video Studio

Complete step-by-step documentation of every stage in the video production pipeline — for both news and exam videos — including inputs, outputs, error handling, retry logic, and timing.

---

## Pipeline Overview

```
NEWS PIPELINE                          EXAM PIPELINE

[Auto] News Ingestion                  [Manual] Admin Input
       │                                        │
[Auto] Claude Analysis                          │
       │                                        │
       ├─ Score ≥ 80 ──────────────────────────┤
       │                                        │
       └─ Score < 80 → [Human] News Review      │
                                │               │
                                └───────────────┘
                                        │
                           [Auto] Script Generation
                                        │
                   [Human] Script Review (if confidence < threshold)
                                        │
                           [Auto] Voice Synthesis
                                        │
                           [Auto] Avatar Rendering (async)
                                        │
                           [Auto] Lip Sync Enhancement (mandatory)
                                        │
                           [Auto] Post-Processing (Cloud Run)
                                        │
                     (optional) Dubbing (Rask.ai for Hindi)
                                        │
                           [Human] QC Review
                                        │
                    ┌───────────────────┤
                    │                   │
              [Auto] Download      [Manual Edit]
                    │                   │
                    └───────────────────┘
                                        │
                           [Human] Upload to GrowUni
```

---

## Stage 1: News Ingestion (News Videos Only)

**Trigger:** Cloud Scheduler → `ingestNews` Cloud Function, every 15 minutes

**Function:** `functions/src/news/ingest.ts`

**Process:**
```
1. Fetch from NewsAPI
   GET https://newsapi.org/v2/top-headlines
   ?country=in&pageSize=100&apiKey={key}
   → Returns up to 100 articles

2. Fetch from RSS feeds (parallel)
   - PTI: https://www.ptinews.com/rss/pti_feed.xml
   - ANI: https://www.aninews.in/rss/
   - Google News: https://news.google.com/rss/search?q=india&hl=en-IN

3. Deduplicate
   - Compute SHA-256 of each article URL
   - Check Firestore: news_queue where urlHash == hash
   - Skip if document already exists (seen in last 7 days)

4. Store new items
   - Write to news_queue/{auto-id}
   - status: 'PENDING_ANALYSIS'
   - expiresAt: now + 7 days
```

**Output:** New documents in `news_queue` collection

**Error handling:**
- NewsAPI failure: Log error, skip NewsAPI, continue with RSS feeds
- RSS parse failure: Log and skip individual feed, continue with others
- Firestore write failure: Retry once, then log and skip that item

---

## Stage 2: News Analysis (News Videos Only)

**Trigger:** Firestore `onCreate` on `news_queue/{newsId}`

**Function:** `functions/src/news/analyze.ts`

**Process:**
```
1. Read news item content (headline + description + content)

2. Call Claude API:
   Model: claude-sonnet-4-20250514
   System: "You are a news editor for an Indian educational platform..."
   User: [headline + description + content]

   Claude returns JSON:
   {
     "category": "Politics",
     "priority": 2,
     "emotion": "serious",
     "relevanceScore": 85,
     "shouldProduce": true,
     "autoApprove": true,
     "reasoning": "Major policy announcement affecting UPSC current affairs"
   }

3. Update news_queue document:
   - status: 'ANALYSIS_DONE'
   - analysis: {...Claude response}

4. Routing decision:
   - relevanceScore ≥ settings.news.autoApproveThreshold (default 80)
   - AND shouldProduce === true
   - AND category in settings.news.autoApproveCategories
   - AND daily auto-produced count < settings.news.maxDailyAutoProduced
   → Auto-create job: createJobFromNews(newsId)

   - Otherwise:
   → Leave in news_queue for dashboard review (/news/feed)
```

**Output:** Analysis written to `news_queue` doc; possibly new `jobs` document created

**Timing:** ~5–10 seconds per article (Claude API + Firestore writes)

**Error handling:**
- Claude API error: Retry once with 5s delay, then mark as `FAILED_ANALYSIS`
- JSON parse error: Retry with explicit JSON schema in prompt, then fall back to manual review

---

## Stage 3: Job Creation

**Trigger:**
- Auto: `createJobFromNews()` called by news analysis
- Manual: Dashboard form → `createJob` HTTPS callable

**Function:** `functions/src/pipeline/createJob.ts`

**Process:**
```
1. Validate input (type, language, avatarId, etc.)

2. Resolve template
   - Look up matching template in templates collection
   - Fall back to default template for this type

3. Create Firestore document in jobs collection:
   {
     id: auto-generated,
     type: 'news' | 'exam',
     status: 'SCRIPT_PENDING',
     createdAt: now(),
     retryCount: 0,
     assets: {},
     ...all other fields
   }

4. Return { jobId } to caller
```

**Note:** Status is set to `SCRIPT_PENDING` immediately — the Firestore trigger picks it up automatically.

---

## Stage 4: Script Generation

**Trigger:** Firestore `onUpdate` — job transitions to `SCRIPT_PENDING`

**Function:** `functions/src/pipeline/generateScript.ts`

**Process:**
```
1. Load job document from Firestore
2. Load template (systemPrompt + userPromptTemplate)
3. Interpolate template variables:
   News: {{headline}}, {{category}}, {{emotion}}, {{targetWords=150}}
   Exam: {{topic}}, {{contextFacts}}, {{keyPoints}}, {{targetDurationSec}}, {{targetWords}}

4. Call Claude API:
   Model: claude-sonnet-4-20250514
   Temperature: 0.8 (creative but controlled)
   Max tokens: 2000

5. Parse response:
   - Extract script text
   - Validate emotion tags are from allowed set
   - Calculate confidence score (0–100):
     * Word count within 10% of target → +20
     * Contains opening hook (question/statement) → +20
     * Contains closing CTA → +20
     * Emotion tag count in valid range → +20
     * No hallucinated facts (basic check) → +20

6. Update Firestore job:
   {
     script: "...",
     scriptVersion: 1,
     scriptConfidenceScore: 87,
     status: confidence ≥ threshold ? 'SCRIPT_DONE' : 'SCRIPT_REVIEW_REQUIRED'
   }
```

**Emotion tags (valid set):**
```
[serious]     — lowers pitch, slows pace
[excited]     — raises energy, faster delivery
[concerned]   — earnest, slightly worried tone
[casual]      — relaxed, conversational
[urgent]      — faster, higher energy, important
[educational] — clear, measured, explanatory
[pause:0.5s]  — half-second silence
[pause:1s]    — one-second silence
[pause:1.5s]  — one-and-a-half second silence
[emphasis]word[/emphasis] — word-level stress
```

**Example script output:**
```
[serious] In a landmark decision today, [pause:0.5s] the Supreme Court has ruled on Article 142.
[educational] Let's understand what this means for you. [pause:1s]
[excited] This directly impacts three key UPSC topics: [emphasis]federalism[/emphasis],
judicial review, and fundamental rights. [pause:0.5s]
[serious] Here's what every aspirant needs to know...
```

**Timing:** 10–30 seconds (Claude API)

**Error handling:**
- Claude API timeout (>30s): Retry once, then set status `FAILED`, failedStage `SCRIPT_GENERATION`
- Empty response: Retry with temperature reduced to 0.6
- Invalid emotion tags: Post-process to remove unknown tags, proceed

---

## Stage 4a: Script Review (Human Gate — Conditional)

**When triggered:**
- `scriptConfidenceScore < settings.script.autoApproveThreshold` (default 85)
- OR job's news category is in `settings.script.alwaysReviewCategories`

**Dashboard page:** `/scripts`

**Admin actions available:**
- **Approve** — advances to Voice Pending
- **Edit + Approve** — saves edited script, advances
- **Regenerate** — triggers new Claude call (increments scriptVersion)
- **Regenerate with Feedback** — custom instruction passed to Claude for revision
- **Reject** — cancels job

**Regeneration flow:**
```
Admin provides feedback: "Make it more engaging, add a stronger hook"
→ appendToPrompt: "Revision notes: {feedback}. Previous script: {script}"
→ Claude generates new script
→ scriptVersion increments to 2
→ Loop back to review
```

**Auto-skip conditions:**
- `scriptConfidenceScore ≥ 85` AND category not in always-review list
→ Status automatically advances from `SCRIPT_DONE` → `VOICE_PENDING`

---

## Stage 5: Voice Synthesis

**Trigger:** Firestore `onUpdate` — job transitions to `VOICE_PENDING`

**Function:** `functions/src/pipeline/synthesizeVoice.ts`

**Process:**
```
1. Load script from job document
2. Pre-process script:
   - Convert [pause:Xs] → SSML <break time="Xs"/>
   - Convert [emphasis]word[/emphasis] → SSML <emphasis>word</emphasis>
   - Convert [emotion] tags → ElevenLabs voice_settings overrides
   - Strip tags that ElevenLabs doesn't understand

3. Call ElevenLabs API:
   POST https://api.elevenlabs.io/v1/text-to-speech/{voiceId}
   {
     "text": "processed script",
     "model_id": "eleven_multilingual_v2",
     "voice_settings": {
       "stability": 0.60,
       "similarity_boost": 0.75,
       "style": 0.40,
       "use_speaker_boost": true
     }
   }
   → Returns: audio/mpeg stream

4. Upload audio to S3:
   Key: jobs/{jobId}/audio/voice.mp3
   ContentType: audio/mpeg

5. Update Firestore:
   {
     status: 'VOICE_DONE',
     assets: { audioKey: 'jobs/{jobId}/audio/voice.mp3' }
   }
```

**Timing:** 15–45 seconds depending on script length

**Error handling:**
- API rate limit (429): Exponential backoff, retry up to 3 times
- Quota exceeded: Alert admin via settings.notifications.adminEmails, pause job
- S3 upload failure: Retry S3 upload up to 3 times before failing

---

## Stage 6: Avatar Rendering

**Trigger:** Firestore `onUpdate` — job transitions to `AVATAR_PENDING`

**Function:** `functions/src/pipeline/renderAvatar.ts`

**Process:**
```
1. Generate presigned S3 URL for audio file (1-hour TTL)
   GET jobs/{jobId}/audio/voice.mp3 → presigned URL

2. Submit HeyGen video generation:
   POST https://api.heygen.com/v2/video/generate
   X-Api-Key: {HEYGEN_API_KEY}
   {
     "video_inputs": [{
       "character": {
         "type": "avatar",
         "avatar_id": "{avatarId}",
         "avatar_style": "normal"
       },
       "voice": {
         "type": "audio",
         "audio_url": "{presigned_s3_url}"
       },
       "background": {
         "type": "color",
         "value": "#000000"    // Black — background replaced in post
       }
     }],
     "dimension": { "width": 1920, "height": 1080 },
     "callback_id": "{jobId}"
   }
   → Returns: { "video_id": "heygen_xxx" }

3. Store HeyGen video_id in Firestore:
   { heygenJobId: "heygen_xxx" }

4. Function returns immediately — rendering is async.
   HeyGen calls our webhook when done.
```

**Webhook Handler:** `functions/src/pipeline/renderAvatar.ts` → `onHeyGenWebhook`

```
POST https://us-central1-growuni-video-studio.cloudfunctions.net/onHeyGenWebhook
(from HeyGen when video is ready)

1. Verify webhook signature:
   HMAC-SHA256(payload, HEYGEN_WEBHOOK_SECRET) == X-HeyGen-Signature header

2. Extract: jobId (from callback_id), video_url, status

3. If status == 'completed':
   - Download video from HeyGen URL
   - Upload to S3: jobs/{jobId}/raw/avatar.mp4
   - Update Firestore: { status: 'AVATAR_DONE', assets.avatarRawKey: '...' }

4. If status == 'failed':
   - Update Firestore: { status: 'FAILED', failedStage: 'AVATAR_RENDERING', error: '...' }
```

**Timing:** 5–15 minutes for 60-second video (HeyGen async)

**Error handling:**
- Webhook not received in 30 min: Cloud Tasks scheduled poll of HeyGen status endpoint
- HeyGen API error at submission: Retry with exponential backoff (3 attempts)
- Download/upload failure: Retry S3 operations 3 times

---

## Stage 7: Lip Sync Enhancement (MANDATORY)

**Trigger:** Firestore `onUpdate` — job transitions to `LIPSYNC_PENDING`

**Function:** `functions/src/pipeline/lipSync.ts`

**This stage is non-optional.** Every video goes through Sync Labs regardless of perceived HeyGen quality.

**Process:**
```
1. Generate presigned S3 URLs for:
   - jobs/{jobId}/raw/avatar.mp4 (HeyGen output video)
   - jobs/{jobId}/audio/voice.mp3 (ElevenLabs output audio)

2. Submit to Sync Labs:
   POST https://api.synclabs.so/lipsync
   x-api-key: {SYNCLABS_API_KEY}
   {
     "videoUrl": "{avatar_presigned_url}",
     "audioUrl": "{voice_presigned_url}",
     "model": "wav2lip++",
     "synergize": true
   }
   → Returns: { "id": "sync_xxx", "status": "pending" }

3. Store job ID: { synclabsJobId: "sync_xxx", synclabsPollCount: 0 }

4. Schedule Cloud Task to poll in 90 seconds:
   tasks.create({ url: '/pollLipSync', payload: { jobId, syncId: "sync_xxx" }, delaySeconds: 90 })
```

**Polling Function:** `pollLipSync` (Cloud Tasks triggered)

```
1. GET https://api.synclabs.so/lipsync/{syncId}
   → { "status": "completed" | "processing" | "pending" | "failed", "videoUrl": "..." }

2. If completed:
   - Download synced video from Sync Labs URL
   - Upload to S3: jobs/{jobId}/enhanced/synced.mp4
   - Update Firestore: { status: 'LIPSYNC_DONE', assets.avatarSyncedKey: '...' }

3. If processing | pending:
   - Increment synclabsPollCount
   - If pollCount > 20 (30 min total): mark FAILED
   - Else: schedule next Cloud Task in 90 seconds

4. If failed:
   - Update Firestore: { status: 'FAILED', failedStage: 'LIP_SYNC', error: '...' }
```

**Timing:** 1–5 minutes for 60-second video

**Error handling:**
- Sync Labs API down: Retry submission after 5 minutes (Cloud Tasks delayed retry)
- Poll count exceeded: Mark failed, alert admin
- Download failure: Retry S3 upload 3 times

---

## Stage 8: Post-Processing (Cloud Run FFmpeg)

**Trigger:** Firestore `onUpdate` — job transitions to `POST_PENDING`

**Function:** `functions/src/pipeline/triggerPostProcess.ts`

**Process:**
```
1. Generate presigned S3 URLs for all input assets (5-hour TTL):
   - jobs/{jobId}/enhanced/synced.mp4
   - jobs/{jobId}/audio/voice.mp3
   - assets/backgrounds/{backgroundType}.mp4
   - assets/luts/{colorGrade}.cube
   - assets/brand/watermark.png
   - assets/intros/{type}_{language}.mp4
   - assets/outros/{type}_{language}.mp4

2. POST to Cloud Run:
   POST {CLOUD_RUN_SERVICE_URL}/process
   Authorization: Bearer {CLOUD_RUN_API_KEY}
   {
     "jobId": "{jobId}",
     "type": "news",
     "language": "en",
     "syncedVideoS3Key": "jobs/{jobId}/enhanced/synced.mp4",
     "audioS3Key": "jobs/{jobId}/audio/voice.mp3",
     "backgroundType": "news_studio_1",
     "colorGrade": "broadcast",
     "lowerThirds": { "title": "Budget 2025", "subtitle": "UPSC current affairs" },
     "filmGrainIntensity": 0.015,
     "introS3Key": "assets/intros/news_intro_en.mp4",
     "outroS3Key": "assets/outros/news_outro_en.mp4",
     "watermarkS3Key": "assets/brand/watermark.png",
     "outputS3Key": "jobs/{jobId}/final/output.mp4",
     "thumbnailS3Key": "jobs/{jobId}/thumbnails/thumb.jpg",
     "callbackUrl": "https://us-central1-growuni-video-studio.cloudfunctions.net/onCloudRunCallback",
     "callbackSecret": "{CLOUD_RUN_API_KEY}"
   }
   → 202 Accepted: { "processingId": "proc_xxx" }

3. Update Firestore: { status: 'POST_PENDING' }
```

**Cloud Run FFmpeg Pipeline (inside container):**
```
Step 1:  Download all inputs from S3 to /tmp/{jobId}/
Step 2:  ffmpeg composite — overlay avatar on background loop
         → alpha blend or color key (if green screen)
         → loop background to match video length
Step 3:  Prepend 0.5s ambient audio before voice track
Step 4:  Apply LUT color grade:
         ffmpeg -i input.mp4 -vf lut3d=broadcast.cube output_graded.mp4
Step 5:  Film grain:
         ffmpeg -vf "noise=alls=8:allf=t" (intensity 1-2%)
Step 6:  Burn watermark (bottom-right, 70% opacity):
         ffmpeg -i input.mp4 -i watermark.png -filter_complex "overlay=W-w-20:H-h-20:alpha=0.7"
Step 7:  Add lower thirds (custom font, fade in at 1s, fade out at 4s):
         ffmpeg drawtext filter with fontfile, text, position, fontcolor, boxcolor
Step 8:  Audio mastering pipeline:
         - High-pass filter: HPF at 80Hz (remove rumble)
         - Presence boost: EQ +2dB shelf at 3kHz
         - Multiband compression: 3-band compressor
         - De-essing: Dynamic high-shelf at 7kHz (ratio 4:1)
         - Add room tone at -20dBFS
         - LUFS normalization: target -14 LUFS
         - True peak limiter: -1dBTP
Step 9:  Stitch segments:
         ffmpeg concat: intro (2-3s) + main video + outro (3-5s)
Step 10: Final render:
         ffmpeg -c:v libx264 -profile:v high -crf 23 -preset medium
                -c:a aac -b:a 192k -ac 2
                -movflags faststart
                -s 1920x1080
                output.mp4
Step 11: Generate thumbnail:
         ffmpeg -ss 2.5 -i output.mp4 -vframes 1 -q:v 2 thumb.jpg
Step 12: Upload output.mp4 + thumb.jpg to S3
Step 13: POST callback to Cloud Functions
```

**Callback Handler:** `functions/src/pipeline/onCloudRunCallback.ts`

```
POST {callbackUrl}
Authorization: Bearer {CLOUD_RUN_API_KEY}

1. Verify Authorization header
2. Parse: { jobId, status, outputS3Key, thumbnailS3Key, durationMs, error }
3. If success:
   Update Firestore: {
     status: 'POST_DONE',
     assets.finalVideoKey: outputS3Key,
     assets.thumbnailKey: thumbnailS3Key
   }
   Write to analytics/{jobId}: { cloudRun: { durationMs, cpuSeconds, cost } }
4. If failed:
   Update Firestore: { status: 'FAILED', failedStage: 'POST_PROCESSING', error }
```

**Timing:** 3–8 minutes for 60-second video (8 vCPU, 16 GB RAM)

**Error handling:**
- Cloud Run container crash: GCP auto-restarts; callback eventually fires as failed
- S3 upload failure in container: Cloud Run retries 3 times before sending failed callback
- Callback not received in 90 min: Cloud Tasks scheduled check of job age, alert admin

---

## Stage 9: Dubbing / Multi-Language (Optional)

**Trigger:** HTTPS callable `requestDubbing`, only when `job.language === 'both'`

**Function:** `functions/src/pipeline/requestDubbing.ts`

**Process:**
```
1. Generate presigned URL for jobs/{jobId}/final/output.mp4 (English)

2. Submit to Rask.ai:
   POST https://api.rask.ai/v1/projects
   Authorization: Bearer {RASK_API_KEY}
   {
     "source_url": "{output_mp4_presigned_url}",
     "source_language": "en",
     "target_language": "hi",
     "voice_clone": true,
     "lipsync": true
   }
   → Returns: { "project_id": "rask_xxx" }

3. Store: { raskJobId: "rask_xxx", status: 'DUBBING_PENDING' }

4. Poll via Cloud Tasks until complete (similar to Sync Labs polling)

5. On completion:
   - Download Hindi video from Rask.ai
   - Upload to S3: jobs/{jobId}/final/output_hi.mp4
   - Update Firestore: { status: 'DUBBING_DONE', assets.finalVideoHiKey: '...' }
```

**Timing:** 10–30 minutes (Rask.ai processing)

---

## Stage 10: QC Review (Human Gate — Always)

**Status:** `QC_PENDING`
**Dashboard page:** `/qc`

**Admin sees:**
- Video player with playback speed controls (0.5x, 1x, 1.5x, 2x)
- Script side-by-side with video
- QC checklist with binary pass/fail:

```
[ ] Lip sync is accurate (matches spoken words)
[ ] Audio is clear (no distortion, background noise)
[ ] No visual artifacts (no warping, freezing, glitches)
[ ] Content is factually accurate
[ ] Branding correct (logo, lower thirds, intro/outro)
[ ] Duration is correct (within ±5s of target)
Overall quality score: ★★★★★ (1–5)
```

**Admin actions:**
- **Approve** → status: `READY_TO_DOWNLOAD`
- **Reject** → status: `QC_REJECTED`, job archived
- **Send to Manual Edit** → status: `MANUAL_EDIT`
- **Regenerate from [stage]** → re-trigger any stage (re-run lip sync, re-run post-process, etc.)

---

## Stage 11: Manual Edit (Conditional)

**Status:** `MANUAL_EDIT`
**Dashboard page:** `/manual-edit`

**When used:** Video needs fixes that the automated pipeline cannot provide (wrong content, aesthetic issues requiring CapCut/Premiere work).

**Process:**
```
1. Admin downloads raw files:
   - Signed URL for jobs/{jobId}/enhanced/synced.mp4 (pre-post-process video)
   - Signed URL for jobs/{jobId}/audio/voice.mp3
   - Script text (plain text)

2. Admin edits externally (CapCut, Premiere, DaVinci Resolve)

3. Admin uploads edited video:
   - Direct S3 upload via presigned PUT URL
   - Overwrites jobs/{jobId}/final/output.mp4

4. Admin clicks "Mark as Edited"
   → status: 'QC_PENDING' (goes back to QC)
```

---

## Stage 12: Download & Delivery

**Status:** `READY_TO_DOWNLOAD`
**Dashboard page:** `/downloads`

**Process:**
```
1. Admin clicks "Generate Download Link"
   → Calls finalizeJob() HTTPS callable

2. finalizeJob():
   - Generate CloudFront signed URL for final/output.mp4 (24-hour TTL)
   - Generate CloudFront signed URL for thumbnails/thumb.jpg (24-hour TTL)
   - Write to Firestore: { downloadUrl, thumbnailUrl, downloadUrlExpiresAt }

3. Dashboard shows:
   - Video player (preview)
   - Download MP4 button (opens signed URL)
   - Download Thumbnail button
   - "Mark as Uploaded to GrowUni" button

4. Admin downloads MP4 + thumbnail, manually uploads to GrowUni app

5. Admin clicks "Mark as Uploaded"
   → status: 'PUBLISHED', publishedAt: now()
```

---

## Error Handling & Recovery

### Failed Job Recovery

Any failed job can be re-triggered from the dashboard (`/production` → job detail):

| Failed Stage | Re-trigger Action |
|-------------|------------------|
| `SCRIPT_GENERATION` | "Regenerate Script" button |
| `VOICE_SYNTHESIS` | "Re-synthesize Voice" button |
| `AVATAR_RENDERING` | "Re-render Avatar" button |
| `LIP_SYNC` | "Re-run Lip Sync" button |
| `POST_PROCESSING` | "Re-run Post-Processing" button |
| `DUBBING` | "Re-run Dubbing" button |

Re-triggering:
- Increments `retryCount` on job document
- Sets `lastRetryAt` to current timestamp
- Resets `status` to the pending state for that stage
- Firestore trigger picks it up automatically

### Global Retry Limits

- Max 3 automatic retries per stage (Cloud Tasks exponential backoff)
- After 3 failures: status → `FAILED`, admin alert sent
- Manual re-trigger resets the automatic retry counter

### Exponential Backoff Schedule (Cloud Tasks)

```
Attempt 1: immediate
Attempt 2: 30 seconds delay
Attempt 3: 2 minutes delay
Attempt 4 (manual): reset counter
```

---

## Timing Reference

| Stage | Typical Duration | Max Before Alert |
|-------|-----------------|-----------------|
| News ingestion | 30–60 sec/run | 3 min |
| News analysis | 5–10 sec/article | 30 sec |
| Script generation | 10–30 sec | 60 sec |
| Voice synthesis | 15–45 sec | 2 min |
| Avatar rendering | 5–15 min | 30 min |
| Lip sync | 1–5 min | 20 min |
| Post-processing (60s video) | 3–8 min | 30 min |
| Post-processing (5min video) | 15–30 min | 60 min |
| Dubbing | 10–30 min | 90 min |
| **Total (news, no review waits)** | **~30–60 min** | — |
| **Total (exam 5min, no review waits)** | **~60–120 min** | — |

---

## Concurrency & Throughput

- Cloud Run scales to 10 instances → 10 simultaneous post-processing jobs
- HeyGen Enterprise supports multiple concurrent renders (confirm limit with sales)
- Sync Labs Pro: check concurrent job limit with support (~5–10 typically)
- ElevenLabs Scale: priority queue, no hard concurrency limit
- Cloud Functions: 3000 concurrent invocations (Firebase default limit)

**Bottleneck at scale:** HeyGen rendering. At 100 videos/day = ~4 videos/hour, well within Enterprise plan.
