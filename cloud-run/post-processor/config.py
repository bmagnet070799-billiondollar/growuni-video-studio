"""
GrowUni Video Studio — Post-Processor Configuration

All values are read from environment variables so they can be injected
at Cloud Run deploy time without baking secrets into the image.
"""

import os

# ─── AWS / S3 ─────────────────────────────────────────────────────────────────

AWS_ACCESS_KEY_ID: str = os.environ.get("AWS_ACCESS_KEY_ID", "")
AWS_SECRET_ACCESS_KEY: str = os.environ.get("AWS_SECRET_ACCESS_KEY", "")
AWS_REGION: str = os.environ.get("AWS_REGION", "us-east-1")
S3_BUCKET: str = os.environ.get("S3_BUCKET", "growuni-video-studio")

# ─── Cloud Run ────────────────────────────────────────────────────────────────

PORT: int = int(os.environ.get("PORT", "8080"))
CLOUD_RUN_API_KEY: str = os.environ.get("CLOUD_RUN_API_KEY", "")

# ─── Processing ───────────────────────────────────────────────────────────────

TEMP_BASE_DIR: str = os.environ.get("TEMP_DIR", "/tmp")

# ─── S3 Asset Paths ───────────────────────────────────────────────────────────
# Static production assets stored in S3 under the "assets/" prefix.
# These are uploaded once and referenced by every job.

_ASSETS = "assets"

S3_LUTS: dict[str, str] = {
    "broadcast": f"{_ASSETS}/luts/broadcast.cube",
    "cinematic": f"{_ASSETS}/luts/cinematic.cube",
    "neutral":   f"{_ASSETS}/luts/neutral.cube",
}

S3_INTRO: dict[str, str] = {
    "news": f"{_ASSETS}/intros/intro_news.mp4",
    "exam": f"{_ASSETS}/intros/intro_exam.mp4",
}

S3_OUTRO:      str = f"{_ASSETS}/outros/outro_growuni.mp4"
S3_LOGO:       str = f"{_ASSETS}/brand/growuni_logo.png"
S3_ROOM_TONE:  str = f"{_ASSETS}/audio/room_tone.wav"

# ─── Output S3 Key Patterns ───────────────────────────────────────────────────
# Must match the TypeScript finalVideoKey() / thumbnailKey() helpers in s3.ts
# so Firebase can construct presigned URLs from these keys.

def final_video_s3_key(job_id: str) -> str:
    return f"final/{job_id}/final.mp4"

def thumbnail_s3_key(job_id: str) -> str:
    return f"thumbnails/{job_id}/thumb.jpg"

# ─── FFmpeg Quality Settings ──────────────────────────────────────────────────

# H.264 CRF 23 = visually lossless for broadcast, ~38% smaller than CRF 18
FFMPEG_CRF: int = 23
FFMPEG_PRESET: str = "medium"   # quality/speed tradeoff

# Video resolution (portrait, matching HeyGen output)
VIDEO_WIDTH:  int = 1080
VIDEO_HEIGHT: int = 1920

# Audio target
AUDIO_LUFS:   float = -14.0   # EBU R128 broadcast standard
AUDIO_TP:     float = -1.0    # true peak ceiling (dB)
AUDIO_LRA:    float = 11.0    # loudness range
AUDIO_BITRATE: str  = "192k"  # AAC output bitrate

# Film grain (noise amplitude — 1-3 is subtle, 8+ is heavy film)
FILM_GRAIN_STRENGTH: int = 2

# Logo overlay dimensions and position (portrait frame)
LOGO_WIDTH:  int = 100          # px — scaled to this width
LOGO_MARGIN: int = 25           # px from edges
LOGO_ALPHA:  float = 0.85       # 85% opacity

# Thumbnail
THUMB_FRAME_SEC: int = 3        # extract frame at T=3s
THUMB_GRADIENT_HEIGHT_RATIO: float = 0.35  # gradient covers bottom 35%

# ─── Validation ───────────────────────────────────────────────────────────────

def validate() -> list[str]:
    """Return a list of missing required config values."""
    missing = []
    if not AWS_ACCESS_KEY_ID:
        missing.append("AWS_ACCESS_KEY_ID")
    if not AWS_SECRET_ACCESS_KEY:
        missing.append("AWS_SECRET_ACCESS_KEY")
    if not S3_BUCKET:
        missing.append("S3_BUCKET")
    if not CLOUD_RUN_API_KEY:
        missing.append("CLOUD_RUN_API_KEY")
    return missing
