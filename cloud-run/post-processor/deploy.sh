#!/usr/bin/env bash
# GrowUni Video Studio — Post-Processor Deploy Script
#
# Builds the Docker image and deploys to Google Cloud Run.
# Secrets are injected as environment variables from Google Secret Manager.
#
# Usage:
#   ./deploy.sh [--project PROJECT_ID] [--region REGION]
#
# Prerequisites:
#   gcloud CLI authenticated (`gcloud auth login`)
#   Docker installed and running
#   Google Secret Manager secrets created (see comments below)

set -euo pipefail

# ─── Configuration ────────────────────────────────────────────────────────────

PROJECT_ID="${GCLOUD_PROJECT:-growuni-video-studio}"
REGION="${GCLOUD_REGION:-us-central1}"
SERVICE_NAME="growuni-post-processor"
IMAGE_NAME="gcr.io/${PROJECT_ID}/${SERVICE_NAME}"

# Cloud Run resource allocation
CPU="4"                 # 4 vCPUs for FFmpeg parallelism
MEMORY="8Gi"            # 8 GB for intermediate video buffers
MAX_INSTANCES="10"      # Scale up to 10 concurrent jobs
MIN_INSTANCES="0"       # Scale to zero when idle
REQUEST_TIMEOUT="3600"  # 60-minute max (FFmpeg can take 10-15 min for long videos)
CONCURRENCY="4"         # 4 concurrent requests per instance (background threads)

# ─── Parse args ───────────────────────────────────────────────────────────────

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project) PROJECT_ID="$2"; shift 2 ;;
    --region)  REGION="$2";     shift 2 ;;
    *)         echo "Unknown flag: $1"; exit 1 ;;
  esac
done

IMAGE_NAME="gcr.io/${PROJECT_ID}/${SERVICE_NAME}"

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  GrowUni Post-Processor Deploy"
echo "  Project : ${PROJECT_ID}"
echo "  Region  : ${REGION}"
echo "  Service : ${SERVICE_NAME}"
echo "  Image   : ${IMAGE_NAME}"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# ─── Build & Push ─────────────────────────────────────────────────────────────

echo ""
echo "▶ Building Docker image..."
docker build \
  --platform linux/amd64 \
  -t "${IMAGE_NAME}:latest" \
  .

echo ""
echo "▶ Pushing to Google Container Registry..."
docker push "${IMAGE_NAME}:latest"

# ─── Deploy ───────────────────────────────────────────────────────────────────
# Secrets are mounted from Google Secret Manager.
# Create them once with:
#   gcloud secrets create AWS_ACCESS_KEY_ID --data-file=- <<< "your-key"
#   gcloud secrets create AWS_SECRET_ACCESS_KEY --data-file=- <<< "your-secret"
#   gcloud secrets create CLOUD_RUN_API_KEY --data-file=- <<< "your-api-key"

echo ""
echo "▶ Deploying to Cloud Run..."
gcloud run deploy "${SERVICE_NAME}" \
  --image "${IMAGE_NAME}:latest" \
  --platform managed \
  --region "${REGION}" \
  --project "${PROJECT_ID}" \
  --cpu "${CPU}" \
  --memory "${MEMORY}" \
  --max-instances "${MAX_INSTANCES}" \
  --min-instances "${MIN_INSTANCES}" \
  --timeout "${REQUEST_TIMEOUT}" \
  --concurrency "${CONCURRENCY}" \
  --no-allow-unauthenticated \
  --set-env-vars "AWS_REGION=us-east-1,S3_BUCKET=growuni-video-studio,TEMP_DIR=/tmp" \
  --set-secrets "AWS_ACCESS_KEY_ID=AWS_ACCESS_KEY_ID:latest" \
  --set-secrets "AWS_SECRET_ACCESS_KEY=AWS_SECRET_ACCESS_KEY:latest" \
  --set-secrets "CLOUD_RUN_API_KEY=CLOUD_RUN_API_KEY:latest"

# ─── Output URL ───────────────────────────────────────────────────────────────

echo ""
echo "▶ Fetching service URL..."
SERVICE_URL=$(gcloud run services describe "${SERVICE_NAME}" \
  --region "${REGION}" \
  --project "${PROJECT_ID}" \
  --format="value(status.url)")

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Deploy complete!"
echo "  Service URL: ${SERVICE_URL}"
echo ""
echo "  Health check:"
echo "  curl -s ${SERVICE_URL}/health"
echo ""
echo "  Update Firestore settings/studio → cloudRun.url with:"
echo "  ${SERVICE_URL}"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
