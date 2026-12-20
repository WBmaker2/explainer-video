import { GoogleGenAI } from "@google/genai";
import type { StyleEntry } from "../types/styles";
import {
  BEAT_JSON_SCHEMA,
  ExplainerStoryboardSchema,
  STORYBOARD_JSON_SCHEMA,
  SceneBeatSchema,
  normalizeStoryboardTiming,
  type ExplainerStoryboard,
  type SceneBeat,
} from "./sceneSchema";

export const DIRECTOR_MODELS = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (초고속·최저비용 추천)" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (균형 잡힌 연출)" },
] as const;

export interface DirectorOptions {
  apiKey: string;
  topic: string;
  style: StyleEntry;
  aspect: "16:9" | "9:16";
  durationSec: number;
  lang: "ko" | "en" | "ja";
  audience?: string;
  subject?: string;
  gradeLevel?: string;
  unitTag?: string;
  includeQuiz?: boolean;
  dialogueMode?: boolean;
  sourceContext?: string;
  model?: string;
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

function getLangLabel(lang: "ko" | "en" | "ja"): string {
  if (lang === "en") return "English";
  if (lang === "ja") return "Japanese (日本語)";
  return "Korean (한국어)";
}

/**
 * Track A (Default): Generates a strictly validated Educational ExplainerStoryboard JSON
 * via Gemini Interactions API, tailored for classroom concept teaching (hook -> intuition ->
 * formula/mechanism -> misconception contrast -> formative quiz -> core takeaway).
 */
export async function generateStoryboardWithGemini(
  opts: DirectorOptions
): Promise<{ storyboard: ExplainerStoryboard; usageTokens?: number }> {
  const ai = new GoogleGenAI({ apiKey: opts.apiKey.trim() });
  const model = opts.model || "gemini-3.5-flash-lite";
  const langLabel = getLangLabel(opts.lang);
  const beatCount =
    opts.durationSec <= 18 ? "4" : opts.durationSec <= 30 ? "5" : opts.durationSec <= 46 ? "6" : "7";

  const quizRule =
    opts.includeQuiz !== false
      ? `INCLUDE ONE "quiz-check" beat near the end (just before "quote-verdict") so teachers can pause and check student understanding!`
      : `Choose the most pedagogically effective archetypes for the concept.`;

  const dialogueRule = opts.dialogueMode
    ? `INCLUDE ONE "character-dialogue" beat (student asking a curious question + teacher giving an intuitive explanation) for interactive classroom engagement.`
    : "";

  const systemInstruction = `You are an elite Educational Video Director and Curriculum Designer trained on the doorlessai/explainer-video Director Playbook.
You craft unforgettable classroom concept explainers — never boring bullet-point slides.

STRICT PEDAGOGICAL & VISUAL RULES:
1. 0-3.5s Hook: Beat 1 MUST use archetype "paradox-hook". Never start with "안녕하세요" or "오늘은 ~에 대해". Open with a surprising number, paradox, or everyday curiosity question.
2. Pedagogical Flow: Produce exactly ${beatCount} beats totaling ~${opts.durationSec} seconds. Never repeat the same archetype consecutively. End with "quote-verdict". ${quizRule} ${dialogueRule}
3. Radical Typographic Restraint:
   - headline: monumental, crisp, <= 22 Korean/Japanese chars (or <= 36 English chars).
   - subline: 1 concise supporting line (<= 48 Korean chars or <= 76 English chars).
   - Never stuff paragraphs into visual labels.
4. Spoken Narration Pacing:
   - Write warm, crystal-clear spoken classroom narration in ${langLabel}.
   - Pace at ~4.2 Korean syllables/sec (or ~2.5 English words/sec) so narration fits cleanly inside each beat's duration.
5. Complete Education Metadata:
   - Fill education.learningObjectives (2-3 actionable learning objectives) and education.keyTerms (2-4 core terms with crisp definitions).
6. Archetype Data Fidelity (18 supported archetypes):
   - "paradox-hook": data.metricPrimary, data.metricSecondary, data.badgeText.
   - "scale-comparison": data.items (3-4 items with numeric value & detail, mark 1 highlight:true).
   - "concept-flow": data.items (3-4 sequential cause->mechanism->effect steps).
   - "split-contrast": data.leftTitle ("흔한 오개념"), data.rightTitle ("정확한 원리"), data.leftPoints (2-3), data.rightPoints (2-3).
   - "data-curve": data.curvePoints (8-12 numbers), data.metricPrimary, data.metricSecondary.
   - "orbit-metaphor": data.metricPrimary (short core symbol/term) and data.items (3-4 orbiting concepts).
   - "timeline-chronicle": data.items (3-4 chronological milestones: label=year/stage, detail=event).
   - "step-cards": data.items (3-4 numbered principles: label + short detail).
   - "quiz-check": data.quizOptions (3-4 concise choices), data.quizAnswerIndex (0-based int), data.quizExplanation (1 clear sentence). Mention pausing to think, then reveal answer in narration.
   - "formula-breakdown": data.formulaExpression (e.g. "F = m × a", "6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂") and data.items (3-4 items breaking down each symbol: label=symbol, detail=meaning).
   - "world-map-route": data.mapPoints (2-4 real places with label, lon, lat, highlight).
   - "donut-breakdown": data.metricPrimary (e.g. "100%") and data.items (3-4 items with percentage numeric value & detail).
   - "code-terminal-diff": data.codeTitle, data.codeLines (4-7 short lines), data.highlightLines (1-based line numbers).
   - "character-dialogue": data.speakerA ("호기심 학생"), data.speakerB ("선생님"), data.questionText (1 short student question), data.answerText (1 crisp teacher answer).
   - "math-function-graph": data.mathFunctions (1-2 items with label, kind in ["linear","quadratic","cubic","sine","exponential","inverse"], a, b, c, highlight), data.mathHighlightX, data.mathHighlightY, data.mathHighlightLabel.
   - "process-cycle": data.metricPrimary (short cycle title) and data.items (4 cyclical steps: label + detail).
   - "venn-compare": data.leftTitle, data.rightTitle, data.overlapTitle, data.leftPoints (2-3), data.overlapPoints (1-2), data.rightPoints (2-3).
   - "quote-verdict": data.badgeText and data.metricPrimary (punchy 2-4 word takeaway).
7. Sound Choreography: Every beat gets 1-3 timed sfx events (offsetSec relative to beat start).
8. Output ONLY valid JSON matching the exact schema.`;

  const contextSection = opts.sourceContext?.trim()
    ? `\n\nREFERENCE SOURCE MATERIAL (extract accurate facts, numbers, and concepts from this material):\n"""\n${opts.sourceContext.trim().slice(0, 7500)}\n"""`
    : "";

  const prompt = `Concept / Lesson Topic: "${opts.topic}"
Target language: ${langLabel}
Target aspect ratio: ${opts.aspect}
Target total duration: ${opts.durationSec} seconds
Grade level: ${opts.gradeLevel || "중·고등학생"}
Subject: ${opts.subject || "교과 개념"}
Target audience / tone: ${opts.audience?.trim() || "호기심 많은 학생·학습자"}
Selected visual style: ${opts.style.id} (${opts.style.titleEn})
Style vibe: ${opts.style.taglineEn}
Default BGM preset: ${opts.style.bgm}${contextSection}

Return the complete ExplainerStoryboard JSON now.`;

  const interaction = await ai.interactions.create({
    model,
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
    throw new Error("Gemini에서 빈 응답이 반환되었습니다.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFences(rawText));
  } catch (err) {
    throw new Error(`스토리보드 JSON 파싱 실패: ${(err as Error).message}`);
  }

  const rawObj = parsed as Record<string, unknown>;
  const existingEdu = (rawObj.education as Record<string, unknown> | undefined) || {};

  const validated = ExplainerStoryboardSchema.parse({
    ...rawObj,
    styleId: opts.style.id,
    aspect: opts.aspect,
    lang: opts.lang,
    education: {
      ...existingEdu,
      gradeLevel: (existingEdu.gradeLevel as string) || opts.gradeLevel,
      subject: (existingEdu.subject as string) || opts.subject,
    },
  });

  return {
    storyboard: normalizeStoryboardTiming(validated),
    usageTokens: interaction.usage?.total_tokens,
  };
}

/**
 * Beat-Level AI Copilot: Rewrites a single beat based on natural language instruction
 * without regenerating the entire storyboard.
 */
export async function rewriteBeatWithGemini(params: {
  apiKey: string;
  storyboard: ExplainerStoryboard;
  beat: SceneBeat;
  instruction: string;
  model?: string;
}): Promise<{ beat: SceneBeat; usageTokens?: number }> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });
  const langLabel = getLangLabel(params.storyboard.lang);

  const interaction = await ai.interactions.create({
    model: params.model || "gemini-3.5-flash-lite",
    system_instruction: `You are an Educational Motion-Graphics Director editing a SINGLE beat of an existing explainer storyboard in ${langLabel}.
Keep the beat's id ("${params.beat.id}") and roughly compatible duration unless asked to change length.
Fill the archetype-appropriate data fields cleanly with radical typographic restraint. Output ONLY valid JSON matching the Beat schema.`,
    input: `OVERALL LESSON TITLE: "${params.storyboard.title}"
CURRENT BEAT JSON:
${JSON.stringify(params.beat, null, 2)}

TEACHER / USER EDIT INSTRUCTION:
"${params.instruction}"

Return the updated single SceneBeat JSON now.`,
    generation_config: {
      thinking_level: "low",
      max_output_tokens: 2048,
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: BEAT_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
    store: false,
  });

  const raw = interaction.output_text;
  if (!raw) throw new Error("장면 수정 응답이 비어 있습니다.");
  const parsed = JSON.parse(stripJsonFences(raw)) as Record<string, unknown>;
  const validated = SceneBeatSchema.parse({
    ...parsed,
    id: params.beat.id,
  });

  return {
    beat: validated,
    usageTokens: interaction.usage?.total_tokens,
  };
}

export interface StyleRecommendation {
  styleId: string;
  reasonKo: string;
}

/**
 * AI Style Recommender: Picks the Top 3 best-matching styles out of 132 presets
 * for a given lesson topic, grade level, and subject.
 */
export async function recommendStylesWithGemini(params: {
  apiKey: string;
  topic: string;
  subject?: string;
  gradeLevel?: string;
  styles: StyleEntry[];
  model?: string;
}): Promise<StyleRecommendation[]> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });

  // Build compact catalog index for fast low-token matching
  const catalogLines = params.styles
    .map((s) => `${s.id} | ${s.stationTitleKo} | ${s.titleEn} | ${s.taglineEn.slice(0, 68)}`)
    .join("\n");

  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["recommendations"],
    properties: {
      recommendations: {
        type: "array",
        minItems: 3,
        maxItems: 3,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["styleId", "reasonKo"],
          properties: {
            styleId: { type: "string" },
            reasonKo: { type: "string" },
          },
        },
      },
    },
  };

  const interaction = await ai.interactions.create({
    model: params.model || "gemini-3.5-flash-lite",
    system_instruction:
      "You are an Educational Art Director. Select the 3 most visually fitting style IDs from the provided catalog for the classroom lesson topic. Return exact styleId values from the list and 1 crisp Korean sentence explaining why each style fits the lesson.",
    input: `TOPIC: "${params.topic}"
SUBJECT: "${params.subject || "일반 교과"}"
GRADE: "${params.gradeLevel || "중·고등학생"}"

STYLE CATALOG (id | category | title | vibe):
${catalogLines}

Pick the Top 3 styleIds now.`,
    generation_config: {
      thinking_level: "low",
      max_output_tokens: 1024,
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema,
    },
    store: false,
  });

  const raw = interaction.output_text;
  if (!raw) throw new Error("스타일 추천 응답이 비어 있습니다.");
  const parsed = JSON.parse(stripJsonFences(raw)) as { recommendations: StyleRecommendation[] };
  const validIds = new Set(params.styles.map((s) => s.id));
  return (parsed.recommendations || []).filter((r) => validIds.has(r.styleId)).slice(0, 3);
}

/**
 * Translates an entire storyboard into another language (ko / en / ja)
 * while preserving beat structure, archetypes, numeric data, and timing.
 */
export async function translateStoryboardWithGemini(params: {
  apiKey: string;
  storyboard: ExplainerStoryboard;
  targetLang: "ko" | "en" | "ja";
  model?: string;
}): Promise<{ storyboard: ExplainerStoryboard; usageTokens?: number }> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });
  const targetLabel = getLangLabel(params.targetLang);

  const interaction = await ai.interactions.create({
    model: params.model || "gemini-3.5-flash-lite",
    system_instruction: `You are an expert educational translator. Translate ALL human-readable text in this ExplainerStoryboard JSON into natural, classroom-friendly ${targetLabel}.
CRITICAL:
- Preserve all beat IDs, archetypes, numeric values (curvePoints, item values, mapPoints lon/lat, quizAnswerIndex), sfx timings, bgm, styleId, and aspect.
- Keep headlines concise (<= 22 Korean/Japanese chars or <= 36 English chars).
- Keep narration natural for spoken TTS in ${targetLabel}.
- Output ONLY valid JSON matching the schema.`,
    input: `TARGET LANGUAGE: ${targetLabel} (${params.targetLang})
STORYBOARD JSON TO TRANSLATE:
${JSON.stringify(params.storyboard, null, 2)}`,
    generation_config: {
      thinking_level: "low",
      max_output_tokens: 8192,
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: STORYBOARD_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
    store: false,
  });

  const raw = interaction.output_text;
  if (!raw) throw new Error("번역 응답이 비어 있습니다.");
  const parsed = JSON.parse(stripJsonFences(raw)) as Record<string, unknown>;
  const validated = ExplainerStoryboardSchema.parse({
    ...parsed,
    lang: params.targetLang,
    styleId: params.storyboard.styleId,
    aspect: params.storyboard.aspect,
    captionStyle: params.storyboard.captionStyle,
    brandKit: params.storyboard.brandKit,
  });

  // Preserve any user-uploaded imageDataUrl from original beats
  const imgById = new Map(params.storyboard.beats.map((b) => [b.id, b.data?.imageDataUrl]));
  validated.beats = validated.beats.map((b) => {
    const img = imgById.get(b.id);
    return img ? { ...b, data: { ...b.data, imageDataUrl: img } } : b;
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
  const langLabel = getLangLabel(opts.lang);
  const base = opts.runtimeBasePath.replace(/\/+$/, "");

  const systemInstruction = `You are a senior motion-graphics engineer writing a deterministic single-file HTML5 educational scene for the doorlessai/explainer-video engine.

CRITICAL RUNTIME CONTRACT (MUST FOLLOW EXACTLY):
1. Import ExplainerStage and helpers from ES modules using exact base path "${base}/runtime/":
   - import { ExplainerStage } from "${base}/runtime/stage.js";
   - import { clamp, lerp, Easing, spring, stagger, sceneWindow, createRng, withAlpha, lerpColor } from "${base}/runtime/motion.js";
   - import { drawPaperBackground, drawTechGrid, drawDotGrid, drawRadialGlow, drawVignette, drawCard, drawHighlighter, drawStamp, drawLineChart, drawBarChart, drawDonutChart, drawWorldMap, drawFlowEdge } from "${base}/runtime/primitives.js";
   - import { resolveScene, drawCutTransition, drawStyledCaptions } from "${base}/runtime/cinema.js";
   - import { computeBeatCamera, drawLiquidGlassCard, drawSpotlightBackdrop } from "${base}/runtime/cinema-fx.js";
   - import { drawChalkStroke, drawSketchCircle, drawMarkerStroke, drawHalftoneDots } from "${base}/runtime/sketch-fx.js";
2. Pure deterministic render(t, st): NEVER use Math.random(), Date.now(), or performance.now() inside stage.start((t, st) => ...). Use createRng(seed) outside.
3. Native Dual-Aspect: Always read st.W, st.H, st.isPortrait, and st.safe ({ x, y, w, h, left, right, top, bottom }). Never draw text outside st.safe!
4. ALWAYS draw text through st.drawText(str, x, y, opts) or st.drawParagraph(...) with maxWidth so __EXPLAINER_READCHECK__ tracks every label and prevents overlap.
5. Include Pretendard font link in <head> for crisp Korean rendering:
   <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
6. Provide rich educational visual storytelling with animated diagrams, camera motion, timed transitions, and clear captions.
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

  const prompt = `Create a broadcast-grade ${opts.durationSec}-second deterministic ExplainerStage HTML lesson scene in ${langLabel}.
Topic: "${opts.topic}"
Grade/Subject: ${opts.gradeLevel || "학생"} · ${opts.subject || "개념 설명"}
Aspect ratio default: "${opts.aspect}" (must also support switching between 16:9 and 9:16 via st.isPortrait)
Style ID: "${opts.style.id}" (${opts.style.titleEn})
Style Palette: ${JSON.stringify(opts.style.palette)}
Style Notes:
${opts.style.styleNotes || opts.style.taglineEn}
BGM: "${opts.style.bgm}"${storyboardHint}

Write the complete self-contained <!DOCTYPE html> file now.`;

  const interaction = await ai.interactions.create({
    model: opts.model || "gemini-3.5-flash-lite",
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
 * Track B Self-Healing Repair: Feeds Readcheck QA issues + runtime JS errors
 * back to Gemini to repair the HTML scene.
 */
export async function repairCustomHtmlWithGemini(params: {
  apiKey: string;
  html: string;
  errorReport: string;
  model?: string;
}): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });

  const interaction = await ai.interactions.create({
    model: params.model || "gemini-3.5-flash-lite",
    system_instruction:
      "You are fixing a deterministic ExplainerStage HTML5 scene. Fix all reported JavaScript runtime errors, out-of-frame text bounds, or overlapping text labels while preserving the visual design. Output ONLY the repaired complete <!DOCTYPE html> document.",
    input: `ERRORS / READCHECK QA ISSUES TO FIX:\n${params.errorReport}\n\nCURRENT HTML:\n${params.html}`,
    generation_config: {
      thinking_level: "high",
      max_output_tokens: 16384,
    },
    store: false,
  });

  return stripHtmlFences(interaction.output_text || params.html);
}
