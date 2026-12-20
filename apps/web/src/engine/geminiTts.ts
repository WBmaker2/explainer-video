import { GoogleGenAI } from "@google/genai";
import type { ExplainerStoryboard } from "./sceneSchema";

export type TtsProvider = "gemini" | "browser" | "none";

export interface BeatAudioClip {
  beatId: string;
  blobUrl: string;
  arrayBuffer: ArrayBuffer;
  durationSec: number;
  mimeType: string;
  provider: "gemini";
}

export const GEMINI_TTS_VOICES = [
  { id: "Kore", label: "Kore · 또렷한 여성 (한국어 추천)", lang: "ko" },
  { id: "Aoede", label: "Aoede · 부드러운 여성 (교육·다큐)", lang: "ko" },
  { id: "Puck", label: "Puck · 경쾌한 남성 (테크·쇼츠)", lang: "ko" },
  { id: "Charon", label: "Charon · 묵직한 남성 (다큐·금융)", lang: "ko" },
  { id: "Fenrir", label: "Fenrir · 힘 있는 남성 (임팩트)", lang: "en" },
  { id: "Leda", label: "Leda · 차분한 여성 (에세이)", lang: "en" },
] as const;

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Decodes an audio buffer using Web Audio API to obtain exact duration in seconds.
 */
export async function measureAudioDuration(arrayBuffer: ArrayBuffer): Promise<number> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return decoded.duration;
  } finally {
    await ctx.close();
  }
}

/**
 * Primary TTS: Uses Gemini 3.8 Flash-Lite TTS with the user's same Gemini API key
 * to synthesize broadcast-grade narration WAV per beat.
 */
export async function synthesizeBeatNarrationGemini(params: {
  apiKey: string;
  beatId: string;
  text: string;
  lang: "ko" | "en";
  voice?: string;
}): Promise<BeatAudioClip> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });
  const voice = params.voice || (params.lang === "ko" ? "Kore" : "Aoede");
  const stylePrompt =
    params.lang === "ko"
      ? "자연스럽고 명료한 한국어 다큐멘터리·유튜브 지식 해설 나레이터 톤으로 또렷하게 읽어주세요."
      : "Clear, engaging, crisp YouTube documentary explainer narration.";

  const interaction = await ai.interactions.create({
    model: "gemini-3.8-flash-lite-tts",
    input: [
      {
        type: "text",
        text: params.text,
        annotations: [
          {
            type: "speech_metadata",
            speaker: "Narrator",
            style: stylePrompt,
          },
        ],
      },
    ],
    generation_config: {
      speech_config: [
        {
          speaker: "Narrator",
          voice,
          language: params.lang === "ko" ? "ko-KR" : "en-US",
        },
      ],
    },
    response_format: {
      type: "audio",
      mime_type: "audio/wav",
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error(`비트(${params.beatId})의 Gemini TTS 오디오 응답이 비어 있습니다.`);
  }

  const mimeType = audio.mime_type || "audio/wav";
  const arrayBuffer = base64ToArrayBuffer(audio.data);
  const blob = new Blob([arrayBuffer], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const durationSec = await measureAudioDuration(arrayBuffer);

  return {
    beatId: params.beatId,
    blobUrl,
    arrayBuffer,
    durationSec,
    mimeType,
    provider: "gemini",
  };
}

/**
 * Generates Gemini TTS narration clips for all beats with progress callback.
 */
export async function synthesizeStoryboardAudioGemini(params: {
  apiKey: string;
  storyboard: ExplainerStoryboard;
  voice?: string;
  onProgress?: (completed: number, total: number, beatTitle: string) => void;
}): Promise<Record<string, BeatAudioClip>> {
  const clips: Record<string, BeatAudioClip> = {};
  const total = params.storyboard.beats.length;

  for (let i = 0; i < total; i++) {
    const beat = params.storyboard.beats[i];
    params.onProgress?.(i, total, beat.chapterTitle);
    const clip = await synthesizeBeatNarrationGemini({
      apiKey: params.apiKey,
      beatId: beat.id,
      text: beat.narration,
      lang: params.storyboard.lang,
      voice: params.voice,
    });
    clips[beat.id] = clip;
  }
  params.onProgress?.(total, total, "완료");
  return clips;
}

/**
 * Free fallback TTS using the browser's built-in Web Speech API during live preview.
 */
export function speakBeatWithWebSpeech(text: string, lang: "ko" | "en", rate = 1.05): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang === "ko" ? "ko-KR" : "en-US";
  utter.rate = rate;
  const voices = window.speechSynthesis.getVoices();
  const preferred = voices.find((v) => v.lang.toLowerCase().startsWith(lang === "ko" ? "ko" : "en"));
  if (preferred) utter.voice = preferred;
  window.speechSynthesis.speak(utter);
}

export function stopWebSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function formatSrtTimestamp(sec: number): string {
  const msTotal = Math.max(0, Math.round(sec * 1000));
  const hrs = Math.floor(msTotal / 3600000);
  const mins = Math.floor((msTotal % 3600000) / 60000);
  const secs = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

/**
 * Generates standard SubRip (.srt) subtitle text from the storyboard beats.
 */
export function generateSrtFromStoryboard(storyboard: ExplainerStoryboard): string {
  const lines: string[] = [];
  let idx = 1;

  for (const beat of storyboard.beats) {
    const start = beat.startSec + 0.15;
    const end = Math.max(start + 0.6, beat.endSec - 0.15);
    const sentences = beat.narration
      .split(/(?<=[.!?。！？])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (sentences.length <= 1) {
      lines.push(String(idx++));
      lines.push(`${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}`);
      lines.push(beat.narration.trim());
      lines.push("");
    } else {
      const totalChars = sentences.reduce((acc, s) => acc + s.length, 0) || 1;
      let cursor = start;
      const span = end - start;
      for (const sentence of sentences) {
        const segDur = span * (sentence.length / totalChars);
        lines.push(String(idx++));
        lines.push(`${formatSrtTimestamp(cursor)} --> ${formatSrtTimestamp(cursor + segDur - 0.04)}`);
        lines.push(sentence);
        lines.push("");
        cursor += segDur;
      }
    }
  }

  return lines.join("\n");
}
