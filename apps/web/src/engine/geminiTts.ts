import { GoogleGenAI } from "@google/genai";
import type { ExplainerStoryboard } from "./sceneSchema";
import { buildCaptionChunksForBeat } from "./sceneCompiler";

export type TtsProvider = "gemini" | "browser" | "none";

export interface BeatAudioClip {
  beatId: string;
  blobUrl: string;
  arrayBuffer: ArrayBuffer;
  durationSec: number;
  mimeType: string;
  provider: "gemini" | "mic";
}

export const GEMINI_TTS_VOICES = [
  { id: "Kore", label: "Kore · 또렷한 여성 (한국어 수업 추천)", lang: "ko" },
  { id: "Aoede", label: "Aoede · 부드러운 여성 (개념 해설·초중등)", lang: "ko" },
  { id: "Puck", label: "Puck · 경쾌한 남성 (과학·코딩·퀴즈)", lang: "ko" },
  { id: "Charon", label: "Charon · 묵직한 남성 (역사·고등·다큐)", lang: "ko" },
  { id: "Fenrir", label: "Fenrir · 힘 있는 남성 (임팩트)", lang: "en" },
  { id: "Leda", label: "Leda · 차분한 여성 (에세이·일본어/영어)", lang: "en" },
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
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return decoded.duration;
  } finally {
    await ctx.close();
  }
}

function resolveTtsLangCode(lang: "ko" | "en" | "ja"): string {
  if (lang === "en") return "en-US";
  if (lang === "ja") return "ja-JP";
  return "ko-KR";
}

/**
 * Primary TTS: Uses Gemini 3.8 Flash-Lite TTS with the user's same Gemini API key
 * to synthesize broadcast-grade narration WAV per beat.
 */
export async function synthesizeBeatNarrationGemini(params: {
  apiKey: string;
  beatId: string;
  text: string;
  lang: "ko" | "en" | "ja";
  voice?: string;
}): Promise<BeatAudioClip> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });
  const voice = params.voice || (params.lang === "ko" ? "Kore" : "Aoede");
  const stylePrompt =
    params.lang === "ko"
      ? "학생들이 개념을 쉽게 이해할 수 있도록 명료하고 따뜻한 한국어 교육 해설 나레이터 톤으로 또렷하게 읽어주세요."
      : params.lang === "ja"
        ? "学生にも分かりやすく明瞭で丁寧な教育解説ナレーターのトーンで読んでください。"
        : "Clear, engaging, crisp educational explainer narration suitable for classroom learning.";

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
          language: resolveTtsLangCode(params.lang),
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
 * Multi-Speaker Dialogue TTS: Synthesizes a 2-speaker (Student question -> Teacher explanation)
 * classroom dialogue clip using Gemini 3.8 Flash-Lite TTS speech_config.
 */
export async function synthesizeDialogueBeatGemini(params: {
  apiKey: string;
  beatId: string;
  questionText: string;
  answerText: string;
  lang: "ko" | "en" | "ja";
  teacherVoice?: string;
  studentVoice?: string;
}): Promise<BeatAudioClip> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });
  const teacherVoice = params.teacherVoice || (params.lang === "ko" ? "Kore" : "Aoede");
  const studentVoice = params.studentVoice || (teacherVoice === "Puck" ? "Aoede" : "Puck");
  const langCode = resolveTtsLangCode(params.lang);

  const interaction = await ai.interactions.create({
    model: "gemini-3.8-flash-lite-tts",
    input: [
      {
        type: "text",
        text: params.questionText,
        annotations: [
          {
            type: "speech_metadata",
            speaker: "Student",
            style: params.lang === "ko" ? "호기심 가득하고 밝은 학생의 질문 톤" : "Curious, bright student asking a question",
          },
        ],
      },
      {
        type: "text",
        text: params.answerText,
        annotations: [
          {
            type: "speech_metadata",
            speaker: "Teacher",
            style: params.lang === "ko" ? "친절하고 명료한 선생님의 개념 해설 톤" : "Warm, crystal-clear teacher explanation",
          },
        ],
      },
    ],
    generation_config: {
      speech_config: [
        { speaker: "Student", voice: studentVoice, language: langCode },
        { speaker: "Teacher", voice: teacherVoice, language: langCode },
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
    throw new Error(`대화 비트(${params.beatId})의 멀티 스피커 TTS 응답이 비어 있습니다.`);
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
 * Generates Gemini TTS narration clips for all beats using bounded concurrency (3 workers),
 * automatic 2-speaker dialogue synthesis for `character-dialogue` beats, single retry, and AbortSignal cancellation.
 */
export async function synthesizeStoryboardAudioGemini(params: {
  apiKey: string;
  storyboard: ExplainerStoryboard;
  voice?: string;
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number, beatTitle: string) => void;
}): Promise<Record<string, BeatAudioClip>> {
  const beats = params.storyboard.beats;
  const total = beats.length;
  const concurrency = Math.max(1, Math.min(4, params.concurrency ?? 3));
  const clips: Record<string, BeatAudioClip> = {};
  let nextIdx = 0;
  let completed = 0;

  params.onProgress?.(0, total, beats[0]?.chapterTitle || "준비 중");

  const runWorker = async () => {
    while (nextIdx < total) {
      if (params.signal?.aborted) {
        throw new Error("사용자에 의해 음성 생성이 중단되었습니다.");
      }
      const idx = nextIdx++;
      const beat = beats[idx];
      let lastErr: unknown = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        if (params.signal?.aborted) {
          throw new Error("사용자에 의해 음성 생성이 중단되었습니다.");
        }
        try {
          const isDialogueBeat =
            beat.archetype === "character-dialogue" &&
            Boolean(beat.data?.questionText?.trim()) &&
            Boolean(beat.data?.answerText?.trim());
          const clip = isDialogueBeat
            ? await synthesizeDialogueBeatGemini({
                apiKey: params.apiKey,
                beatId: beat.id,
                questionText: beat.data.questionText!,
                answerText: beat.data.answerText!,
                lang: params.storyboard.lang,
                teacherVoice: params.voice,
              })
            : await synthesizeBeatNarrationGemini({
                apiKey: params.apiKey,
                beatId: beat.id,
                text: beat.narration,
                lang: params.storyboard.lang,
                voice: params.voice,
              });
          clips[beat.id] = clip;
          completed++;
          params.onProgress?.(completed, total, beat.chapterTitle);
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 400));
          }
        }
      }

      if (lastErr) {
        throw lastErr;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => runWorker()));
  params.onProgress?.(total, total, "완료");
  return clips;
}

/**
 * Free fallback TTS using the browser's built-in Web Speech API during live preview.
 */
export function speakBeatWithWebSpeech(text: string, lang: "ko" | "en" | "ja", rate = 1.03): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = resolveTtsLangCode(lang);
  utter.rate = rate;
  const voices = window.speechSynthesis.getVoices();
  const prefix = lang === "en" ? "en" : lang === "ja" ? "ja" : "ko";
  const preferred = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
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
 * Generates standard SubRip (.srt) subtitle text from the storyboard beats,
 * aligned with the compiler's zero-truncation caption chunks.
 */
export function generateSrtFromStoryboard(storyboard: ExplainerStoryboard): string {
  const lines: string[] = [];
  let idx = 1;

  for (const beat of storyboard.beats) {
    const chunks = buildCaptionChunksForBeat(
      beat.id,
      beat.narration,
      beat.startSec,
      beat.endSec,
      storyboard.lang,
      storyboard.aspect
    );
    for (const chunk of chunks) {
      lines.push(String(idx++));
      lines.push(`${formatSrtTimestamp(chunk.start)} --> ${formatSrtTimestamp(chunk.end)}`);
      lines.push(chunk.text);
      lines.push("");
    }
  }

  return lines.join("\n");
}
