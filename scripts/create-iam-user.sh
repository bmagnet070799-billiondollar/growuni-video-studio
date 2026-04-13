#!/usr/bin/env bash
# GrowUni Video Studio — IAM User Setup Script
#
# Creates the video-studio-service IAM user with a least-privilege policy
# scoped exclusively to the growuni-video-studio S3 bucket.
#
# Outputs:
#   - IAM user: video-studio-service
#   - IAM policy: GrowUniVideoStudioS3Policy
#   - Access key credentials (printed to stdout — save them immediately)
#
# IMPORTANT: The secret access key is shown ONCE. Copy it before closing the terminal.
#
# Usage:
#   ./scripts/create-iam-user.sh
#
# Prerequisites:
#   AWS CLI v2 configured with IAM admin credentials

set -euo pipefail

# ─── Configuration ────────────────────────────────────────────────────────────

BUCKET="growuni-video-studio"
IAM_USER="video-studio-service"
POLICY_NAME="GrowUniVideoStudioS3Policy"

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
echo "  Creating IAM user for GrowUni Video Studio"
echo "  User   : ${IAM_USER}"
echo "  Policy : ${POLICY_NAME}"
echo "  Account: ${ACCOUNT_ID}"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# ─── Step 1: Check for existing user ──────────────────────────────────────────

step "Checking if user '${IAM_USER}' already exists"
if aws iam get-user --user-name "${IAM_USER}" &>/dev/null; then
  warn "User '${IAM_USER}' already exists."
  warn "Skipping user creation. Will still try to attach policy and create a new access key."
  USER_EXISTS=true
else
  USER_EXISTS=false
fi

# ─── Step 2: Create IAM User ──────────────────────────────────────────────────

if [ "${USER_EXISTS}" = "false" ]; then
  step "Creating IAM user: ${IAM_USER}"
  aws iam create-user \
    --user-name "${IAM_USER}" \
    --tags \
      Key=Project,Value=growuni-video-studio \
      Key=Purpose,Value=s3-service-account \
      Key=ManagedBy,Value=growuni-video-studio-scripts
  log "User created: ${IAM_USER}"
fi

# ─── Step 3: Create IAM Policy ────────────────────────────────────────────────

step "Creating IAM policy: ${POLICY_NAME}"

POLICY_ARN="arn:aws:iam::${ACCOUNT_ID}:policy/${POLICY_NAME}"

# Check if policy already exists
if aws iam get-policy --policy-arn "${POLICY_ARN}" &>/dev/null; then
  warn "Policy '${POLICY_NAME}' already exists — skipping creation"
else
  POLICY_DOCUMENT='{
    "Version": "2012-10-17",
    "Statement": [
      {
        "Sid": "S3BucketListAccess",
        "Effect": "Allow",
        "Action": [
          "s3:ListBucket",
          "s3:GetBucketLocation"
        ],
        "Resource": "arn:aws:s3:::'"${BUCKET}"'"
      },
      {
        "Sid": "S3ObjectAccess",
        "Effect": "Allow",
        "Action": [
          "s3:GetObject",
          "s3:GetObjectAttributes",
          "s3:PutObject",
          "s3:DeleteObject",
          "s3:AbortMultipartUpload",
          "s3:ListMultipartUploadParts",
          "s3:CreateMultipartUpload",
          "s3:CompleteMultipartUpload"
        ],
        "Resource": "arn:aws:s3:::'"${BUCKET}"'/*"
      }
    ]
  }'

  aws iam create-policy \
    --policy-name "${POLICY_NAME}" \
    --description "Least-privilege S3 access for GrowUni Video Studio pipeline. Scoped to growuni-video-studio bucket only." \
    --policy-document "${POLICY_DOCUMENT}" \
    --tags \
      Key=Project,Value=growuni-video-studio \
      Key=ManagedBy,Value=growuni-video-studio-scripts \
    > /dev/null

  log "Policy created: ${POLICY_ARN}"
fi

# ─── Step 4: Attach Policy to User ────────────────────────────────────────────

step "Attaching policy to user"
aws iam attach-user-policy \
  --user-name "${IAM_USER}" \
  --policy-arn "${POLICY_ARN}"
log "Policy attached: ${POLICY_NAME} → ${IAM_USER}"

# ─── Step 5: Create Access Key ────────────────────────────────────────────────

step "Generating access key"

# Warn if user already has keys
EXISTING_KEYS=$(aws iam list-access-keys --user-name "${IAM_USER}" \
  --query 'AccessKeyMetadata[].AccessKeyId' --output text)

if [ -n "${EXISTING_KEYS}" ]; then
  warn "User already has access key(s): ${EXISTING_KEYS}"
  warn "AWS allows max 2 keys per user. Creating a new one anyway."
  echo "  (Delete old keys in the IAM console once you have saved the new one)"
fi

KEY_OUTPUT=$(aws iam create-access-key --user-name "${IAM_USER}")
ACCESS_KEY_ID=$(echo "${KEY_OUTPUT}" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['AccessKey']['AccessKeyId'])")
SECRET_ACCESS_KEY=$(echo "${KEY_OUTPUT}" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['AccessKey']['SecretAccessKey'])")

# ─── Summary ──────────────────────────────────────────────────────────────────

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  IAM user created successfully!"
echo ""
echo "  ┌─────────────────────────────────────────────┐"
echo "  │  SAVE THESE CREDENTIALS — SHOWN ONCE ONLY   │"
echo "  ├─────────────────────────────────────────────┤"
echo "  │  AWS_ACCESS_KEY_ID:                         │"
echo "  │    ${ACCESS_KEY_ID}"
echo "  │                                             │"
echo "  │  AWS_SECRET_ACCESS_KEY:                     │"
echo "  │    ${SECRET_ACCESS_KEY}"
echo "  │                                             │"
echo "  │  AWS_REGION:    ap-south-1                  │"
echo "  │  S3_BUCKET:     growuni-video-studio        │"
echo "  └─────────────────────────────────────────────┘"
echo ""
echo "  Add these to:"
echo "    • Google Secret Manager (for Cloud Run)"
echo "    • Firestore settings/studio → aws.accessKeyId / aws.secretAccessKey"
echo "    • functions/.env (for local Firebase emulator)"
echo ""
echo "  Next steps:"
echo "    1. Create the CloudFront distribution (see docs/AWS_SETUP.md Part H)"
echo "    2. Apply the bucket policy (docs/AWS_SETUP.md Part C)"
echo "    3. Upload branding assets: ./scripts/upload-assets.sh"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
