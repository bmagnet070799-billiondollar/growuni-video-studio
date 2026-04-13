#!/usr/bin/env bash
# GrowUni Video Studio — Asset Upload Script
#
# Uploads static branding assets to s3://growuni-video-studio/assets/
# These are used by every video in the pipeline.
#
# Expected local asset files (see docs/ASSET_REQUIREMENTS.md for specs):
#
#   assets/intros/intro_news.mp4       1080x1920 vertical, H.264
#   assets/intros/intro_exam.mp4       1080x1920 vertical, H.264
#   assets/outros/outro_growuni.mp4    1080x1920 vertical, H.264
#   assets/brand/growuni_logo.png      Transparent PNG, max 200px wide
#   assets/luts/broadcast.cube         3D LUT for news color grade
#   assets/luts/cinematic.cube         3D LUT for cinematic style
#   assets/luts/neutral.cube           3D LUT pass-through (no grade)
#   assets/audio/room_tone.wav         10s ambient audio, -30 dB
#
# Usage:
#   ./scripts/upload-assets.sh [--assets-dir PATH] [--dry-run]
#
#   --assets-dir PATH    Local directory containing asset files
#                        Default: ./local-assets (gitignored)
#   --dry-run            Print what would be uploaded without uploading

set -euo pipefail

# ─── Configuration ────────────────────────────────────────────────────────────

BUCKET="growuni-video-studio"
REGION="ap-south-1"
ASSETS_DIR="./local-assets"
DRY_RUN=false

# ─── Parse args ───────────────────────────────────────────────────────────────

while [[ $# -gt 0 ]]; do
  case "$1" in
    --assets-dir) ASSETS_DIR="$2"; shift 2 ;;
    --dry-run)    DRY_RUN=true;    shift   ;;
    *) echo "Unknown flag: $1"; exit 1 ;;
  esac
done

# ─── Helpers ──────────────────────────────────────────────────────────────────

log()  { echo "  ✓ $*"; }
warn() { echo "  ⚠ $*"; }
skip() { echo "  – $*"; }
step() { echo ""; echo "▶ $*"; }
dry()  { echo "  [DRY-RUN] would upload: $*"; }

upload() {
  local local_path="$1"
  local s3_key="$2"
  local content_type="$3"

  if [ ! -f "${local_path}" ]; then
    warn "MISSING: ${local_path} (skipping — see docs/ASSET_REQUIREMENTS.md)"
    return
  fi

  local size_kb
  size_kb=$(du -k "${local_path}" | cut -f1)

  if [ "${DRY_RUN}" = "true" ]; then
    dry "${local_path} → s3://${BUCKET}/${s3_key} (${size_kb} KB)"
    return
  fi

  aws s3 cp \
    "${local_path}" \
    "s3://${BUCKET}/${s3_key}" \
    --content-type "${content_type}" \
    --region "${REGION}" \
    --server-side-encryption AES256 \
    --no-progress

  log "Uploaded: ${s3_key} (${size_kb} KB)"
}

verify_video() {
  local path="$1"
  local expected_w="$2"
  local expected_h="$3"

  if [ ! -f "${path}" ]; then
    return  # Missing file is handled by upload()
  fi

  if ! command -v ffprobe &>/dev/null; then
    warn "ffprobe not found — skipping dimension verification for ${path}"
    return
  fi

  local dims
  dims=$(ffprobe -v error -select_streams v:0 \
    -show_entries stream=width,height \
    -of csv=p=0 "${path}" 2>/dev/null || echo "0,0")

  local w h
  w=$(echo "${dims}" | cut -d',' -f1)
  h=$(echo "${dims}" | cut -d',' -f2)

  if [ "${w}" = "${expected_w}" ] && [ "${h}" = "${expected_h}" ]; then
    log "Verified: ${path} is ${w}x${h}"
  else
    warn "DIMENSION MISMATCH: ${path} is ${w}x${h}, expected ${expected_w}x${expected_h}"
    warn "Videos with wrong dimensions will cause concat filter failures."
    warn "Re-export from your video editor at ${expected_w}x${expected_h} before uploading."
  fi
}

# ─── Preflight ────────────────────────────────────────────────────────────────

step "Verifying AWS credentials"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
log "Account: ${ACCOUNT_ID}"

step "Checking bucket access"
if ! aws s3api head-bucket --bucket "${BUCKET}" 2>/dev/null; then
  echo ""
  echo "  ERROR: Bucket '${BUCKET}' does not exist or is not accessible."
  echo "  Run ./scripts/create-s3-bucket.sh first."
  exit 1
fi
log "Bucket accessible: s3://${BUCKET}"

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  GrowUni Video Studio — Asset Upload"
echo "  Source   : ${ASSETS_DIR}"
echo "  Bucket   : s3://${BUCKET}"
if [ "${DRY_RUN}" = "true" ]; then
echo "  Mode     : DRY RUN (no files will be uploaded)"
fi
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if [ ! -d "${ASSETS_DIR}" ]; then
  echo ""
  echo "  ERROR: Assets directory not found: ${ASSETS_DIR}"
  echo ""
  echo "  Create it and add your asset files:"
  echo "    mkdir -p ${ASSETS_DIR}/intros ${ASSETS_DIR}/outros"
  echo "    mkdir -p ${ASSETS_DIR}/brand ${ASSETS_DIR}/luts ${ASSETS_DIR}/audio"
  echo ""
  echo "  See docs/ASSET_REQUIREMENTS.md for exact specs."
  exit 1
fi

# ─── Verify Video Dimensions ──────────────────────────────────────────────────

step "Verifying video dimensions (requires ffprobe)"
verify_video "${ASSETS_DIR}/intros/intro_news.mp4"  1080 1920
verify_video "${ASSETS_DIR}/intros/intro_exam.mp4"  1080 1920
verify_video "${ASSETS_DIR}/outros/outro_growuni.mp4" 1080 1920

# ─── Upload Intro Videos ──────────────────────────────────────────────────────

step "Uploading intro videos"
upload "${ASSETS_DIR}/intros/intro_news.mp4"  "assets/intros/intro_news.mp4"  "video/mp4"
upload "${ASSETS_DIR}/intros/intro_exam.mp4"  "assets/intros/intro_exam.mp4"  "video/mp4"

# ─── Upload Outro Video ───────────────────────────────────────────────────────

step "Uploading outro video"
upload "${ASSETS_DIR}/outros/outro_growuni.mp4" "assets/outros/outro_growuni.mp4" "video/mp4"

# ─── Upload Logo ──────────────────────────────────────────────────────────────

step "Uploading brand assets"
upload "${ASSETS_DIR}/brand/growuni_logo.png" "assets/brand/growuni_logo.png" "image/png"

# ─── Upload LUT Files ─────────────────────────────────────────────────────────

step "Uploading LUT files"
upload "${ASSETS_DIR}/luts/broadcast.cube" "assets/luts/broadcast.cube" "application/octet-stream"
upload "${ASSETS_DIR}/luts/cinematic.cube" "assets/luts/cinematic.cube" "application/octet-stream"
upload "${ASSETS_DIR}/luts/neutral.cube"   "assets/luts/neutral.cube"   "application/octet-stream"

# ─── Upload Room Tone ─────────────────────────────────────────────────────────

step "Uploading audio assets"
upload "${ASSETS_DIR}/audio/room_tone.wav" "assets/audio/room_tone.wav" "audio/wav"

# ─── Verify Uploads ───────────────────────────────────────────────────────────

if [ "${DRY_RUN}" = "false" ]; then
  step "Verifying uploaded assets in S3"
  echo ""
  aws s3 ls "s3://${BUCKET}/assets/" --recursive --human-readable \
    | grep -v '\.keep$' \
    | awk '{printf "  %-8s  %s\n", $3, $5}'
fi

# ─── Summary ──────────────────────────────────────────────────────────────────

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
if [ "${DRY_RUN}" = "true" ]; then
echo "  Dry run complete. Run without --dry-run to upload."
else
echo "  Asset upload complete!"
echo ""
echo "  S3 paths used by the pipeline (config.py):"
echo "    assets/intros/intro_news.mp4    → S3_INTRO['news']"
echo "    assets/intros/intro_exam.mp4    → S3_INTRO['exam']"
echo "    assets/outros/outro_growuni.mp4 → S3_OUTRO"
echo "    assets/brand/growuni_logo.png   → S3_LOGO"
echo "    assets/luts/broadcast.cube      → S3_LUTS['broadcast']"
echo "    assets/luts/cinematic.cube      → S3_LUTS['cinematic']"
echo "    assets/luts/neutral.cube        → S3_LUTS['neutral']"
echo "    assets/audio/room_tone.wav      → S3_ROOM_TONE"
echo ""
echo "  Any MISSING warnings above mean those pipeline steps will be"
echo "  skipped gracefully (intro/outro/LUT/room_tone are all optional)."
fi
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
