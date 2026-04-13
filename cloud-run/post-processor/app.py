"""
GrowUni Video Studio — Post-Processor Flask App

Endpoints:
  POST /process   Validates payload, starts background thread, returns 202
  GET  /health    Returns 200 + uptime for Cloud Run health checks

The /process handler returns immediately so Cloud Run does not time out on
long FFmpeg jobs. The Firebase webhook (webhookCloudRun) receives the result
via callback once processing completes.
"""

import logging
import os
import threading
import time
from typing import Any

from flask import Flask, jsonify, request, Response

import config
import processor

# ─── Logging Setup ────────────────────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s  %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger(__name__)

# ─── App ──────────────────────────────────────────────────────────────────────

app = Flask(__name__)
_start_time = time.monotonic()

# ─── Required Payload Fields ──────────────────────────────────────────────────

REQUIRED_FIELDS = [
    "jobId",
    "enhancedVideoUrl",
    "audioUrl",
    "callbackUrl",
]

# ─── Routes ───────────────────────────────────────────────────────────────────

@app.post("/process")
def handle_process() -> tuple[Response, int]:
    """
    Accept a post-processing job.

    Authorization: Bearer <CLOUD_RUN_API_KEY>

    Body (JSON):
      jobId             str   GrowUni job ID
      enhancedVideoUrl  str   Presigned URL for Sync Labs output
      audioUrl          str   Presigned URL for ElevenLabs MP3
      colorGrade        str   "broadcast" | "cinematic" | "neutral"
      language          str   "en" | "hi" | ...
      title             str   Video title for thumbnail overlay
      avatarName        str   Avatar display name (metadata only)
      type              str   "news" | "exam"
      callbackUrl       str   Firebase webhookCloudRun URL to POST result to

    Returns: 202 Accepted immediately; result POSTed to callbackUrl.
    """
    # ── Auth ──────────────────────────────────────────────────────────────────
    auth_header = request.headers.get("Authorization", "")
    if not _check_auth(auth_header):
        logger.warning("Rejected unauthorized /process request")
        return jsonify({"error": "Unauthorized"}), 401

    # ── Config check ──────────────────────────────────────────────────────────
    missing_config = config.validate()
    if missing_config:
        logger.error(f"Missing config: {missing_config}")
        return jsonify({"error": f"Server misconfigured: missing {missing_config}"}), 500

    # ── Parse body ────────────────────────────────────────────────────────────
    payload: dict[str, Any] = request.get_json(silent=True) or {}

    missing = [f for f in REQUIRED_FIELDS if not payload.get(f)]
    if missing:
        return jsonify({"error": f"Missing required fields: {missing}"}), 400

    job_id = payload["jobId"]
    logger.info(f"Accepted job {job_id} — starting background processing")

    # ── Fire and forget ───────────────────────────────────────────────────────
    thread = threading.Thread(
        target=processor.process_job,
        args=(payload,),
        daemon=True,
        name=f"job-{job_id}",
    )
    thread.start()

    return jsonify({"status": "accepted", "jobId": job_id}), 202


@app.get("/health")
def handle_health() -> tuple[Response, int]:
    """
    Health check endpoint.
    Returns 200 when the service is ready to accept jobs.
    """
    missing_config = config.validate()
    if missing_config:
        return jsonify({
            "status": "unhealthy",
            "reason": f"missing config: {missing_config}",
        }), 500

    uptime_sec = round(time.monotonic() - _start_time, 1)

    return jsonify({
        "status": "healthy",
        "uptime_sec": uptime_sec,
        "version": "1.0.0",
    }), 200


# ─── Auth Helper ──────────────────────────────────────────────────────────────

def _check_auth(authorization_header: str) -> bool:
    """Validate Bearer token against CLOUD_RUN_API_KEY."""
    if not config.CLOUD_RUN_API_KEY:
        return False
    expected = f"Bearer {config.CLOUD_RUN_API_KEY}"
    # Constant-time comparison to avoid timing attacks
    import hmac
    return hmac.compare_digest(authorization_header, expected)


# ─── Entrypoint ───────────────────────────────────────────────────────────────

if __name__ == "__main__":
    port = config.PORT
    logger.info(f"Starting GrowUni post-processor on port {port}")
    app.run(host="0.0.0.0", port=port, debug=False)
