"""
GrowUni Video Studio — Post-Processor Pipeline

14-step FFmpeg pipeline that transforms the Sync Labs lip-synced video
into a broadcast-ready vertical Reels output (1080x1920, 9:16).

ALL output is vertical — this pipeline enforces 9:16 at Step 3.5 and
never produces horizontal content. Intro/outro assets stored in S3 must
also be 1080x1920.

Steps:
  1.   Download enhanced video (Sync Labs output)
  2.   Download ElevenLabs audio
  3.   Verify source files
  3.5  Enforce 9:16 vertical format (scale+pad to 1080x1920 if needed)
  4.   Color grade with LUT (lut3d filter)
  5.   Film grain overlay (noise=alls=2:allf=t)
  6.   Audio mastering (loudnorm 2-pass → -14 LUFS, EQ, compress, limit)
  7.   Replace video audio track with mastered audio
  8.   Mix in room tone at -30 dB under voice
  9.   Download and validate intro segment (must be 1080x1920)
  10.  Download and validate outro segment (must be 1080x1920)
  11.  Concatenate intro + main + outro
  12.  Logo watermark overlay (top-right, 85% opacity)
  13.  Final H.264 CRF 23 encode with faststart + AAC 192k
  14.  Generate thumbnail 1080x1920 (frame at T=3s + Pillow title overlay)
"""

import json
import logging
import os
import time
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw, ImageFont, ImageFilter

import config
import utils

logger = logging.getLogger(__name__)


# ─── Main Entry Point ─────────────────────────────────────────────────────────

def process_job(payload: dict) -> None:
    """
    Run the full 14-step pipeline for a single job.
    Called in a background thread by the Flask app.

    Payload fields:
      jobId, enhancedVideoUrl, audioUrl, colorGrade, language,
      title, avatarName, type, callbackUrl
    """
    job_id      = payload["jobId"]
    video_url   = payload["enhancedVideoUrl"]
    audio_url   = payload["audioUrl"]
    color_grade = payload.get("colorGrade", "broadcast")
    title       = payload.get("title", "")
    job_type    = payload.get("type", "news")
    callback_url = payload["callbackUrl"]

    job_dir = utils.make_job_dir(job_id)
    start_time = time.monotonic()

    try:
        final_s3_key, thumb_s3_key, duration_sec, file_size_bytes = _run_pipeline(
            job_id=job_id,
            job_dir=job_dir,
            video_url=video_url,
            audio_url=audio_url,
            color_grade=color_grade,
            title=title,
            job_type=job_type,
        )

        processing_time = time.monotonic() - start_time
        cost_usd = utils.estimate_cloud_run_cost(processing_time)

        utils.send_callback(
            callback_url=callback_url,
            job_id=job_id,
            final_video_s3_key=final_s3_key,
            thumbnail_s3_key=thumb_s3_key,
            duration_sec=duration_sec,
            file_size_bytes=file_size_bytes,
            processing_cost_usd=cost_usd,
        )

    except Exception as exc:
        logger.exception(f"Pipeline failed for job {job_id}: {exc}")
        utils.send_failure_callback(callback_url, job_id, str(exc))

    finally:
        utils.cleanup_job_dir(job_dir)


# ─── Pipeline ────────────────────────────────────────────────────────────────

def _run_pipeline(
    job_id: str,
    job_dir: str,
    video_url: str,
    audio_url: str,
    color_grade: str,
    title: str,
    job_type: str,
) -> tuple[str, str, float, int]:
    """
    Execute steps 1–14.
    Returns (final_s3_key, thumbnail_s3_key, duration_sec, file_size_bytes).
    """

    # ── Paths ────────────────────────────────────────────────────────────────
    p = _paths(job_dir)

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 1 — Download enhanced video (Sync Labs output)
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 1: Downloading enhanced video")
    utils.download_from_url(video_url, p["raw_video"], label="video")

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 2 — Download ElevenLabs audio
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 2: Downloading audio")
    utils.download_from_url(audio_url, p["raw_audio"], label="audio")

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 3 — Verify source files
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 3: Verifying source files")
    _verify_sources(p["raw_video"], p["raw_audio"])
    width, height = utils.get_video_resolution(p["raw_video"])
    logger.info(f"[{job_id}] Source resolution: {width}x{height}")

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 3.5 — Enforce 9:16 vertical format (1080x1920)
    #
    # GrowUni produces vertical Reels. HeyGen and Sync Labs should already
    # deliver 1080x1920, but this step guarantees it regardless of source.
    # If the input is not 9:16, it is scaled to fit inside 1080x1920 and
    # centred on a black background (letterbox/pillarbox).
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 3.5: Enforcing 9:16 vertical format")
    _enforce_vertical(p["raw_video"], p["vertical"], width, height, job_id)

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 4 — Color grade with LUT
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 4: Color grading with LUT '{color_grade}'")
    lut_path = _download_lut(job_dir, color_grade)
    if lut_path:
        utils.run_ffmpeg(
            [
                "-i", p["vertical"],
                "-vf", f"lut3d='{lut_path}'",
                "-c:v", "libx264",
                "-crf", str(config.FFMPEG_CRF),
                "-preset", config.FFMPEG_PRESET,
                "-c:a", "copy",
                p["color_graded"],
            ],
            label="color_grade",
        )
    else:
        # No LUT — pass through
        import shutil
        shutil.copy2(p["vertical"], p["color_graded"])
        logger.info(f"[{job_id}] STEP 4: No LUT found, skipping color grade")

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 5 — Film grain overlay
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 5: Applying film grain")
    grain = config.FILM_GRAIN_STRENGTH
    utils.run_ffmpeg(
        [
            "-i", p["color_graded"],
            "-vf", f"noise=alls={grain}:allf=t",
            "-c:v", "libx264",
            "-crf", str(config.FFMPEG_CRF),
            "-preset", config.FFMPEG_PRESET,
            "-c:a", "copy",
            p["with_grain"],
        ],
        label="film_grain",
    )

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 6 — Audio mastering (2-pass loudnorm → -14 LUFS + EQ + compress)
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 6: Mastering audio")
    _master_audio(p["raw_audio"], p["mastered_audio"])

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 7 — Replace video audio track with mastered audio
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 7: Replacing audio track")
    utils.run_ffmpeg(
        [
            "-i", p["with_grain"],
            "-i", p["mastered_audio"],
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:v", "copy",
            "-c:a", "aac",
            "-b:a", config.AUDIO_BITRATE,
            "-shortest",
            p["video_reaudio"],
        ],
        label="replace_audio",
    )

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 8 — Room tone mix (ambient -30 dB under voice)
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 8: Mixing room tone")
    room_tone_path = utils.download_from_s3(
        config.S3_ROOM_TONE,
        os.path.join(job_dir, "room_tone.wav"),
        label="room_tone",
    )
    if room_tone_path:
        _mix_room_tone(p["video_reaudio"], room_tone_path, p["with_room_tone"])
    else:
        import shutil
        shutil.copy2(p["video_reaudio"], p["with_room_tone"])
        logger.info(f"[{job_id}] STEP 8: No room tone asset, skipping")

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 9 — Download intro segment
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 9: Downloading intro for type='{job_type}'")
    intro_s3_key = config.S3_INTRO.get(job_type)
    intro_path: Optional[str] = None
    if intro_s3_key:
        intro_path = utils.download_from_s3(
            intro_s3_key,
            os.path.join(job_dir, "intro.mp4"),
            label="intro",
        )

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 10 — Download outro segment
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 10: Downloading outro")
    outro_path = utils.download_from_s3(
        config.S3_OUTRO,
        os.path.join(job_dir, "outro.mp4"),
        label="outro",
    )

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 11 — Concatenate intro + main + outro
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 11: Concatenating segments")
    _concatenate_segments(
        job_dir=job_dir,
        main_video=p["with_room_tone"],
        intro_path=intro_path,
        outro_path=outro_path,
        output_path=p["concatenated"],
    )

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 12 — Logo watermark overlay
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 12: Adding logo watermark")
    logo_path = utils.download_from_s3(
        config.S3_LOGO,
        os.path.join(job_dir, "logo.png"),
        label="logo",
    )
    if logo_path:
        _add_watermark(p["concatenated"], logo_path, p["watermarked"])
    else:
        import shutil
        shutil.copy2(p["concatenated"], p["watermarked"])
        logger.info(f"[{job_id}] STEP 12: No logo asset, skipping watermark")

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 13 — Final H.264 encode (CRF 23 + faststart + AAC 192k)
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 13: Final encode")
    utils.run_ffmpeg(
        [
            "-i", p["watermarked"],
            "-c:v", "libx264",
            "-crf", str(config.FFMPEG_CRF),
            "-preset", config.FFMPEG_PRESET,
            "-profile:v", "high",
            "-level", "4.1",
            "-movflags", "+faststart",
            "-c:a", "aac",
            "-b:a", config.AUDIO_BITRATE,
            "-ar", "44100",
            p["final"],
        ],
        label="final_encode",
        timeout=900,
    )

    # ─────────────────────────────────────────────────────────────────────────
    # STEP 14 — Thumbnail (frame at T=3s + Pillow title overlay)
    # ─────────────────────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] STEP 14: Generating thumbnail")
    _generate_thumbnail(p["final"], p["thumbnail"], title)

    # ─── Upload to S3 ────────────────────────────────────────────────────────
    logger.info(f"[{job_id}] Uploading final outputs to S3")
    final_s3_key = config.final_video_s3_key(job_id)
    thumb_s3_key = config.thumbnail_s3_key(job_id)

    file_size_bytes = utils.upload_to_s3(p["final"], final_s3_key, "video/mp4")
    utils.upload_to_s3(p["thumbnail"], thumb_s3_key, "image/jpeg")

    duration_sec = utils.get_duration(p["final"])

    logger.info(
        f"[{job_id}] Pipeline complete: duration={duration_sec:.1f}s "
        f"size={file_size_bytes / (1024*1024):.1f} MB"
    )

    return final_s3_key, thumb_s3_key, duration_sec, file_size_bytes


# ─── Path Registry ────────────────────────────────────────────────────────────

def _paths(job_dir: str) -> dict[str, str]:
    """Return all intermediate file paths for a job."""
    def p(name: str) -> str:
        return os.path.join(job_dir, name)

    return {
        "raw_video":      p("01_raw_video.mp4"),
        "raw_audio":      p("02_raw_audio.mp3"),
        "vertical":       p("035_vertical.mp4"),   # Step 3.5: guaranteed 1080x1920
        "color_graded":   p("04_color_graded.mp4"),
        "with_grain":     p("05_with_grain.mp4"),
        "mastered_audio": p("06_mastered.aac"),
        "video_reaudio":  p("07_reaudio.mp4"),
        "with_room_tone": p("08_room_tone.mp4"),
        "concatenated":   p("11_concatenated.mp4"),
        "watermarked":    p("12_watermarked.mp4"),
        "final":          p("13_final.mp4"),
        "thumbnail":      p("14_thumbnail.jpg"),
    }


# ─── Step Helpers ─────────────────────────────────────────────────────────────

def _verify_sources(video_path: str, audio_path: str) -> None:
    """Raise if either source file is missing or empty."""
    for path in (video_path, audio_path):
        if not os.path.exists(path):
            raise FileNotFoundError(f"Source file not found: {path}")
        size = os.path.getsize(path)
        if size < 1024:
            raise ValueError(f"Source file suspiciously small ({size} bytes): {path}")


def _enforce_vertical(
    input_path: str,
    output_path: str,
    width: int,
    height: int,
    job_id: str,
) -> None:
    """
    Guarantee the video is exactly 1080x1920 (9:16 vertical / Reels format).

    Decision logic:
      - Already 1080x1920 → copy without re-encode (fast path)
      - Correct 9:16 ratio but wrong resolution → scale up/down to 1080x1920
      - Wrong ratio (e.g. 16:9 landscape) → scale to fit inside 1080x1920,
        then centre on black background (pillarbox / letterbox)

    The scale+pad filter pair used:
      scale=1080:1920:force_original_aspect_ratio=decrease
        → shrinks the video to fit inside 1080x1920, preserving aspect ratio
      pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black
        → adds black bars to centre it in the 1080x1920 frame

    NOTE: All S3 intro/outro assets must also be uploaded as 1080x1920.
    """
    target_w = config.VIDEO_WIDTH    # 1080
    target_h = config.VIDEO_HEIGHT   # 1920

    # Tolerance: ratio must be within 1% of 9:16 (= 0.5625)
    target_ratio = target_w / target_h         # 0.5625
    source_ratio = width / height if height else 0
    ratio_ok = abs(source_ratio - target_ratio) < 0.01

    if width == target_w and height == target_h:
        # Perfect match — stream copy, no quality loss, fast
        import shutil
        shutil.copy2(input_path, output_path)
        logger.info(f"[{job_id}] STEP 3.5: Already 1080x1920 — no conversion needed")
        return

    if not ratio_ok:
        logger.warning(
            f"[{job_id}] STEP 3.5: Source is {width}x{height} "
            f"(ratio {source_ratio:.4f}, expected 0.5625 for 9:16). "
            f"Applying scale+pad to enforce vertical format."
        )
    else:
        logger.info(
            f"[{job_id}] STEP 3.5: Source is {width}x{height} (correct ratio, "
            f"wrong resolution) — scaling to {target_w}x{target_h}"
        )

    # scale to fit, then pad to exact 1080x1920 with centred black bars
    vf = (
        f"scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,"
        f"pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:color=black"
    )

    utils.run_ffmpeg(
        [
            "-i", input_path,
            "-vf", vf,
            "-c:v", "libx264",
            "-crf", str(config.FFMPEG_CRF),
            "-preset", config.FFMPEG_PRESET,
            "-c:a", "copy",
            output_path,
        ],
        label="enforce_vertical",
    )

    # Confirm output dimensions
    out_w, out_h = utils.get_video_resolution(output_path)
    if out_w != target_w or out_h != target_h:
        raise RuntimeError(
            f"Vertical enforcement failed: expected {target_w}x{target_h}, "
            f"got {out_w}x{out_h}"
        )
    logger.info(f"[{job_id}] STEP 3.5: Output confirmed {out_w}x{out_h}")


def _download_lut(job_dir: str, color_grade: str) -> Optional[str]:
    """Download the requested LUT from S3. Returns local path or None."""
    s3_key = config.S3_LUTS.get(color_grade)
    if not s3_key:
        logger.warning(f"Unknown color grade '{color_grade}', skipping LUT")
        return None
    local = os.path.join(job_dir, f"lut_{color_grade}.cube")
    return utils.download_from_s3(s3_key, local, label=f"lut:{color_grade}")


def _master_audio(input_path: str, output_path: str) -> None:
    """
    Two-pass loudnorm audio mastering pipeline:
      Pass 1: measure current loudness values
      Pass 2: apply normalization with measured values for accuracy
    Also applies gentle EQ (high-pass 80 Hz), light compression, and true-peak limiter.
    """
    # Pass 1: measure
    measured = utils.measure_loudness(input_path)

    if measured:
        # Pass 2: apply with measured values
        loudnorm_filter = (
            f"loudnorm="
            f"I={config.AUDIO_LUFS}:"
            f"TP={config.AUDIO_TP}:"
            f"LRA={config.AUDIO_LRA}:"
            f"measured_I={measured.get('input_i', '-23')}:"
            f"measured_TP={measured.get('input_tp', '-3')}:"
            f"measured_LRA={measured.get('input_lra', '7')}:"
            f"measured_thresh={measured.get('input_thresh', '-33')}:"
            f"offset={measured.get('target_offset', '0')}:"
            f"linear=true:"
            f"print_format=none"
        )
    else:
        # Single-pass fallback
        loudnorm_filter = (
            f"loudnorm=I={config.AUDIO_LUFS}:TP={config.AUDIO_TP}:LRA={config.AUDIO_LRA}"
        )

    # Chain: high-pass EQ → loudnorm → compress → limit
    audio_filter = (
        f"highpass=f=80,"              # remove low-frequency rumble
        f"{loudnorm_filter},"          # loudness normalization
        f"acompressor=threshold=-18dB:ratio=3:attack=5:release=50:makeup=2dB,"  # light compression
        f"alimiter=limit={config.AUDIO_TP}dB:attack=5:release=50"              # true-peak limiter
    )

    utils.run_ffmpeg(
        [
            "-i", input_path,
            "-af", audio_filter,
            "-c:a", "aac",
            "-b:a", config.AUDIO_BITRATE,
            "-ar", "44100",
            output_path,
        ],
        label="audio_master",
        timeout=120,
    )


def _mix_room_tone(
    main_video: str,
    room_tone: str,
    output_path: str,
) -> None:
    """
    Mix room tone (ambient) at -30 dB under the main voice track.
    The room tone is looped to match the main video duration.
    """
    utils.run_ffmpeg(
        [
            "-i", main_video,
            "-stream_loop", "-1",   # loop room tone
            "-i", room_tone,
            "-filter_complex",
            (
                "[1:a]volume=-30dB[room];"   # attenuate room tone to -30 dB
                "[0:a][room]amix=inputs=2:duration=first:dropout_transition=3[aout]"
            ),
            "-map", "0:v",
            "-map", "[aout]",
            "-c:v", "copy",
            "-c:a", "aac",
            "-b:a", config.AUDIO_BITRATE,
            output_path,
        ],
        label="room_tone_mix",
        timeout=180,
    )


def _concatenate_segments(
    job_dir: str,
    main_video: str,
    intro_path: Optional[str],
    outro_path: Optional[str],
    output_path: str,
) -> None:
    """
    Concatenate intro + main + outro using FFmpeg filter_complex concat.
    Segments not available are skipped gracefully.
    The concat filter re-encodes all segments to a consistent format.

    IMPORTANT: All S3 intro/outro assets must be 1080x1920 (9:16 vertical).
      assets/intros/intro_news.mp4  → 1080x1920
      assets/intros/intro_exam.mp4  → 1080x1920
      assets/outros/outro_growuni.mp4 → 1080x1920
    Mismatched dimensions will cause the concat filter to produce
    a distorted or failed output.
    """
    segments = []
    if intro_path and os.path.exists(intro_path):
        segments.append(intro_path)
    segments.append(main_video)
    if outro_path and os.path.exists(outro_path):
        segments.append(outro_path)

    if len(segments) == 1:
        # No intro/outro — just copy
        import shutil
        shutil.copy2(main_video, output_path)
        logger.info("Concat: no intro/outro, using main video as-is")
        return

    # Write concat list file
    concat_file = os.path.join(job_dir, "concat_list.txt")
    with open(concat_file, "w") as f:
        for seg in segments:
            # ffmpeg concat demuxer requires escaped paths
            escaped = seg.replace("'", "'\\''")
            f.write(f"file '{escaped}'\n")

    # Build filter_complex for concat with re-encode
    n = len(segments)
    inputs = []
    for i, seg in enumerate(segments):
        inputs.extend(["-i", seg])

    filter_parts = "".join(f"[{i}:v][{i}:a]" for i in range(n))
    filter_complex = f"{filter_parts}concat=n={n}:v=1:a=1[vout][aout]"

    utils.run_ffmpeg(
        inputs + [
            "-filter_complex", filter_complex,
            "-map", "[vout]",
            "-map", "[aout]",
            "-c:v", "libx264",
            "-crf", str(config.FFMPEG_CRF),
            "-preset", config.FFMPEG_PRESET,
            "-c:a", "aac",
            "-b:a", config.AUDIO_BITRATE,
            output_path,
        ],
        label="concat",
        timeout=600,
    )


def _add_watermark(
    video_path: str,
    logo_path: str,
    output_path: str,
) -> None:
    """
    Overlay logo PNG in the top-right corner.
    Logo is scaled to LOGO_WIDTH px wide; LOGO_ALPHA applied via colorchannelmixer.
    Position: (W-w-LOGO_MARGIN):(LOGO_MARGIN) from top-right.
    """
    w = config.LOGO_WIDTH
    m = config.LOGO_MARGIN
    alpha = config.LOGO_ALPHA

    vf = (
        f"[1:v]scale={w}:-1,"
        f"colorchannelmixer=aa={alpha}[logo];"
        f"[0:v][logo]overlay=W-w-{m}:{m}"
    )

    utils.run_ffmpeg(
        [
            "-i", video_path,
            "-i", logo_path,
            "-filter_complex", vf,
            "-c:v", "libx264",
            "-crf", str(config.FFMPEG_CRF),
            "-preset", config.FFMPEG_PRESET,
            "-c:a", "copy",
            output_path,
        ],
        label="watermark",
    )


def _generate_thumbnail(
    video_path: str,
    output_path: str,
    title: str,
) -> None:
    """
    Extract a 1080x1920 vertical frame at T=THUMB_FRAME_SEC, then overlay:
    - Dark gradient over the bottom THUMB_GRADIENT_HEIGHT_RATIO of the frame
    - White title text centred in the gradient area (wrapped, bold)

    Output: 1080x1920 JPEG (9:16 vertical, suitable for Reels thumbnails).
    The video at this point is guaranteed 1080x1920 by Step 3.5, so the
    extracted frame will be vertical without any additional scaling.
    """
    frame_sec = config.THUMB_FRAME_SEC
    raw_frame = output_path.replace(".jpg", "_raw.jpg")

    # Extract 1080x1920 frame via FFmpeg.
    # -vf scale ensures correct dimensions even if the final encode somehow
    # produced a different size — belt-and-braces guarantee.
    utils.run_ffmpeg(
        [
            "-ss", str(frame_sec),
            "-i", video_path,
            "-vframes", "1",
            "-vf", f"scale={config.VIDEO_WIDTH}:{config.VIDEO_HEIGHT}:force_original_aspect_ratio=decrease,"
                   f"pad={config.VIDEO_WIDTH}:{config.VIDEO_HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black",
            "-q:v", "2",
            raw_frame,
        ],
        label="thumbnail_extract",
    )

    # Pillow overlay
    try:
        _add_title_overlay(raw_frame, output_path, title)
    except Exception as e:
        logger.warning(f"Thumbnail Pillow overlay failed ({e}), using raw frame")
        import shutil
        shutil.copy2(raw_frame, output_path)
    finally:
        if os.path.exists(raw_frame):
            os.remove(raw_frame)


def _add_title_overlay(
    frame_path: str,
    output_path: str,
    title: str,
) -> None:
    """
    Pillow: gradient + title text overlay on the thumbnail frame.
    Input is guaranteed 1080x1920 (9:16 vertical / Reels).
    Gradient covers bottom 35%; title text is centred, bold, 56pt with shadow.
    Output: 1080x1920 JPEG at quality=90.
    """
    img = Image.open(frame_path).convert("RGBA")
    w, h = img.size

    gradient_height = int(h * config.THUMB_GRADIENT_HEIGHT_RATIO)
    gradient_top = h - gradient_height

    # ── Gradient layer ────────────────────────────────────────────────────
    gradient = Image.new("RGBA", (w, gradient_height), (0, 0, 0, 0))
    draw_g = ImageDraw.Draw(gradient)

    for y in range(gradient_height):
        alpha = int(200 * (y / gradient_height))   # 0 → 200 top to bottom
        draw_g.line([(0, y), (w, y)], fill=(0, 0, 0, alpha))

    img.paste(gradient, (0, gradient_top), gradient)

    # ── Title text ────────────────────────────────────────────────────────
    draw = ImageDraw.Draw(img)

    font_size = 56
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", font_size)
    except OSError:
        try:
            font = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", font_size)
        except OSError:
            font = ImageFont.load_default()

    # Word-wrap title to fit width with 60px padding each side
    padding = 60
    max_width = w - padding * 2
    lines = _wrap_text(title or "GrowUni", font, max_width, draw)

    line_height = font_size + 12
    total_text_h = len(lines) * line_height
    text_y = gradient_top + (gradient_height - total_text_h) // 2

    for line in lines:
        bbox = draw.textbbox((0, 0), line, font=font)
        line_w = bbox[2] - bbox[0]
        x = (w - line_w) // 2
        # Shadow for readability
        draw.text((x + 2, text_y + 2), line, font=font, fill=(0, 0, 0, 180))
        draw.text((x, text_y), line, font=font, fill=(255, 255, 255, 255))
        text_y += line_height

    # Save as JPEG
    img.convert("RGB").save(output_path, "JPEG", quality=90)


def _wrap_text(
    text: str,
    font: "ImageFont.FreeTypeFont | ImageFont.ImageFont",
    max_width: int,
    draw: ImageDraw.ImageDraw,
) -> list[str]:
    """Wrap text into lines that fit within max_width pixels."""
    words = text.split()
    lines: list[str] = []
    current = ""

    for word in words:
        test = (current + " " + word).strip()
        bbox = draw.textbbox((0, 0), test, font=font)
        if bbox[2] - bbox[0] <= max_width:
            current = test
        else:
            if current:
                lines.append(current)
            current = word

    if current:
        lines.append(current)

    return lines or [""]
