#!/usr/bin/env bash
# GrowUni Video Studio — S3 Bucket Setup Script
#
# Creates the growuni-video-studio S3 bucket with all required settings:
#   - ap-south-1 (Mumbai) region
#   - All public access blocked (CloudFront OAC only)
#   - SSE-S3 encryption
#   - CORS for dashboard uploads
#   - Lifecycle rules for temp/ and manual-edit/ cleanup
#
# IMPORTANT: This creates a NEW, ISOLATED bucket.
# Do not run this if the bucket already exists.
#
# Usage:
#   ./scripts/create-s3-bucket.sh
#
# Prerequisites:
#   AWS CLI v2 configured with admin/power-user credentials
#   Run: aws configure (or set AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY env vars)

set -euo pipefail

# ─── Configuration ────────────────────────────────────────────────────────────

BUCKET="growuni-video-studio"
REGION="ap-south-1"

# ─── Helpers ──────────────────────────────────────────────────────────────────

log()  { echo "  ✓ $*"; }
warn() { echo "  ⚠ $*"; }
step() { echo ""; echo "▶ $*"; }

# ─── Preflight ────────────────────────────────────────────────────────────────

step "Verifying AWS credentials"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
CALLER=$(aws sts get-caller-identity --query Arn --output text)
log "Account: ${ACCOUNT_ID}"
log "Caller:  ${CALLER}"

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Creating S3 bucket for GrowUni Video Studio"
echo "  Bucket : ${BUCKET}"
echo "  Region : ${REGION}"
echo "  Account: ${ACCOUNT_ID}"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Check bucket doesn't already exist
if aws s3api head-bucket --bucket "${BUCKET}" 2>/dev/null; then
  warn "Bucket '${BUCKET}' already exists. Exiting to avoid accidental overwrite."
  warn "If you want to reconfigure it, apply individual steps manually."
  exit 1
fi

# ─── Step 1: Create Bucket ────────────────────────────────────────────────────

step "Creating bucket: s3://${BUCKET} in ${REGION}"
aws s3api create-bucket \
  --bucket "${BUCKET}" \
  --region "${REGION}" \
  --create-bucket-configuration LocationConstraint="${REGION}"
log "Bucket created"

# ─── Step 2: Block All Public Access ─────────────────────────────────────────

step "Blocking all public access"
aws s3api put-public-access-block \
  --bucket "${BUCKET}" \
  --public-access-block-configuration \
    "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"
log "Public access blocked"

# ─── Step 3: Enable SSE-S3 Encryption ────────────────────────────────────────

step "Enabling SSE-S3 encryption"
aws s3api put-bucket-encryption \
  --bucket "${BUCKET}" \
  --server-side-encryption-configuration '{
    "Rules": [{
      "ApplyServerSideEncryptionByDefault": {
        "SSEAlgorithm": "AES256"
      },
      "BucketKeyEnabled": true
    }]
  }'
log "Encryption enabled (AES256)"

# ─── Step 4: Disable Versioning ───────────────────────────────────────────────

step "Disabling versioning"
aws s3api put-bucket-versioning \
  --bucket "${BUCKET}" \
  --versioning-configuration Status=Suspended
log "Versioning disabled"

# ─── Step 5: CORS Configuration ───────────────────────────────────────────────

step "Applying CORS configuration"
aws s3api put-bucket-cors \
  --bucket "${BUCKET}" \
  --cors-configuration '{
    "CORSRules": [{
      "AllowedHeaders": ["*"],
      "AllowedMethods": ["GET","PUT","POST","HEAD"],
      "AllowedOrigins": [
        "https://growuni-video-studio.web.app",
        "https://growuni-video-studio.firebaseapp.com",
        "http://localhost:3000"
      ],
      "ExposeHeaders": ["ETag","Content-Length","Content-Type"],
      "MaxAgeSeconds": 3600
    }]
  }'
log "CORS applied (Firebase Hosting + localhost:3000)"

# ─── Step 6: Lifecycle Rules ──────────────────────────────────────────────────

step "Creating lifecycle rules"
aws s3api put-bucket-lifecycle-configuration \
  --bucket "${BUCKET}" \
  --lifecycle-configuration '{
    "Rules": [
      {
        "ID": "delete-temp-files",
        "Status": "Enabled",
        "Filter": {"Prefix": "temp/"},
        "Expiration": {"Days": 1}
      },
      {
        "ID": "delete-manual-edit-files",
        "Status": "Enabled",
        "Filter": {"Prefix": "manual-edit/"},
        "Expiration": {"Days": 7}
      }
    ]
  }'
log "Lifecycle: temp/ → 1 day, manual-edit/ → 7 days"

# ─── Step 7: Create Folder Structure ─────────────────────────────────────────

step "Initializing folder structure"
PREFIXES=(
  "audio/"
  "raw/"
  "enhanced/"
  "final/"
  "thumbnails/"
  "avatars/"
  "contracts/"
  "assets/intros/"
  "assets/outros/"
  "assets/brand/"
  "assets/luts/"
  "assets/audio/"
  "manual-edit/"
  "temp/"
)

for prefix in "${PREFIXES[@]}"; do
  aws s3api put-object \
    --bucket "${BUCKET}" \
    --key "${prefix}.keep" \
    --body /dev/null \
    --content-length 0 \
    > /dev/null
  log "Created ${prefix}"
done

# ─── Step 8: Tag the Bucket ───────────────────────────────────────────────────

step "Tagging bucket"
aws s3api put-bucket-tagging \
  --bucket "${BUCKET}" \
  --tagging '{
    "TagSet": [
      {"Key": "Project", "Value": "growuni-video-studio"},
      {"Key": "Environment", "Value": "production"},
      {"Key": "ManagedBy", "Value": "growuni-video-studio-scripts"},
      {"Key": "Purpose", "Value": "ai-video-pipeline"}
    ]
  }'
log "Tags applied"

# ─── Summary ──────────────────────────────────────────────────────────────────

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  S3 bucket created successfully!"
echo ""
echo "  Next steps:"
echo "  1. Run ./scripts/create-iam-user.sh to create the service account"
echo "  2. Create the CloudFront distribution (see docs/AWS_SETUP.md Part H)"
echo "  3. After CloudFront is created, apply the bucket policy from Part C"
echo "  4. Run ./scripts/upload-assets.sh to upload branding assets"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
