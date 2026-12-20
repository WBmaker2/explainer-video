import { GoogleGenAI } from "@google/genai";
import type { StyleEntry } from "../types/styles";
import {
  ExplainerStoryboardSchema,
  STORYBOARD_JSON_SCHEMA,
  normalizeStoryboardTiming,
  type ExplainerStoryboard,
} from "./sceneSchema";

export interface DirectorOptions {
  apiKey: string;
  topic: string;
  style: StyleEntry;
  aspect: "16:9" | "9:16";
  durationSec: number;
  lang: "ko" | "en";
  audience?: string;
  thinkingLevel?: "minimal" | "low" | "medium" | "high";
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function stripHtmlFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:html)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  const docIdx = trimmed.search(/<!doctype html|<html/i);
  return docIdx >= 0 ? trimmed.slice(docIdx).trim() : trimmed;
}

/**
 * Track A (Default): Generates a strictly validated ExplainerStoryboard JSON
 * via Gemini 3.5 Flash-Lite Interactions API, following doorlessai/explainer-video's
 * Director Playbook (0-3.5s paradox hook, 3.5-6s visual beats, restrained typography).
 */
export async function generateStoryboardWithGemini(
  opts: DirectorOptions
): Promise<{ storyboard: ExplainerStoryboard; usageTokens?: number }> {
  const ai = new GoogleGenAI({ apiKey: opts.apiKey.trim() });

  const langLabel = opts.lang === "ko" ? "Korean (한국어)" : "English";
  const beatCount = opts.durationSec <= 18 ? "4" : opts.durationSec <= 32 ? "5" : opts.durationSec <= 48 ? "6" : "7";

  const systemInstruction = `You are an elite Explainer Video Director trained on the doorlessai/explainer-video Director Playbook.
You design high-retention, crystal-clear visual explainers — never boring PowerPoint slides.

STRICT DIRECTOR RULES:
1. 0-3.5s Hook: Beat 1 MUST use archetype "paradox-hook". Never write "Welcome", "안녕하세요", or "오늘 알아볼 주제는". Open directly with a stark number, physical paradox, or counterintuitive question.
2. Visual Variety: Produce exactly ${beatCount} beats totaling ~${opts.durationSec} seconds. Never use the same archetype in two consecutive beats. End with "quote-verdict".
3. Radical Typographic Restraint:
   - headline: monumental, crisp, <= 22 Korean characters (or <= 36 English characters).
   - subline: 1 concise supporting line (<= 48 Korean chars or <= 76 English chars).
   - Never stuff paragraphs into visual labels.
4. Spoken Narration Pacing:
   - Write natural, engaging spoken script in ${langLabel}.
   - Pace at ~4.3 Korean syllables/sec (or ~2.5 English words/sec) so each beat's narration fits comfortably inside its duration.
5. Archetype Data Fidelity:
   - "paradox-hook": fill data.metricPrimary (e.g. "99%", "0.000s", "10,000x"), data.metricSecondary, data.badgeText.
   - "scale-comparison": fill data.items (3-4 items with numeric value & detail label, mark 1 highlight:true).
   - "concept-flow": fill data.items (3-4 ordered process steps with label & short detail).
   - "split-contrast": fill data.leftTitle, data.rightTitle, data.leftPoints (2-3 items), data.rightPoints (2-3 items).
   - "data-curve": fill data.curvePoints (8-12 numbers showing trend), data.metricPrimary, data.metricSecondary.
   - "orbit-metaphor": fill data.metricPrimary (short core symbol/term) and data.items (3-4 orbiting concepts).
   - "timeline-chronicle": fill data.items (3-4 chronological milestones: label=year/stage, detail=event).
   - "step-cards": fill data.items (3-4 numbered principles: label + short detail).
   - "quote-verdict": fill data.badgeText and data.metricPrimary (punchy 2-4 word takeaway).
6. Sound Choreography: Every beat gets 1-3 timed sfx events (offsetSec relative to beat start).
7. Output ONLY valid JSON matching the exact schema.`;

  const prompt = `Topic to explain: "${opts.topic}"
Target language: ${langLabel}
Target aspect ratio: ${opts.aspect}
Target total duration: ${opts.durationSec} seconds
Target audience: ${opts.audience?.trim() || (opts.lang === "ko" ? "호기심 많은 일반 시청자·학생" : "curious general learners")}
Selected visual style: ${opts.style.id} (${opts.style.titleEn})
Style vibe: ${opts.style.taglineEn}
Default BGM preset: ${opts.style.bgm}

Return the complete ExplainerStoryboard JSON now.`;

  const interaction = await ai.interactions.create({
    model: "gemini-3.5-flash-lite",
    system_instruction: systemInstruction,
    input: prompt,
    generation_config: {
      thinking_level: opts.thinkingLevel || "medium",
      max_output_tokens: 8192,
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: STORYBOARD_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
    store: false,
  });

  const rawText = interaction.output_text;
  if (!rawText) {
    throw new Error("Gemini 3.5 Flash-Lite에서 빈 응답이 반환되었습니다.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFences(rawText));
  } catch (err) {
    throw new Error(`스토리보드 JSON 파싱 실패: ${(err as Error).message}`);
  }

  const validated = ExplainerStoryboardSchema.parse({
    ...(parsed as Record<string, unknown>),
    styleId: opts.style.id,
    aspect: opts.aspect,
    lang: opts.lang,
  });

  return {
    storyboard: normalizeStoryboardTiming(validated),
    usageTokens: interaction.usage?.total_tokens,
  };
}

/**
 * Track B (Advanced Custom Code Mode): Generates a bespoke deterministic ExplainerStage HTML
 * scene using doorlessai/explainer-video's exact runtime APIs and chosen STYLE.md notes.
 */
export async function generateCustomHtmlWithGemini(
  opts: DirectorOptions & { runtimeBasePath: string; existingStoryboard?: ExplainerStoryboard }
): Promise<{ html: string; usageTokens?: number }> {
  const ai = new GoogleGenAI({ apiKey: opts.apiKey.trim() });

  const langLabel = opts.lang === "ko" ? "Korean (한국어)" : "English";
  const base = opts.runtimeBasePath.replace(/\/+$/, "");

  const systemInstruction = `You are a senior motion-graphics engineer writing a deterministic single-file HTML5 scene for the doorlessai/explainer-video engine.

CRITICAL RUNTIME CONTRACT (MUST FOLLOW EXACTLY):
1. Import ExplainerStage and helpers from ES modules using exact base path "${base}/runtime/":
   - import { ExplainerStage } from "${base}/runtime/stage.js";
   - import { clamp, lerp, Easing, spring, stagger, sceneWindow, createRng, withAlpha, lerpColor } from "${base}/runtime/motion.js";
   - import { drawPaperBackground, drawTechGrid, drawDotGrid, drawRadialGlow, drawVignette, drawCard, drawHighlighter, drawStamp, drawLineChart, drawBarChart, drawFlowEdge } from "${base}/runtime/primitives.js";
   - import { resolveScene, drawCutTransition, drawStyledCaptions } from "${base}/runtime/cinema.js";
2. Pure deterministic render(t, st): NEVER use Math.random(), Date.now(), or performance.now() inside stage.start((t, st) => ...). Use createRng(seed) outside.
3. Native Dual-Aspect: Always read st.W, st.H, st.isPortrait, and st.safe ({ x, y, w, h, left, right, top, bottom }). Never draw text outside st.safe!
4. ALWAYS draw text through st.drawText(str, x, y, opts) or st.drawParagraph(...) with maxWidth so __EXPLAINER_READCHECK__ tracks every label and prevents overlap.
5. Include Pretendard font link in <head> for crisp Korean rendering:
   <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
   And use family: '"Pretendard Variable", Pretendard, Inter, sans-serif'.
6. Provide rich visual storytelling with animated shapes, diagrams, camera motion (st.useCamera), timed transitions, and captions via drawStyledCaptions.
7. Output ONLY the complete <!DOCTYPE html> ... </html> document. No markdown prose outside HTML.`;

  const storyboardHint = opts.existingStoryboard
    ? `\nFollow this beat plan & narration closely:\n${JSON.stringify(
        opts.existingStoryboard.beats.map((b) => ({
          start: b.startSec,
          end: b.endSec,
          chapter: b.chapterTitle,
          headline: b.headline,
          subline: b.subline,
          narration: b.narration,
          archetype: b.archetype,
        })),
        null,
        2
      )}`
    : "";

  const prompt = `Create a broadcast-grade ${opts.durationSec}-second deterministic ExplainerStage HTML scene in ${langLabel}.
Topic: "${opts.topic}"
Aspect ratio default: "${opts.aspect}" (must also support switching between 16:9 and 9:16 via st.isPortrait)
Style ID: "${opts.style.id}" (${opts.style.titleEn})
Style Palette: ${JSON.stringify(opts.style.palette)}
Style Notes:
${opts.style.styleNotes || opts.style.taglineEn}
BGM: "${opts.style.bgm}"${storyboardHint}

Write the complete self-contained <!DOCTYPE html> file now.`;

  const interaction = await ai.interactions.create({
    model: "gemini-3.5-flash-lite",
    system_instruction: systemInstruction,
    input: prompt,
    generation_config: {
      thinking_level: "high",
      max_output_tokens: 16384,
    },
    store: false,
  });

  const html = stripHtmlFences(interaction.output_text || "");
  if (!html.includes("ExplainerStage")) {
    throw new Error("생성된 커스텀 HTML에 ExplainerStage 런타임 코드가 포함되지 않았습니다.");
  }

  return {
    html,
    usageTokens: interaction.usage?.total_tokens,
  };
}

/**
 * Track B Self-Healing Repair: Feeds Readcheck QA issues or runtime JS errors
 * back to Gemini 3.5 Flash-Lite to repair the HTML scene.
 */
export async function repairCustomHtmlWithGemini(params: {
  apiKey: string;
  html: string;
  errorReport: string;
}): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });

  const interaction = await ai.interactions.create({
    model: "gemini-3.5-flash-lite",
    system_instruction:
      "You are fixing a deterministic ExplainerStage HTML5 scene. Fix all reported JavaScript errors, out-of-frame text bounds, or overlapping text labels while preserving the visual design. Output ONLY the repaired complete <!DOCTYPE html> document.",
    input: `ERRORS / READCHECK QA ISSUES TO FIX:\n${params.errorReport}\n\nCURRENT HTML:\n${params.html}`,
    generation_config: {
      thinking_level: "high",
      max_output_tokens: 16384,
    },
    store: false,
  });

  return stripHtmlFences(interaction.output_text || params.html);
}
