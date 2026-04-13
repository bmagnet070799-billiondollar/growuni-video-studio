"""
GrowUni Video Studio — Post-Processor Utilities

S3 download/upload helpers, callback sender, temp-file manager,
and ffprobe wrapper.
"""

import json
import logging
import os
import shutil
import subprocess
import time
from pathlib import Path
from typing import Optional

import boto3
import requests
from botocore.exceptions import BotoCoreError, ClientError

import config

logger = logging.getLogger(__name__)

# ─── S3 Client ────────────────────────────────────────────────────────────────

def _s3_client():
    """Create a boto3 S3 client with credentials from config."""
    return boto3.client(
        "s3",
        region_name=config.AWS_REGION,
        aws_access_key_id=config.AWS_ACCESS_KEY_ID,
        aws_secret_access_key=config.AWS_SECRET_ACCESS_KEY,
    )

# ─── Download Helpers ─────────────────────────────────────────────────────────

def download_from_url(url: str, local_path: str, label: str = "") -> str:
    """
    Download a file from a presigned HTTPS URL (not s3://).
    Returns the local_path on success.
    Streams in 8MB chunks to avoid memory pressure.
    """
    tag = f"[{label}] " if label else ""
    logger.info(f"{tag}Downloading {url[:80]}... → {local_path}")

    Path(local_path).parent.mkdir(parents=True, exist_ok=True)

    start = time.monotonic()
    with requests.get(url, stream=True, timeout=300) as resp:
        resp.raise_for_status()
        total = int(resp.headers.get("content-length", 0))
        downloaded = 0
        with open(local_path, "wb") as f:
            for chunk in resp.iter_content(chunk_size=8 * 1024 * 1024):
                if chunk:
                    f.write(chunk)
                    downloaded += len(chunk)

    elapsed = time.monotonic() - start
    size_mb = downloaded / (1024 * 1024)
    logger.info(f"{tag}Download complete: {size_mb:.1f} MB in {elapsed:.1f}s "
                f"(expected {total / (1024*1024):.1f} MB)")
    return local_path


def download_from_s3(s3_key: str, local_path: str, label: str = "") -> Optional[str]:
    """
    Download a file from S3 by key.
    Returns local_path on success, None if the object doesn't exist.
    Missing assets (e.g. intro/outro) are silently skipped.
    """
    tag = f"[{label}] " if label else ""
    Path(local_path).parent.mkdir(parents=True, exist_ok=True)

    try:
        client = _s3_client()
        logger.info(f"{tag}Downloading s3://{config.S3_BUCKET}/{s3_key} → {local_path}")
        client.download_file(config.S3_BUCKET, s3_key, local_path)
        size_mb = os.path.getsize(local_path) / (1024 * 1024)
        logger.info(f"{tag}S3 download complete: {size_mb:.1f} MB")
        return local_path
    except ClientError as e:
        code = e.response["Error"]["Code"]
        if code in ("404", "NoSuchKey"):
            logger.warning(f"{tag}S3 asset not found (skipping): {s3_key}")
            return None
        logger.error(f"{tag}S3 download failed for {s3_key}: {e}")
        raise
    except BotoCoreError as e:
        logger.error(f"{tag}S3 client error for {s3_key}: {e}")
        raise

# ─── Upload Helpers ───────────────────────────────────────────────────────────

def upload_to_s3(local_path: str, s3_key: str, content_type: str = "application/octet-stream") -> int:
    """
    Upload a local file to S3.
    Returns file size in bytes.
    """
    size_bytes = os.path.getsize(local_path)
    size_mb = size_bytes / (1024 * 1024)
    logger.info(f"Uploading {local_path} ({size_mb:.1f} MB) → s3://{config.S3_BUCKET}/{s3_key}")

    try:
        client = _s3_client()
        client.upload_file(
            local_path,
            config.S3_BUCKET,
            s3_key,
            ExtraArgs={
                "ContentType": content_type,
                "ServerSideEncryption": "AES256",
            },
        )
        logger.info(f"S3 upload complete: {s3_key}")
        return size_bytes
    except (ClientError, BotoCoreError) as e:
        logger.error(f"S3 upload failed for {s3_key}: {e}")
        raise

# ─── Callback ─────────────────────────────────────────────────────────────────

def send_callback(
    callback_url: str,
    job_id: str,
    final_video_s3_key: str,
    thumbnail_s3_key: str,
    duration_sec: float,
    file_size_bytes: int,
    processing_cost_usd: float = 0.0,
) -> None:
    """
    POST completion callback to the Firebase webhookCloudRun function.
    Retries up to 3 times on transient failures.
    """
    payload = {
        "jobId": job_id,
        "finalVideoS3Key": final_video_s3_key,
        "thumbnailS3Key": thumbnail_s3_key,
        "durationSec": round(duration_sec, 2),
        "fileSizeBytes": file_size_bytes,
        "processingCostUsd": round(processing_cost_usd, 6),
    }

    headers = {
        "Authorization": f"Bearer {config.CLOUD_RUN_API_KEY}",
        "Content-Type": "application/json",
    }

    logger.info(f"Sending callback to {callback_url} for job {job_id}")
    logger.debug(f"Callback payload: {json.dumps(payload)}")

    for attempt in range(1, 4):
        try:
            resp = requests.post(
                callback_url,
                json=payload,
                headers=headers,
                timeout=30,
            )
            resp.raise_for_status()
            logger.info(f"Callback sent successfully (HTTP {resp.status_code}) on attempt {attempt}")
            return
        except requests.RequestException as e:
            logger.warning(f"Callback attempt {attempt}/3 failed: {e}")
            if attempt < 3:
                time.sleep(5 * attempt)

    logger.error(f"All 3 callback attempts failed for job {job_id}")


def send_failure_callback(callback_url: str, job_id: str, error_message: str) -> None:
    """
    Notify Firebase that post-processing failed.
    Uses the same endpoint with a special error field so the job can be marked FAILED.
    """
    payload = {
        "jobId": job_id,
        "error": error_message,
        "status": "failed",
    }
    headers = {
        "Authorization": f"Bearer {config.CLOUD_RUN_API_KEY}",
        "Content-Type": "application/json",
    }
    try:
        requests.post(callback_url, json=payload, headers=headers, timeout=15)
        logger.info(f"Failure callback sent for job {job_id}")
    except requests.RequestException as e:
        logger.error(f"Could not send failure callback for job {job_id}: {e}")

# ─── FFprobe ──────────────────────────────────────────────────────────────────

def get_duration(video_path: str) -> float:
    """Return video duration in seconds using ffprobe."""
    result = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            video_path,
        ],
        capture_output=True,
        text=True,
        timeout=30,
    )
    if result.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {result.stderr.strip()}")
    return float(result.stdout.strip())


def get_video_resolution(video_path: str) -> tuple[int, int]:
    """Return (width, height) of a video file."""
    result = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=width,height",
            "-of", "csv=p=0",
            video_path,
        ],
        capture_output=True,
        text=True,
        timeout=30,
    )
    if result.returncode != 0:
        raise RuntimeError(f"ffprobe resolution check failed: {result.stderr.strip()}")
    parts = result.stdout.strip().split(",")
    return int(parts[0]), int(parts[1])


def measure_loudness(audio_path: str) -> dict:
    """
    Two-pass loudnorm: run ffmpeg loudnorm analysis to get measured values.
    Returns the JSON dict with measured_I, measured_TP, measured_LRA, measured_thresh, offset.
    """
    result = subprocess.run(
        [
            "ffmpeg", "-i", audio_path,
            "-af", f"loudnorm=I={config.AUDIO_LUFS}:TP={config.AUDIO_TP}:LRA={config.AUDIO_LRA}:print_format=json",
            "-f", "null", "/dev/null",
        ],
        capture_output=True,
        text=True,
        timeout=120,
    )
    # FFmpeg writes loudnorm JSON to stderr
    stderr = result.stderr
    try:
        start = stderr.rfind("{")
        end = stderr.rfind("}") + 1
        return json.loads(stderr[start:end])
    except (ValueError, json.JSONDecodeError):
        logger.warning("Could not parse loudnorm JSON, using single-pass normalization")
        return {}

# ─── FFmpeg Runner ────────────────────────────────────────────────────────────

def run_ffmpeg(args: list[str], label: str = "", timeout: int = 600) -> None:
    """
    Run an FFmpeg command, log progress, and raise on non-zero exit.
    All FFmpeg output is captured and logged at DEBUG level.
    """
    cmd = ["ffmpeg", "-y"] + args   # -y: overwrite outputs without asking
    logger.info(f"[FFmpeg:{label}] Running: {' '.join(cmd[:8])} ...")

    start = time.monotonic()
    result = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    elapsed = time.monotonic() - start

    if result.returncode != 0:
        logger.error(f"[FFmpeg:{label}] FAILED in {elapsed:.1f}s")
        logger.error(f"[FFmpeg:{label}] stderr:\n{result.stderr[-3000:]}")
        raise RuntimeError(
            f"FFmpeg step '{label}' failed (exit {result.returncode}): "
            f"{result.stderr[-500:]}"
        )

    logger.info(f"[FFmpeg:{label}] Done in {elapsed:.1f}s")
    if result.stderr:
        logger.debug(f"[FFmpeg:{label}] stderr:\n{result.stderr[-1000:]}")

# ─── Temp Directory ───────────────────────────────────────────────────────────

def make_job_dir(job_id: str) -> str:
    """Create and return a temp directory for a job's working files."""
    job_dir = os.path.join(config.TEMP_BASE_DIR, f"growuni_{job_id}")
    os.makedirs(job_dir, exist_ok=True)
    logger.info(f"Job temp dir: {job_dir}")
    return job_dir


def cleanup_job_dir(job_dir: str) -> None:
    """Remove the job's temp directory and all files inside it."""
    try:
        shutil.rmtree(job_dir, ignore_errors=True)
        logger.info(f"Cleaned up temp dir: {job_dir}")
    except Exception as e:
        logger.warning(f"Temp cleanup failed (non-fatal): {e}")

# ─── Cost Estimator ───────────────────────────────────────────────────────────

def estimate_cloud_run_cost(processing_time_sec: float, cpu: int = 2, memory_gb: float = 4.0) -> float:
    """
    Estimate Cloud Run cost for this job.
    Cloud Run pricing (as of 2024):
      CPU: $0.00002400 per vCPU-second
      Memory: $0.00000250 per GB-second
    """
    cpu_cost = processing_time_sec * cpu * 0.00002400
    mem_cost = processing_time_sec * memory_gb * 0.00000250
    return round(cpu_cost + mem_cost, 6)
