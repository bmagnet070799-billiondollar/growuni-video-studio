# GrowUni Video Studio — Branding Asset Requirements

All assets are uploaded once to `s3://growuni-video-studio/assets/` and
referenced by every video job in the pipeline. This document specifies the
exact technical requirements for each asset.

Upload assets using:
```bash
./scripts/upload-assets.sh --assets-dir ./local-assets
```

---

## Asset Checklist

| File | S3 Path | Status | Required |
|---|---|---|---|
| intro_news.mp4 | `assets/intros/intro_news.mp4` | [ ] Not uploaded | Optional |
| intro_exam.mp4 | `assets/intros/intro_exam.mp4` | [ ] Not uploaded | Optional |
| outro_growuni.mp4 | `assets/outros/outro_growuni.mp4` | [ ] Not uploaded | Optional |
| growuni_logo.png | `assets/brand/growuni_logo.png` | [ ] Not uploaded | Optional |
| broadcast.cube | `assets/luts/broadcast.cube` | [ ] Not uploaded | Optional |
| cinematic.cube | `assets/luts/cinematic.cube` | [ ] Not uploaded | Optional |
| neutral.cube | `assets/luts/neutral.cube` | [ ] Not uploaded | Optional |
| room_tone.wav | `assets/audio/room_tone.wav` | [ ] Not uploaded | Optional |

> All assets are **optional**. If an asset is missing from S3, the pipeline
> step that uses it is skipped gracefully and processing continues.

---

## 1. intro_news.mp4 — News Video Intro

Plays at the start of every news-type video, before the avatar segment.

| Property | Requirement |
|---|---|
| Resolution | **1080 × 1920** (9:16 vertical — Reels format) |
| Duration | 2–3 seconds |
| Frame rate | 30 fps |
| Video codec | H.264 (libx264), High profile |
| Audio codec | AAC, 192 kbps, 44.1 kHz |
| Audio level | -14 LUFS (or silent if music-free) |
| File format | `.mp4` (MP4 container, faststart enabled) |

**Visual guidance:**
- Animated GrowUni logo or news brand reveal
- Keep the centre 1080×1350 px region clear (safe zone for avatar face)
- Lower thirds or ticker at the bottom 200 px are fine
- No hard cuts at the start — use a fade-in or slide for smooth concat

**Export settings (DaVinci Resolve / Premiere / CapCut):**
```
Format: MP4
Codec: H.264
Resolution: 1080x1920
Frame rate: 30
Bitrate: 8 Mbps (VBR)
Audio: AAC 192kbps 44.1kHz
Enable "Web Optimized" / "FastStart"
```

**Verify after export:**
```bash
ffprobe -v error -select_streams v:0 \
  -show_entries stream=width,height,r_frame_rate \
  -of default=noprint_wrappers=1 intro_news.mp4
# Expected: width=1080, height=1920, r_frame_rate=30/1
```

---

## 2. intro_exam.mp4 — Exam Video Intro

Plays at the start of every exam/educational-type video.

| Property | Requirement |
|---|---|
| Resolution | **1080 × 1920** (9:16 vertical) |
| Duration | 2–3 seconds |
| Frame rate | 30 fps |
| Video codec | H.264 |
| Audio | AAC 192kbps, or silent |

**Visual guidance:**
- More academic/study aesthetic vs. the news intro
- GrowUni logo + "Exam Ready" or subject-neutral text
- Avoid subject-specific text (e.g. "Maths") — one file for all exam types

---

## 3. outro_growuni.mp4 — Outro / CTA

Plays at the end of every video (both news and exam types).

| Property | Requirement |
|---|---|
| Resolution | **1080 × 1920** (9:16 vertical) |
| Duration | 3–5 seconds |
| Frame rate | 30 fps |
| Video codec | H.264 |
| Audio | AAC 192kbps (background music encouraged) |
| Audio level | -14 LUFS |

**Visual guidance:**
- GrowUni logo prominent
- CTA text: "Follow for more" / "Download the GrowUni app"
- Subscribe button animation (Instagram-style)
- Fade-to-black or freeze-frame at the end — no abrupt cuts
- Avoid URL text (hard to click on Reels)

---

## 4. growuni_logo.png — Watermark

Overlaid in the **top-right corner** of every final video by the FFmpeg pipeline.

| Property | Requirement |
|---|---|
| Format | PNG with transparency (RGBA) |
| Width | **100–200 px** (pipeline scales to `LOGO_WIDTH=100 px`) |
| Height | Proportional (any aspect ratio) |
| Background | Transparent — do **not** use a solid white/black background |
| Opacity | Pipeline applies 85% opacity automatically |

**Design guidance:**
- Horizontal logo format works best in the top-right corner
- White or light-coloured version preferred (for visibility on dark video)
- Avoid fine detail smaller than 10 px — it won't be visible at 100 px width
- Test at 100 px wide before finalising

**Export from Figma/Photoshop:**
- File → Export as PNG
- Background: Transparent
- At least 200 px wide (pipeline will scale down to 100 px)

**Verify transparency:**
```bash
python3 -c "
from PIL import Image
img = Image.open('growuni_logo.png')
print('Mode:', img.mode)           # Should be RGBA
print('Size:', img.size)
print('Has alpha:', img.mode == 'RGBA')
"
```

---

## 5. broadcast.cube — Color Grade LUT

Applied to all news videos during color grading (Step 4).

| Property | Requirement |
|---|---|
| Format | 3D LUT `.cube` (standard format — DaVinci, Adobe, FCPX compatible) |
| LUT size | 33×33×33 recommended (17 minimum, 65 maximum) |
| Color space | Rec.709 input → Rec.709 output |
| Intent | Broadcast-safe, professional news look |

**Style guidance:**
- Slightly cooler (blueish) whites — typical of news broadcasts
- Lifted blacks (not crushed) for SDR broadcast compliance
- Saturation: slightly reduced (-5 to -10%) for credibility
- Good reference: BBC News, NDTV, CNN color palette

**How to create:**
1. Open DaVinci Resolve → Color page
2. Apply your grade to a neutral reference clip
3. File → Export LUT → `.cube` format, 33-point
4. Name: `broadcast.cube`

**Verify with ffprobe:**
```bash
# Quick test — apply LUT to a test frame and check output
ffmpeg -i test_frame.jpg \
  -vf "lut3d='broadcast.cube'" \
  test_graded.jpg -y && echo "LUT applied successfully"
```

---

## 6. cinematic.cube — Cinematic LUT (Optional)

Alternative color grade for a more filmic look (currently unused by default).

| Property | Requirement |
|---|---|
| Format | `.cube` 3D LUT |
| LUT size | 33×33×33 |
| Intent | Cinematic, slightly desaturated, warm shadows |

---

## 7. neutral.cube — No-Grade Pass-Through LUT

Used when `colorGrade: "neutral"` is specified. Acts as identity — no grade applied.

**Create a neutral identity LUT:**
```bash
# FFmpeg can generate one
ffmpeg -f lavfi -i color=c=gray:s=1x1:r=1 \
  -vf "lut3d,haldclut=level=4" \
  -frames:v 1 neutral_hald.png

# Or use this Python snippet to generate a .cube identity LUT:
python3 -c "
size = 33
print('LUT_3D_SIZE', size)
for b in range(size):
  for g in range(size):
    for r in range(size):
      print(f'{r/(size-1):.6f} {g/(size-1):.6f} {b/(size-1):.6f}')
" > neutral.cube
```

---

## 8. room_tone.wav — Ambient Audio

Mixed under the voice track at -30 dB to fill digital silence (Step 8).

| Property | Requirement |
|---|---|
| Format | WAV (uncompressed) or MP3 |
| Duration | 10–30 seconds (looped automatically by the pipeline) |
| Channels | Mono or stereo |
| Sample rate | 44.1 kHz |
| Bit depth | 16-bit or 24-bit |
| Level | **-30 dBFS or quieter** (the pipeline applies additional -30 dB attenuation) |
| Content | Neutral room/studio ambient noise — no music, no voices |

**Recording guidance:**
- Record 30 seconds in your studio with no one talking
- AC hum, very faint air conditioning, slight room reverb are all fine
- Avoid traffic noise, birds, or identifiable sounds
- Normalise to -30 dBFS in Audacity/Adobe Audition before saving

**Quick room tone from noise generator:**
```bash
# Generate 30s of very soft pink noise as a placeholder
ffmpeg -f lavfi -i "anoisesrc=color=pink:amplitude=0.001:duration=30" \
  -ar 44100 -ac 1 room_tone.wav
```

**Verify level:**
```bash
ffmpeg -i room_tone.wav \
  -af "volumedetect" \
  -f null /dev/null 2>&1 | grep -E "mean_volume|max_volume"
# mean_volume should be around -30 dB or lower
```

---

## Local Asset Directory Structure

Place files in `./local-assets/` (gitignored — never commit branding assets):

```
local-assets/
├── intros/
│   ├── intro_news.mp4
│   └── intro_exam.mp4
├── outros/
│   └── outro_growuni.mp4
├── brand/
│   └── growuni_logo.png
├── luts/
│   ├── broadcast.cube
│   ├── cinematic.cube
│   └── neutral.cube
└── audio/
    └── room_tone.wav
```

Then upload:
```bash
./scripts/upload-assets.sh --assets-dir ./local-assets

# Dry run first to check what would be uploaded:
./scripts/upload-assets.sh --assets-dir ./local-assets --dry-run
```

---

## Replacing Assets

To update an asset after the pipeline is live:

1. Export the new version at the same filename
2. Verify dimensions/specs with the checks above
3. Upload (overwrites the existing S3 object):
   ```bash
   ./scripts/upload-assets.sh --assets-dir ./local-assets
   ```
4. The next video job will use the new asset automatically.

> Assets are downloaded fresh for each job, so there is no cache to invalidate.
