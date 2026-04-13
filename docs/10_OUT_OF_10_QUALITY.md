# 10 Out of 10 Video Quality — GrowUni Video Studio

Every video produced by this system must meet broadcast-grade quality standards across all 7 layers. This document defines exactly what "10/10" means for each layer, the specific settings and techniques that achieve it, and the QC checklist to verify it.

---

## Why 10/10 Matters

GrowUni serves 3M+ students. Each video represents the brand's credibility. A video with poor lip sync, robotic voice, or frozen body language will be turned off within 5 seconds — regardless of content quality. Quality is not optional; it is the prerequisite for impact.

**The 7 Layers are cumulative and mandatory:**

```
Layer 7: Post-Production Polish      ████████████████████  Final 15% of quality
Layer 6: Environmental Realism       ████████████████████  Separates pro from amateur
Layer 5: Emotional Scripts           ████████████████████  Drives engagement
Layer 4: Dynamic Body Language       ████████████████████  Kills "uncanny valley"
Layer 3: Perfect Lip Sync            ████████████████████  Non-negotiable for trust
Layer 2: Voice Excellence            ████████████████████  Audience retention
Layer 1: Premium Source Footage      ████████████████████  Foundation for everything
                                     └─── Skip any layer → video quality collapses ───┘
```

---

## Layer 1: Premium Source Footage

**What it is:** The studio shoot footage used to train the HeyGen avatar. This is the foundation — no amount of AI processing can fix a bad base.

### Camera & Equipment Requirements

| Element | Minimum | Recommended |
|---------|---------|-------------|
| Camera | 4K/30fps | Sony A7S III or Canon EOS R5 at 4K/60fps |
| Lens | 50mm prime | 85mm f/1.8 or 50mm f/1.4 |
| Aperture | f/4 | f/2.8 (shallow DoF, cinematic look) |
| Shutter speed | 1/60 | 1/120 (for 60fps) |
| ISO | ≤ 3200 | ≤ 800 (clean, noise-free) |
| Color profile | Standard | Log (S-Log3 or C-Log, color graded in post) |
| Resolution | 1080p | 4K (downscale to 1080p = sharper final) |
| Format | MP4 H.264 | MP4 H.264 or RAW if HeyGen supports |

### Lighting Setup

```
         [KEY LIGHT]
         Softbox 100W
         45° angle, face height
              │
              │    [SUBJECT]
              │      👤
              │
   [FILL LIGHT]           [HAIR/RIM LIGHT]
   Softbox 50W            LED panel 30W
   Opposite side          Behind/above subject
   -1 stop from key       Separates from background
```

- **Background:** Solid neutral grey or branded color (not white — causes exposure issues)
- **Color temperature:** 5600K (daylight-matched) for all lights — mix kelvin causes skin tone shifts
- **Diffusion:** Use softboxes, not bare bulbs — hard shadows look cheap
- **Shadow:** Butterfly lighting (key above, slightly forward) for news anchors

### Training Footage Requirements for HeyGen

| Requirement | Detail |
|-------------|--------|
| Total duration | 30–60 minutes minimum |
| Outfits | 2–3 different outfits (brand colors) |
| Emotions | Happy, serious, excited, concerned, neutral — 5 minutes each |
| Head angles | Straight, 10° left, 10° right, slight tilt |
| Gestures | Point left, point right, open hands, nodding, serious gesture |
| Eye contact | 80% direct to camera, 20% natural breaks |
| Blinking | Natural rate (15–20 blinks/minute) — do not suppress |
| Background | Pure green screen OR solid neutral (easier keying) |
| Audio | Lavalier mic + room mic simultaneously |
| **Must avoid** | Glasses glare, jewelry reflection, busy patterns, hand in front of face |

### Why This Matters

The HeyGen avatar is only as good as the training footage. A rushed, poor-quality shoot produces a "wax figure" avatar that audiences distrust within seconds. The studio shoot is a one-time investment that pays dividends on every single video.

---

## Layer 2: Voice Excellence

**What it is:** A cloned AI voice that sounds indistinguishable from a real human broadcaster — with natural breathing, emotion variations, and clear pronunciation of Indian names and terms.

### ElevenLabs Professional Voice Clone Setup

**Training audio requirements:**

| Requirement | Detail |
|-------------|--------|
| Total duration | 2–3 hours minimum |
| Content | Conversational speech (not reading) — variety of topics |
| Emotion variety | Record 30 min serious, 30 min excited, 30 min concerned, 30 min educational, 30 min casual |
| Microphone | Studio condenser mic (Rode NT1, Neumann U87, or equivalent) |
| Environment | Treated room (no echo, no HVAC noise) |
| SNR | >60dB signal-to-noise ratio |
| Format | 44.1kHz or 48kHz, 24-bit WAV, mono |
| Indian names | Include 50+ Indian proper nouns (Ramanujan, Chandrayan, Patel, etc.) |
| Hindi phrases | Mix 10% Hindi phrases even if primarily English training |
| **Must avoid** | Rooms with echo, clothing rustle, breath pops, mouse clicks |

**Voice settings for production:**

```json
{
  "stability": 0.60,
  "similarity_boost": 0.75,
  "style": 0.40,
  "use_speaker_boost": true
}
```

**Settings guide:**
- `stability` at 0.60: Not too robotic (>0.80) but not too unpredictable (<0.40). Sweet spot for natural variation.
- `similarity_boost` at 0.75: High similarity to clone, slight flexibility for emotion
- `style` at 0.40: Moderate style transfer — adds expressiveness without sounding unnatural
- `use_speaker_boost`: Always true — reduces background noise artifacts

**Model:** `eleven_multilingual_v2` — best performance for:
- Hindi-English code switching
- Indian proper nouns and place names
- Accurate pronunciation of exam-specific terminology (LUFS, ATP, GDP, etc.)

### Emotion Mapping

| Script Tag | ElevenLabs Effect | Use Case |
|------------|------------------|----------|
| `[serious]` | stability 0.75, style 0.20 | Breaking news, exam warnings |
| `[excited]` | stability 0.45, style 0.70 | Positive news, interesting facts |
| `[concerned]` | stability 0.65, style 0.45 | Challenging topics, problems |
| `[casual]` | stability 0.50, style 0.55 | Explanations, storytelling |
| `[urgent]` | stability 0.55, style 0.65 | Breaking news, time-sensitive |
| `[educational]` | stability 0.70, style 0.35 | Exam content, definitions |

### Natural Breathing

ElevenLabs `eleven_multilingual_v2` includes natural breathing by default. Verify:
- Breathing occurs naturally at sentence boundaries
- No artificial "hah" breath sounds mid-sentence
- Breathing rate matches the emotion (excited = faster, serious = slower)

---

## Layer 3: Perfect Lip Sync

**Status: MANDATORY. Never skip this step.**

**What it is:** A post-processing pass that analyzes the audio waveform and video frames to generate precisely synchronized lip movements.

**Why HeyGen alone is not enough:**
- HeyGen's internal sync: 7/10 accuracy
- Sync Labs v2 on top: 9.5/10 accuracy
- The gap is perceptible — audiences tune out videos where lips don't match

### Sync Labs Configuration

```json
{
  "videoUrl": "{heygen_output_presigned_url}",
  "audioUrl": "{elevenlabs_output_presigned_url}",
  "model": "wav2lip++",
  "synergize": true
}
```

- **`model: "wav2lip++"`** — Pro model only. Standard `wav2lip` is noticeably worse. Do not use free tier.
- **`synergize: true`** — Enhanced multi-frame synthesis for smoother transitions
- **Always pass ElevenLabs audio** (not HeyGen's internal audio) — the synced video must use your cloned voice

### Quality Check

Verify lip sync by reviewing at:
- 0.5x speed in QC review
- Specific consonant frames (B, P, M — high visual impact)
- Sentence endings (should close mouth cleanly)
- Emotional peaks (excitement = faster mouth, serious = slower, more deliberate)

### Indian Language Optimization

Hindi phonemes (retroflex consonants: ट, ड, ण; aspirated: ख, घ, ठ) present unique challenges. Sync Labs v2 handles these better than v1. Test with sample Hindi content before committing to production.

---

## Layer 4: Dynamic Body Language

**What it is:** Ensuring the avatar has natural human movement — not a frozen statue reading from a teleprompter.

### HeyGen Gesture Triggers

Embed gesture markers in the script that HeyGen's avatar system interprets:

| Marker | Effect |
|--------|--------|
| `[gesture:point_right]` | Point index finger to the right |
| `[gesture:point_left]` | Point index finger to left |
| `[gesture:open_hands]` | Open both palms (explanatory gesture) |
| `[gesture:nod]` | Affirmative head nod |
| `[gesture:serious]` | Hands clasped, serious posture |
| `[gesture:count_one]` through `[gesture:count_five]` | Counting on fingers |

**Gesture placement rules:**
- One gesture every 20–30 seconds
- Gestures on transition phrases ("Now let's look at...", "Here's the key point:")
- Never during lip-intensive sounds (B, P, M, F, V)
- Allow 0.5s margin before and after [pause] tags

### Micro-Movements (HeyGen Built-in)

Enable these in HeyGen avatar settings:
- **Subtle head drift:** 1–3° horizontal oscillation (2-4 second cycle) — prevents "statue" look
- **Natural blinking:** 15–20 blinks/minute, randomized timing
- **Breathing motion:** Chest/shoulder rise every 4–5 seconds
- **Eye contact breaks:** 5% of the time, slight look-away (natural, not distracting)
- **Micro-expressions:** Subtle eyebrow movement on emphasized words

### What to Avoid

- Frozen shoulders (most common HeyGen issue — covered by micro-movements)
- "Nodding machine" — too many head nods breaks realism
- Gestures at awkward phoneme moments (B, P, M, F sounds)
- Repeated identical gesture sequences — vary the pattern

---

## Layer 5: Emotional Scripts

**What it is:** Scripts written by Claude that are not just accurate and well-paced — they are designed to be emotionally engaging, with specific markup that drives both the ElevenLabs voice and HeyGen gestures.

### Script Structure

**News (60 seconds, ~150 words):**
```
[Hook: 5–8 sec]     Surprising fact / provocative question / bold statement
[Context: 10–15 sec] What happened / who is involved
[Impact: 20–25 sec]  Why it matters / how it affects the audience
[Exam angle: 10 sec] UPSC/competitive exam relevance (if applicable)
[CTA: 5–8 sec]       Follow GrowUni / save for revision / watch next
```

**Exam (2–5 min, 300–750 words):**
```
[Hook: 10–15 sec]      Why this topic matters for the exam
[Core Concept: 45–90 sec] Definition, origin, history
[Deep Dive: 60–120 sec]   Key facts, data, examples
[Indian Context: 30–60 sec] India-specific angle, case studies
[Exam Tips: 30–45 sec]    What examiner looks for, common MCQ traps
[Memory Aid: 15–30 sec]   Mnemonic, analogy, visual hook
[Summary: 15–30 sec]      Three key takeaways
```

### Emotion Tag Reference

```
[serious]    — Use for: important news, exam warnings, authority moments
               Effect: lower pitch, slower pace, deliberate delivery
               Example: "[serious] This Supreme Court verdict changes everything."

[excited]    — Use for: positive developments, interesting facts, achievements
               Effect: higher energy, faster pace, rising intonation
               Example: "[excited] India just achieved a world first in space!"

[concerned]  — Use for: problems, challenges, things that went wrong
               Effect: earnest, slightly lowered energy, measured pace
               Example: "[concerned] The situation at the border remains tense."

[casual]     — Use for: explanations, storytelling, bridging sections
               Effect: conversational, approachable, natural rhythm
               Example: "[casual] Here's the simplest way to understand this."

[urgent]     — Use for: breaking news, time-sensitive content, alerts
               Effect: faster delivery, clipped sentences, high stakes
               Example: "[urgent] Breaking now — markets are in free fall."

[educational] — Use for: exam content, definitions, step-by-step explanations
               Effect: clear, measured, slightly slower for retention
               Example: "[educational] Article 370 had three key provisions."

[pause:0.5s] — Half-second pause. Use after hook lines, before key facts.
[pause:1s]   — One-second pause. Use after section transitions, before CTA.
[pause:1.5s] — Long pause. Use for dramatic effect, rare (max 1–2 per video).

[emphasis]word[/emphasis] — Word-level stress. Max 3 per video.
               Example: "[emphasis]every[/emphasis] UPSC aspirant must know this."
```

### Claude Prompt Design

**System prompt (news):**
```
You are a professional broadcast scriptwriter for GrowUni, an Indian educational platform.

Rules:
- Script length: exactly 140-160 words (60-second delivery)
- Open with a hook: surprising stat, question, or bold statement — never "Today we..."
- Use emotion tags: [serious], [excited], [concerned], [casual], [urgent], [educational]
- Use pause tags: [pause:0.5s], [pause:1s], [pause:1.5s]
- Use [emphasis]word[/emphasis] for maximum 3 key terms
- Close with: "Follow GrowUni for daily current affairs." or relevant CTA
- Output ONLY the script — no headings, no stage directions, no commentary
- Write for an Indian audience: reference Indian context, exam relevance where natural
- Avoid: "In conclusion", "As we can see", "It is important to note"
```

**System prompt (exam):**
```
You are an expert exam coach writing video scripts for GrowUni learners.

Structure (mandatory):
1. Hook (why this matters for exam) — 10-15 seconds
2. Core concept (definition + origin) — 45-90 seconds
3. Deep dive (facts, history, evolution) — 60-120 seconds
4. Indian context (India-specific, case studies) — 30-60 seconds
5. Exam tips (what examiner looks for, MCQ traps) — 30-45 seconds
6. Memory aid (mnemonic or analogy) — 15-30 seconds
7. Summary (3 key takeaways) — 15-30 seconds

Rules:
- Target: {{targetDurationSec}} seconds ({{targetWords}} words ±10%)
- Subject: {{subjectCategory}}, Exam: {{examCategory}}
- Use all emotion tags to vary delivery across sections
- Facts must be accurate — exam scripts are study material
- Output ONLY the script
```

---

## Layer 6: Environmental Realism

**What it is:** The background, ambient audio, and visual framing that places the avatar in a believable, professional setting.

### Motion Backgrounds

Static backgrounds look cheap. All videos use looping motion backgrounds:

**News videos:**
- Subtle news studio with animated lower-third band (non-intrusive)
- Out-of-focus bokeh city/parliament background with subtle parallax
- Animated gradient (dark blue/teal) with particle elements
- Loop duration: 30–60 seconds (seamlessly looped for any video length)

**Exam videos:**
- Subtle classroom/library background with soft focus
- Animated chalkboard elements in background (non-distracting)
- Clean gradient background with subject-appropriate color (science = blue, history = warm)

**Specifications:**
- Resolution: 1920x1080 at minimum (use 4K for scaling quality)
- Format: MP4 H.264 (seamlessly loopable)
- Brightness: ~30–40% luminance (background should never compete with avatar)
- Motion: Subtle (≤10% pixel change per second) — not distracting

### Ambient Audio

**Settings:**
- Room tone level: **-20dBFS** (barely perceptible — presence without distraction)
- Pre-roll: **0.5 seconds** of ambient audio before voice starts
- Fade in: 200ms fade from silence to -20dBFS
- Fade out: 300ms at video end
- Character: Neutral room tone, no identifiable ambient (no traffic, no crowd noise)

**Why 0.5s pre-roll matters:**
Without it, the video feels like it "jumps" into audio — jarring. A half-second of room tone before speech is psychologically calming and signals "this is a professional production."

### Depth of Field

Request from HeyGen: avatar composited against a slightly defocused background. Crisp foreground (avatar) + soft background = natural camera optics = professional look.

---

## Layer 7: Post-Production Polish

**What it is:** The final layer of processing in Cloud Run/FFmpeg that transforms a good video into a broadcast-ready one.

### Color Grading

Three LUT profiles, each as a `.cube` file stored in S3:

**`broadcast.cube`** — Default for news videos
- Warm highlights (news studio golden feel)
- Slightly cooler shadows (depth)
- Skin tone protection (prevents orange/red oversaturation)
- Contrast: +15 overall
- Saturation: +10

**`cinematic.cube`** — For feature exam videos
- Teal-orange split (teal shadows, warm highlights)
- Higher contrast (+25)
- Slight desaturation (-5) for "graded" look
- Adds perceived prestige

**`neutral.cube`** — Minimal intervention
- Slight contrast lift (+5)
- Skin tone normalization only
- For avatar types where skin tone is sensitive to grading

**FFmpeg application:**
```bash
ffmpeg -i input.mp4 -vf "lut3d=broadcast.cube" -c:v libx264 -crf 18 output_graded.mp4
```

### Film Grain

**Specification:** 1–1.5% grain intensity (subtle, not the "old film" exaggerated look)

**Why grain?** Pure digital video looks "too clean" — slightly artificial. 1–2% grain:
- Adds organic texture
- Masks minor compression artifacts
- Makes AI avatar look more like real camera footage
- Industry standard for "finishing" digital video

**FFmpeg:**
```bash
ffmpeg -i graded.mp4 -vf "noise=alls=8:allf=t+u" -c:v libx264 -crf 18 output_grain.mp4
# alls=8 ≈ 1.5% grain. Range: 6 (1%) to 12 (2%). Never exceed 12.
```

### Audio Mastering

**Full chain (in order):**

```
Input audio (ElevenLabs output, 44.1kHz or 48kHz mono)
    │
    ▼
[1] High-pass filter: cutoff 80Hz, 12dB/octave
    Removes: room rumble, mic handling noise, low-frequency rumble
    │
    ▼
[2] Presence EQ: shelf +2dB at 3kHz
    Enhances: voice clarity, consonant articulation
    │
    ▼
[3] Multiband compression:
    Low (80-500Hz):    ratio 3:1, attack 20ms, release 100ms
    Mid (500-3kHz):    ratio 2:1, attack 5ms, release 50ms
    High (3kHz-12kHz): ratio 2:1, attack 2ms, release 20ms
    Purpose: even out volume, reduce dynamics without killing life
    │
    ▼
[4] De-esser: dynamic high-shelf at 7kHz
    Ratio: 4:1, threshold: -20dB, attack: 1ms
    Purpose: remove sibilance ("s" and "sh" harshness)
    │
    ▼
[5] Room tone mix: add ambient audio at -20dBFS
    Purpose: environmental realism
    │
    ▼
[6] LUFS normalization: target -14 LUFS integrated
    Tool: ffmpeg loudnorm filter
    Purpose: match streaming platform standards (YouTube, etc.)
    │
    ▼
[7] True peak limiting: -1dBTP hard limit
    Purpose: prevent clipping on any platform/device
    │
    ▼
Output: 48kHz, 24-bit WAV → encode to AAC 192k stereo
```

**FFmpeg loudnorm (LUFS):**
```bash
# Pass 1: analyze
ffmpeg -i input.mp3 -af loudnorm=I=-14:TP=-1:LRA=11:print_format=json -f null -
# Pass 2: apply with measured values
ffmpeg -i input.mp3 -af "loudnorm=I=-14:TP=-1:LRA=11:measured_I={I}:measured_TP={TP}:measured_LRA={LRA}:measured_thresh={thresh}:offset={offset}:linear=true" output.wav
```

### Watermark & Branding

**Watermark specs:**
- PNG with transparency, 1920x1080 canvas
- Logo positioned: bottom-right, 20px from edges
- Size: 120–150px wide
- Opacity: 70% (visible but not distracting)

**Lower thirds:**
- Font: Bold sans-serif (Montserrat Bold or Inter Bold)
- Position: Bottom-left, 80px from left, 120px from bottom
- Title: 38px white with 80% opacity black background box
- Subtitle: 26px light grey
- Animation: Fade in over 0.3s at 1.0s mark, fade out over 0.3s at 4.5s mark

### Final Render Specifications

```
Video codec:   H.264 High Profile
CRF:           23 (high quality, controlled file size)
Preset:        medium (balance of speed and compression efficiency)
Resolution:    1920x1080 (1080p delivery)
Frame rate:    30fps (converted from 60fps source, smoother for streaming)
Color space:   yuv420p (maximum compatibility)
Audio codec:   AAC
Audio bitrate: 192k stereo
Audio sample:  48000 Hz
Container:     MP4 (.mp4)
Faststart:     -movflags faststart (enables streaming before fully downloaded)
```

**Final file size targets:**
- 60-second news video: 80–120 MB
- 3-minute exam video: 300–450 MB
- 5-minute exam video: 450–700 MB

### Intro & Outro

**Intro (2–3 seconds):**
- Branded animation with GrowUni Video Studio logo
- Fade from black
- Short music sting (0.5s, professional, non-distracting)
- Transitions directly into avatar

**Outro (3–5 seconds):**
- CTA overlay: "Follow GrowUni for daily prep"
- Subscribe animation / channel art
- Fade to black or freeze frame
- Type-specific CTAs:
  - News: "Stay updated with GrowUni Daily"
  - Exam: "Save this video for your UPSC revision"

---

## QC Checklist

Before any video is approved for download, it must pass this checklist:

### Technical Checks

```
[ ] Lip sync accurate
    - Lips match words throughout (check at 0.5x speed)
    - Consonants B, P, M visually match audio
    - No lag or lead >3 frames

[ ] Audio clarity
    - No distortion or clipping
    - No background noise or echo
    - De-essing effective (no harsh sibilance)
    - Volume consistent throughout

[ ] No visual artifacts
    - No warping around mouth/jaw
    - No frame freezes or jumps
    - No background flicker
    - No grain that looks like compression artifact

[ ] Body language natural
    - Shoulders not frozen
    - Blinking natural (not too frequent, not absent)
    - Eye contact feels direct (not eerie/uncanny)
    - Any gestures look natural

[ ] Color and exposure
    - Skin tone looks natural (not orange, not blue)
    - Background properly exposed
    - LUT not over-applied (not too stylized)
```

### Content Checks

```
[ ] Factual accuracy
    - Facts match source material
    - Numbers/dates correct
    - No hallucinated information

[ ] Script delivered accurately
    - AI didn't mispronounce key terms
    - Indian proper nouns correctly pronounced
    - Hindi words (if any) pronounced correctly

[ ] Duration correct
    - News: 55–65 seconds
    - Exam: within ±10% of target duration
```

### Branding Checks

```
[ ] Intro plays correctly (2–3s)
[ ] Outro plays correctly (3–5s)
[ ] Lower thirds appear at correct time (1.0s – 4.5s)
[ ] Watermark visible but not obtrusive
[ ] Logo correct orientation/version

[ ] Overall quality score: ★★★★★
    1 = Reject (major issues)
    2 = Reject (significant issues)
    3 = Borderline (minor issues, consider manual edit)
    4 = Acceptable (approve with notes)
    5 = Excellent (approve)
```

**Minimum passing score: 4 stars**. Score 3 or below → send to manual edit or regenerate.

---

## Common Quality Failures & Fixes

| Symptom | Cause | Fix |
|---------|-------|-----|
| Lips slightly off-sync | HeyGen variance | Re-run Sync Labs |
| Voice sounds robotic | ElevenLabs stability too high | Lower stability to 0.55, re-synthesize |
| Avatar "frozen" between sentences | HeyGen rendering artifact | Micro-movement settings in avatar config |
| Script sounds flat (no emotion) | Emotion tags not applied | Check ElevenLabs tag processing, regenerate |
| Film grain looks dirty (not organic) | Grain value too high | Reduce `noise=alls=` from 12 to 6–8 |
| Color too saturated/orange | LUT too strong | Switch to `neutral.cube` or re-grade |
| Audio peaks (distortion) | LUFS normalize failed | Check loudnorm pass 1 output, re-master |
| Lower thirds covering avatar face | Position miscalculated | Adjust y-offset in overlays.py |
| Hindi pronunciation errors | Model limitation | Add pronunciation guide to ElevenLabs custom dict |
| Background loop visible cut | Non-seamless loop file | Replace with proper seamless loop file in S3 |
