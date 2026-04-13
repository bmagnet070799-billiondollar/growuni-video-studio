/**
 * GrowUni Video Studio — ElevenLabs TTS Service
 *
 * Converts Claude-generated scripts to broadcast-quality voice audio
 * using ElevenLabs eleven_multilingual_v2.
 *
 * The script_tagged version (with [emotion] and [pause:Xs] markers) is
 * pre-processed into ElevenLabs-compatible SSML-like breaks before sending.
 *
 * API key is read from Firestore settings/studio.apiKeys.elevenlabs.
 * Audio is uploaded to S3 and the S3 key is returned.
 */

import axios from "axios";
import * as logger from "firebase-functions/logger";
import { getSettings, appendJobCost } from "./firestore";
import { uploadFile, audioKey } from "./s3";
import {
  ENDPOINTS,
  ELEVENLABS_MODEL,
  DEFAULT_VOICE_SETTINGS,
  COST_RATES,
  TIMEOUTS,
} from "../config/constants";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface VoiceSettings {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
}

export interface VoiceInfo {
  voice_id: string;
  name: string;
  category: string;
  labels: Record<string, string>;
  preview_url: string;
}

export interface GenerateVoiceResult {
  s3Key: string;
  durationEstimateSec: number;
  characterCount: number;
  cost_usd: number;
}

// ─── Client Factory ───────────────────────────────────────────────────────────

async function getApiKey(): Promise<string> {
  const settings = await getSettings();
  return settings.apiKeys.elevenlabs;
}

function elevenLabsHeaders(apiKey: string): Record<string, string> {
  return {
    "xi-api-key": apiKey,
    "Content-Type": "application/json",
    Accept: "audio/mpeg",
  };
}

// ─── Tag Pre-processor ────────────────────────────────────────────────────────

/**
 * Convert GrowUni emotion/pause tags into ElevenLabs-compatible SSML breaks.
 *
 * ElevenLabs does not support arbitrary SSML, but it respects:
 *   - <break time="Xs" /> for pauses
 *   - Comma/ellipsis for natural pacing
 *
 * Emotion tags are stripped (voice character is set via voice settings and
 * voice clone training, not inline SSML).
 */
function preprocessScript(scriptTagged: string): string {
  return scriptTagged
    // Emotion tags → stripped (voice style set at clone level)
    .replace(/\[(serious|excited|concerned|casual|urgent|educational)\]/g, "")
    // Pause tags → SSML break
    .replace(/\[pause:(\d+(?:\.\d+)?)s\]/g, '<break time="$1s" />')
    // Collapse extra whitespace
    .replace(/  +/g, " ")
    .trim();
}

// ─── Duration Estimator ───────────────────────────────────────────────────────

/**
 * Estimate audio duration from word count.
 * Average anchor speaking rate: ~150 words/minute.
 */
function estimateDurationSec(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.ceil((words / 150) * 60);
}

// ─── Generate Voice ───────────────────────────────────────────────────────────

/**
 * Convert a tagged script to MP3 audio via ElevenLabs TTS.
 * Uploads the resulting audio to S3 and returns the S3 key.
 *
 * @param scriptTagged  Script with GrowUni emotion/pause tags
 * @param voiceId       ElevenLabs voice ID from the avatar config
 * @param voiceSettings Voice clone settings (stability, similarity, style)
 * @param jobId         Job ID for S3 path and cost tracking
 */
export async function generateVoice(
  scriptTagged: string,
  voiceId: string,
  voiceSettings: VoiceSettings = DEFAULT_VOICE_SETTINGS,
  jobId: string
): Promise<GenerateVoiceResult> {
  const apiKey = await getApiKey();
  const processedScript = preprocessScript(scriptTagged);
  const characterCount = processedScript.length;

  logger.info("Generating voice audio", {
    jobId,
    voiceId,
    characterCount,
    model: ELEVENLABS_MODEL,
  });

  const requestBody = {
    text: processedScript,
    model_id: ELEVENLABS_MODEL,
    voice_settings: {
      stability: voiceSettings.stability,
      similarity_boost: voiceSettings.similarity_boost,
      style: voiceSettings.style,
      use_speaker_boost: voiceSettings.use_speaker_boost,
    },
  };

  const response = await axios.post<ArrayBuffer>(
    ENDPOINTS.ELEVENLABS.TTS(voiceId),
    requestBody,
    {
      headers: elevenLabsHeaders(apiKey),
      responseType: "arraybuffer",
      timeout: TIMEOUTS.ELEVENLABS,
    }
  );

  if (response.status !== 200) {
    throw new Error(
      `ElevenLabs TTS failed: HTTP ${response.status}`
    );
  }

  const audioBuffer = Buffer.from(response.data);
  const s3Key = audioKey(jobId);

  await uploadFile(audioBuffer, s3Key, "audio/mpeg", {
    jobId,
    voiceId,
    characterCount: String(characterCount),
  });

  const costUsd = calculateCost(characterCount);
  const durationEstimateSec = estimateDurationSec(processedScript);

  await appendJobCost(jobId, {
    service: "elevenlabs",
    amount: costUsd,
    units: `${characterCount} characters`,
  });

  logger.info("Voice audio generated and uploaded", {
    jobId,
    s3Key,
    sizeBytes: audioBuffer.length,
    durationEstimateSec,
    costUsd,
  });

  return {
    s3Key,
    durationEstimateSec,
    characterCount,
    cost_usd: costUsd,
  };
}

// ─── List Voices ──────────────────────────────────────────────────────────────

/**
 * Fetch all voices from ElevenLabs (includes cloned voices on the account).
 * Used by the Avatars page to let admins browse and select voice IDs.
 */
export async function getVoices(): Promise<VoiceInfo[]> {
  const apiKey = await getApiKey();

  const response = await axios.get<{ voices: VoiceInfo[] }>(
    ENDPOINTS.ELEVENLABS.VOICES,
    {
      headers: {
        "xi-api-key": apiKey,
        Accept: "application/json",
      },
      timeout: 15_000,
    }
  );

  logger.info("ElevenLabs voices fetched", { count: response.data.voices.length });
  return response.data.voices;
}

// ─── Cost Calculator ──────────────────────────────────────────────────────────

/**
 * Calculate cost for a given character count.
 * ElevenLabs Scale plan: ~$0.000165 per character.
 */
export function calculateCost(characterCount: number): number {
  return Number((characterCount * COST_RATES.ELEVENLABS_PER_CHAR).toFixed(6));
}
