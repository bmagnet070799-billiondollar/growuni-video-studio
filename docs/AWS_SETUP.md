# AWS S3 + CloudFront Setup — GrowUni Video Studio

> **IMPORTANT — ISOLATED RESOURCES**
> This guide creates a **brand-new, dedicated** S3 bucket and CloudFront distribution
> for GrowUni Video Studio. These are completely separate from any other GrowUni AWS
> resources (websites, apps, existing buckets). Same AWS account, but isolated.
> Do not modify or reuse existing buckets or distributions.

---

## Prerequisites

- AWS account with admin or power-user IAM access
- AWS CLI v2 installed and configured (`aws configure`)
- Confirm you are in the correct account before running any commands:

```bash
aws sts get-caller-identity
# Should return your account ID — verify it's the right account
```

---

## Overview

| Resource | Name / Value |
|---|---|
| S3 Bucket | `growuni-video-studio` |
| Region | `ap-south-1` (Mumbai) |
| IAM User | `video-studio-service` |
| CloudFront Distribution | new distribution (domain assigned after creation) |
| Access method | CloudFront OAC (Origin Access Control) — **not** legacy OAI |

---

## Part A — Create the S3 Bucket

### AWS Console

1. Open **S3** → **Create bucket**
2. **Bucket name**: `growuni-video-studio`
3. **AWS Region**: `ap-south-1` (Asia Pacific — Mumbai)
4. **Object Ownership**: ACLs disabled (recommended)
5. **Block Public Access**: ✅ Block **all** public access (all four checkboxes on)
   > Videos are served through CloudFront, never directly from S3
6. **Bucket Versioning**: Disabled
7. **Default encryption**:
   - Encryption type: `Amazon S3 managed keys (SSE-S3)`
   - Bucket key: Enabled
8. Click **Create bucket**

### CLI

```bash
# Create bucket in ap-south-1
aws s3api create-bucket \
  --bucket growuni-video-studio \
  --region ap-south-1 \
  --create-bucket-configuration LocationConstraint=ap-south-1

# Block all public access
aws s3api put-public-access-block \
  --bucket growuni-video-studio \
  --public-access-block-configuration \
    "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"

# Enable SSE-S3 encryption
aws s3api put-bucket-encryption \
  --bucket growuni-video-studio \
  --server-side-encryption-configuration '{
    "Rules": [{
      "ApplyServerSideEncryptionByDefault": {
        "SSEAlgorithm": "AES256"
      },
      "BucketKeyEnabled": true
    }]
  }'

# Disable versioning (explicitly)
aws s3api put-bucket-versioning \
  --bucket growuni-video-studio \
  --versioning-configuration Status=Suspended
```

---

## Part B — Bucket Folder Structure

S3 has no real folders — these are key prefixes. Create placeholder files
to initialise each prefix, or just let the pipeline create them on first use.

```
growuni-video-studio/
├── audio/              ElevenLabs voice MP3s        audio/{job_id}/voice.mp3
├── raw/                HeyGen raw renders            raw/{job_id}/heygen_raw.mp4
├── enhanced/           Sync Labs lip-synced          enhanced/{job_id}/lipsync.mp4
├── final/              Post-processed final videos   final/{job_id}/final.mp4
├── thumbnails/         Generated JPEG thumbnails     thumbnails/{job_id}/thumb.jpg
├── avatars/            Avatar profile photos          avatars/{avatar_id}.jpg
├── contracts/          Creator license PDFs
├── assets/             Static branding (upload once, used by every job)
│   ├── intros/
│   │   ├── intro_news.mp4        1080x1920 vertical, H.264
│   │   └── intro_exam.mp4        1080x1920 vertical, H.264
│   ├── outros/
│   │   └── outro_growuni.mp4     1080x1920 vertical, H.264
│   ├── brand/
│   │   └── growuni_logo.png      Transparent PNG, max 200px wide
│   ├── luts/
│   │   ├── broadcast.cube        3D LUT — news videos
│   │   ├── cinematic.cube        3D LUT — optional style
│   │   └── neutral.cube          3D LUT — no grade (pass-through)
│   └── audio/
│       └── room_tone.wav         10s ambient audio, -30 dB
├── manual-edit/        Downloads for external editing (auto-deleted after 7d)
└── temp/               Processing temp files (auto-deleted after 1d)
```

### Initialize asset folders (CLI)

```bash
# Create placeholder .keep files so folders appear in the console
for prefix in audio raw enhanced final thumbnails avatars contracts \
              assets/intros assets/outros assets/brand assets/luts assets/audio \
              manual-edit temp; do
  aws s3api put-object \
    --bucket growuni-video-studio \
    --key "${prefix}/.keep" \
    --body /dev/null
done
```

---

## Part C — Bucket Policy (CloudFront OAC + IAM User)

> Apply this **after** you have the CloudFront distribution ARN (Part H).
> Replace `CLOUDFRONT_DISTRIBUTION_ARN` with the actual ARN.

### AWS Console

1. Go to your bucket → **Permissions** → **Bucket policy** → Edit
2. Paste the policy below (fill in the CloudFront ARN)

### Policy JSON

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowCloudFrontOAC",
      "Effect": "Allow",
      "Principal": {
        "Service": "cloudfront.amazonaws.com"
      },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::growuni-video-studio/*",
      "Condition": {
        "StringEquals": {
          "AWS:SourceArn": "CLOUDFRONT_DISTRIBUTION_ARN"
        }
      }
    },
    {
      "Sid": "AllowServiceUser",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::ACCOUNT_ID:user/video-studio-service"
      },
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:ListBucket"
      ],
      "Resource": [
        "arn:aws:s3:::growuni-video-studio",
        "arn:aws:s3:::growuni-video-studio/*"
      ]
    }
  ]
}
```

### Apply via CLI (after filling in ARNs)

```bash
# Get your account ID
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
CF_ARN="arn:aws:cloudfront::${ACCOUNT_ID}:distribution/YOUR_DISTRIBUTION_ID"

aws s3api put-bucket-policy \
  --bucket growuni-video-studio \
  --policy "{
    \"Version\": \"2012-10-17\",
    \"Statement\": [
      {
        \"Sid\": \"AllowCloudFrontOAC\",
        \"Effect\": \"Allow\",
        \"Principal\": {\"Service\": \"cloudfront.amazonaws.com\"},
        \"Action\": \"s3:GetObject\",
        \"Resource\": \"arn:aws:s3:::growuni-video-studio/*\",
        \"Condition\": {
          \"StringEquals\": {\"AWS:SourceArn\": \"${CF_ARN}\"}
        }
      },
      {
        \"Sid\": \"AllowServiceUser\",
        \"Effect\": \"Allow\",
        \"Principal\": {\"AWS\": \"arn:aws:iam::${ACCOUNT_ID}:user/video-studio-service\"},
        \"Action\": [\"s3:GetObject\",\"s3:PutObject\",\"s3:DeleteObject\",\"s3:ListBucket\"],
        \"Resource\": [
          \"arn:aws:s3:::growuni-video-studio\",
          \"arn:aws:s3:::growuni-video-studio/*\"
        ]
      }
    ]
  }"
```

---

## Part D — CORS Configuration

Required so the Next.js dashboard (and Firebase Hosting) can generate presigned
upload URLs and fetch object metadata directly from S3.

### AWS Console

1. Bucket → **Permissions** → **Cross-origin resource sharing (CORS)** → Edit

### CORS JSON

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["GET", "PUT", "POST", "HEAD"],
    "AllowedOrigins": [
      "https://growuni-video-studio.web.app",
      "https://growuni-video-studio.firebaseapp.com",
      "http://localhost:3000"
    ],
    "ExposeHeaders": ["ETag", "Content-Length", "Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

> Update `AllowedOrigins` when your custom dashboard domain is set.

### CLI

```bash
aws s3api put-bucket-cors \
  --bucket growuni-video-studio \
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
```

---

## Part E — Lifecycle Rules

Automatically clean up short-lived files to avoid storage cost accumulation.

### AWS Console

1. Bucket → **Management** → **Lifecycle rules** → **Create lifecycle rule**

**Rule 1 — temp/ cleanup**
- Rule name: `delete-temp-files`
- Prefix: `temp/`
- Expire current versions after: **1 day**
- Delete expired object delete markers: Yes

**Rule 2 — manual-edit/ cleanup**
- Rule name: `delete-manual-edit-files`
- Prefix: `manual-edit/`
- Expire current versions after: **7 days**

### CLI

```bash
aws s3api put-bucket-lifecycle-configuration \
  --bucket growuni-video-studio \
  --lifecycle-configuration '{
    "Rules": [
      {
        "ID": "delete-temp-files",
        "Status": "Enabled",
        "Filter": {"Prefix": "temp/"},
        "Expiration": {"Days": 1},
        "NoncurrentVersionExpiration": {"NoncurrentDays": 1}
      },
      {
        "ID": "delete-manual-edit-files",
        "Status": "Enabled",
        "Filter": {"Prefix": "manual-edit/"},
        "Expiration": {"Days": 7}
      }
    ]
  }'
```

---

## Part F — Create IAM User: video-studio-service

> This is a **new** service account. It has access **only** to the
> `growuni-video-studio` bucket — nothing else in the account.

### AWS Console

1. Open **IAM** → **Users** → **Create user**
2. **User name**: `video-studio-service`
3. **Provide user access to the AWS Management Console**: ❌ No (programmatic only)
4. Click **Next** → **Attach policies directly** → **Create policy**

In the policy editor, switch to **JSON** and paste the policy from Part G.

5. Name the policy: `GrowUniVideoStudioS3Policy`
6. Return to user creation, attach `GrowUniVideoStudioS3Policy`
7. Click **Create user**

**Generate access key:**
1. Click the new user → **Security credentials** → **Create access key**
2. Use case: **Application running outside AWS**
3. ✅ Copy and save both values immediately — the secret is shown only once

### CLI

```bash
# Create user
aws iam create-user --user-name video-studio-service

# Create and attach policy (see Part G for full JSON)
aws iam create-policy \
  --policy-name GrowUniVideoStudioS3Policy \
  --policy-document file://scripts/iam-policy.json

# Get the policy ARN from the output above, then attach:
aws iam attach-user-policy \
  --user-name video-studio-service \
  --policy-arn arn:aws:iam::ACCOUNT_ID:policy/GrowUniVideoStudioS3Policy

# Create access key
aws iam create-access-key --user-name video-studio-service
# Save AccessKeyId and SecretAccessKey from the output
```

---

## Part G — IAM Policy JSON

Save as `scripts/iam-policy.json` (already included in this repo):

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
        "s3:GetObjectAttributes",
        "s3:AbortMultipartUpload",
        "s3:ListMultipartUploadParts"
      ],
      "Resource": [
        "arn:aws:s3:::growuni-video-studio",
        "arn:aws:s3:::growuni-video-studio/*"
      ]
    }
  ]
}
```

---

## Part H — Create CloudFront Distribution

### AWS Console

1. Open **CloudFront** → **Create distribution**

**Origin settings:**
- **Origin domain**: select `growuni-video-studio.s3.ap-south-1.amazonaws.com`
  from the dropdown (do not type manually)
- **Origin access**: `Origin access control settings (recommended)`
- Click **Create new OAC** → Name: `growuni-video-studio-oac` → Create
- **Enable Origin Shield**: No (adds latency for India-first traffic)

**Default cache behavior:**
- **Viewer protocol policy**: `Redirect HTTP to HTTPS`
- **Allowed HTTP methods**: `GET, HEAD`
- **Cache policy**: `CachingOptimized` (ID: 658327ea-f89d-4fab-a63d-7e88639e58f6)
- **Origin request policy**: `CORS-S3Origin`
- **Compress objects automatically**: Yes

**Distribution settings:**
- **Price class**: `Use only North America, Europe and Asia` (Price Class 200)
  > Covers India, SE Asia, Middle East, Europe, North America — excludes South America/Australia
- **Default root object**: _(leave blank)_
- **Description**: `GrowUni Video Studio — video delivery`

2. Click **Create distribution**
3. CloudFront will show a banner: **"Copy policy"** — click it and apply the policy to
   your S3 bucket (this is the OAC bucket policy from Part C)
4. Wait ~5 minutes for the distribution to deploy (Status: Deployed)

### Note your distribution values:

| Field | Where to find it |
|---|---|
| Distribution ID | CloudFront → Distributions → ID column |
| Distribution ARN | Distributions → your distribution → General tab → ARN |
| Domain name | `dXXXXXXXXXXXXXX.cloudfront.net` — General tab |

### CLI

```bash
# Create OAC first
OAC_ID=$(aws cloudfront create-origin-access-control \
  --origin-access-control-config '{
    "Name": "growuni-video-studio-oac",
    "Description": "OAC for growuni-video-studio bucket",
    "SigningProtocol": "sigv4",
    "SigningBehavior": "always",
    "OriginAccessControlOriginType": "s3"
  }' \
  --query 'OriginAccessControl.Id' \
  --output text)

echo "OAC ID: ${OAC_ID}"

# Create distribution
aws cloudfront create-distribution \
  --distribution-config '{
    "CallerReference": "growuni-video-studio-'$(date +%s)'",
    "Comment": "GrowUni Video Studio — video delivery",
    "DefaultCacheBehavior": {
      "TargetOriginId": "growuni-video-studio-s3",
      "ViewerProtocolPolicy": "redirect-to-https",
      "CachePolicyId": "658327ea-f89d-4fab-a63d-7e88639e58f6",
      "OriginRequestPolicyId": "88a5eaf4-2fd4-4709-b370-b4c650ea3fcf",
      "Compress": true,
      "AllowedMethods": {
        "Quantity": 2,
        "Items": ["GET","HEAD"],
        "CachedMethods": {"Quantity": 2,"Items": ["GET","HEAD"]}
      }
    },
    "Origins": {
      "Quantity": 1,
      "Items": [{
        "Id": "growuni-video-studio-s3",
        "DomainName": "growuni-video-studio.s3.ap-south-1.amazonaws.com",
        "S3OriginConfig": {"OriginAccessIdentity": ""},
        "OriginAccessControlId": "'${OAC_ID}'"
      }]
    },
    "PriceClass": "PriceClass_200",
    "Enabled": true,
    "HttpVersion": "http2and3"
  }'
```

---

## Part I — Environment Variables

Once all resources are created, collect these values and add them to:
- `functions/.env` (Firebase Functions)
- `web/.env.local` (Next.js dashboard)
- Google Secret Manager (for Cloud Run post-processor)
- Firestore `settings/studio` document (read by Firebase Functions at runtime)

```bash
# .env values to collect
AWS_ACCESS_KEY_ID=AKIA...           # from Part F access key creation
AWS_SECRET_ACCESS_KEY=...           # from Part F access key creation
AWS_REGION=ap-south-1
S3_BUCKET=growuni-video-studio
CLOUDFRONT_DOMAIN=dXXXXXXXXXXXXXX.cloudfront.net   # from Part H
```

### Add to Firestore settings/studio

In Firebase console → Firestore → `settings/studio` document, update the `aws` field:

```json
{
  "aws": {
    "accessKeyId": "AKIA...",
    "secretAccessKey": "...",
    "region": "ap-south-1",
    "bucket": "growuni-video-studio"
  },
  "cloudfront": {
    "distributionDomain": "dXXXXXXXXXXXXXX.cloudfront.net"
  }
}
```

---

## Verification Checklist

After completing all steps, verify with:

```bash
# 1. Bucket exists and is private
aws s3api get-bucket-location --bucket growuni-video-studio
aws s3api get-public-access-block --bucket growuni-video-studio

# 2. Encryption enabled
aws s3api get-bucket-encryption --bucket growuni-video-studio

# 3. Lifecycle rules applied
aws s3api get-bucket-lifecycle-configuration --bucket growuni-video-studio

# 4. IAM user exists and policy attached
aws iam list-attached-user-policies --user-name video-studio-service

# 5. Upload a test object
echo "test" | aws s3 cp - s3://growuni-video-studio/temp/test.txt
aws s3 ls s3://growuni-video-studio/temp/
aws s3 rm s3://growuni-video-studio/temp/test.txt

# 6. CloudFront distribution active
aws cloudfront list-distributions \
  --query "DistributionList.Items[?Comment=='GrowUni Video Studio — video delivery'].{ID:Id,Domain:DomainName,Status:Status}"
```

---

## Cost Estimates (monthly, ~100 videos/month)

| Service | Usage | Est. Cost |
|---|---|---|
| S3 Storage | ~50 GB (final videos + assets) | ~$1.15 |
| S3 PUT/GET requests | ~50k requests | ~$0.25 |
| CloudFront data transfer | ~100 GB (India-heavy traffic) | ~$8.50 |
| CloudFront requests | ~500k HTTP requests | ~$0.40 |
| **Total** | | **~$10–12/month** |

> Final video files (1080x1920, CRF 23) are typically 150–300 MB each.
> Audio and intermediate files are cleaned from pipeline paths after delivery.
