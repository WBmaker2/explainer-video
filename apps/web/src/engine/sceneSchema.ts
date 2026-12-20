import { z } from "zod";

export const VISUAL_ARCHETYPES = [
  "paradox-hook",
  "scale-comparison",
  "concept-flow",
  "split-contrast",
  "data-curve",
  "orbit-metaphor",
  "timeline-chronicle",
  "step-cards",
  "quote-verdict",
] as const;

export type VisualArchetype = (typeof VISUAL_ARCHETYPES)[number];

export const SFX_TYPES = [
  "whoosh",
  "pop",
  "stamp",
  "marker",
  "chime",
  "riser",
  "sub_drop",
  "keystroke",
  "radar_ping",
] as const;

export type SfxType = (typeof SFX_TYPES)[number];

export const BGM_PRESETS = [
  "editorial_pulse",
  "minimal_pad",
  "cyber_grid",
  "docu_drone",
  "bento_warm",
  "finance_drive",
] as const;

export type BgmPreset = (typeof BGM_PRESETS)[number];

export const ARCHETYPE_LABELS_KO: Record<VisualArchetype, { name: string; desc: string }> = {
  "paradox-hook": { name: "역설·충격 훅", desc: "강렬한 핵심 수치나 반전 질문으로 첫 3.5초 시선 고정" },
  "scale-comparison": { name: "스케일 비교 바", desc: "2~4개 대상의 압도적 크기·비율 차이를 막대로 시각화" },
  "concept-flow": { name: "개념 흐름도", desc: "원인→과정→결과 노드와 연결 화살표 애니메이션" },
  "split-contrast": { name: "좌우(상하) 대비", desc: "기존 방식 vs 새로운 개념, A vs B 명확한 비교" },
  "data-curve": { name: "데이터 곡선", desc: "선형·지수 성장, 임계점 돌파 그래프와 마커 강조" },
  "orbit-metaphor": { name: "궤도·구조 메타포", desc: "중심 개념과 주변 구성 요소를 3D/기하 궤도로 표현" },
  "timeline-chronicle": { name: "타임라인 연대기", desc: "시간 순 변화와 핵심 이정표를 순차적으로 전개" },
  "step-cards": { name: "단계별 핵심 카드", desc: "3~4개의 원리나 단계를 번호와 함께 리듬감 있게 강조" },
  "quote-verdict": { name: "결론·스탬프 펀치라인", desc: "핵심 통찰을 하이라이터와 도장 효과로 마무리" },
};

export const SfxEventSchema = z.object({
  offsetSec: z.number().min(0).max(20).default(0.2),
  type: z.enum(SFX_TYPES).default("whoosh"),
});

export const VisualItemSchema = z.object({
  label: z.string().min(1).max(60),
  value: z.number().optional(),
  detail: z.string().max(90).optional(),
  highlight: z.boolean().optional(),
});

export const BeatDataSchema = z.object({
  metricPrimary: z.string().max(40).optional(),
  metricSecondary: z.string().max(60).optional(),
  items: z.array(VisualItemSchema).max(5).optional(),
  curvePoints: z.array(z.number()).min(2).max(16).optional(),
  leftTitle: z.string().max(40).optional(),
  rightTitle: z.string().max(40).optional(),
  leftPoints: z.array(z.string().max(70)).max(4).optional(),
  rightPoints: z.array(z.string().max(70)).max(4).optional(),
  badgeText: z.string().max(32).optional(),
});

export const SceneBeatSchema = z.object({
  id: z.string().min(1),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  chapterTitle: z.string().min(1).max(48),
  archetype: z.enum(VISUAL_ARCHETYPES),
  headline: z.string().min(1).max(64),
  subline: z.string().max(110).optional(),
  narration: z.string().min(1).max(400),
  sfx: z.array(SfxEventSchema).max(4).default([]),
  data: BeatDataSchema.default({}),
});

export const ExplainerStoryboardSchema = z.object({
  title: z.string().min(1).max(80),
  lang: z.enum(["ko", "en"]).default("ko"),
  styleId: z.string().min(1),
  aspect: z.enum(["16:9", "9:16"]).default("16:9"),
  totalDurationSec: z.number().min(8).max(180),
  bgm: z.enum(BGM_PRESETS).default("editorial_pulse"),
  beats: z.array(SceneBeatSchema).min(3).max(10),
});

export type SceneBeat = z.infer<typeof SceneBeatSchema>;
export type ExplainerStoryboard = z.infer<typeof ExplainerStoryboardSchema>;

/**
 * Normalizes beat timestamps so there are zero gaps or overlaps
 * and totalDurationSec always equals the last beat's endSec.
 */
export function normalizeStoryboardTiming(raw: ExplainerStoryboard): ExplainerStoryboard {
  let cursor = 0;
  const beats = raw.beats.map((b, idx) => {
    const rawDur = b.endSec - b.startSec;
    const duration = Number.isFinite(rawDur) ? Math.max(2.5, Math.min(14, rawDur)) : 5.0;
    const startSec = Number(cursor.toFixed(2));
    const endSec = Number((cursor + duration).toFixed(2));
    cursor = endSec;
    const sfx = (b.sfx || []).map((ev) => ({
      ...ev,
      offsetSec: Math.max(0.05, Math.min(duration - 0.15, ev.offsetSec)),
    }));
    return {
      ...b,
      id: b.id || `beat-${idx + 1}`,
      startSec,
      endSec,
      sfx,
    };
  });

  return {
    ...raw,
    totalDurationSec: Number(cursor.toFixed(2)),
    beats,
  };
}

/**
 * Re-aligns beat durations to match actual measured TTS audio clip durations.
 */
export function alignStoryboardToAudioDurations(
  storyboard: ExplainerStoryboard,
  beatDurationsSec: Record<string, number>,
  padSec = 0.45
): ExplainerStoryboard {
  let cursor = 0;
  const beats = storyboard.beats.map((b) => {
    const measured = beatDurationsSec[b.id];
    const origDur = Math.max(2.5, b.endSec - b.startSec);
    const dur = measured && measured > 0.8 ? Math.max(2.6, measured + padSec) : origDur;
    const startSec = Number(cursor.toFixed(2));
    const endSec = Number((cursor + dur).toFixed(2));
    cursor = endSec;
    return {
      ...b,
      startSec,
      endSec,
      sfx: b.sfx.map((ev) => ({
        ...ev,
        offsetSec: Math.max(0.05, Math.min(dur - 0.15, ev.offsetSec)),
      })),
    };
  });

  return {
    ...storyboard,
    totalDurationSec: Number(cursor.toFixed(2)),
    beats,
  };
}

/**
 * JSON Schema passed to Gemini 3.5 Flash-Lite response_format.
 */
export const STORYBOARD_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "lang", "styleId", "aspect", "totalDurationSec", "bgm", "beats"],
  properties: {
    title: { type: "string", description: "Short compelling film title" },
    lang: { type: "string", enum: ["ko", "en"] },
    styleId: { type: "string" },
    aspect: { type: "string", enum: ["16:9", "9:16"] },
    totalDurationSec: { type: "number" },
    bgm: { type: "string", enum: [...BGM_PRESETS] },
    beats: {
      type: "array",
      minItems: 4,
      maxItems: 7,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "startSec",
          "endSec",
          "chapterTitle",
          "archetype",
          "headline",
          "subline",
          "narration",
          "sfx",
          "data",
        ],
        properties: {
          id: { type: "string" },
          startSec: { type: "number" },
          endSec: { type: "number" },
          chapterTitle: { type: "string" },
          archetype: { type: "string", enum: [...VISUAL_ARCHETYPES] },
          headline: { type: "string", description: "Ultra-short monumental headline (<= 22 Korean chars or <= 36 English chars)" },
          subline: { type: "string", description: "One crisp supporting sentence" },
          narration: { type: "string", description: "Spoken voiceover script paced cleanly to beat duration" },
          sfx: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["offsetSec", "type"],
              properties: {
                offsetSec: { type: "number" },
                type: { type: "string", enum: [...SFX_TYPES] },
              },
            },
          },
          data: {
            type: "object",
            additionalProperties: false,
            properties: {
              metricPrimary: { type: "string" },
              metricSecondary: { type: "string" },
              badgeText: { type: "string" },
              items: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["label"],
                  properties: {
                    label: { type: "string" },
                    value: { type: "number" },
                    detail: { type: "string" },
                    highlight: { type: "boolean" },
                  },
                },
              },
              curvePoints: {
                type: "array",
                items: { type: "number" },
              },
              leftTitle: { type: "string" },
              rightTitle: { type: "string" },
              leftPoints: { type: "array", items: { type: "string" } },
              rightPoints: { type: "array", items: { type: "string" } },
            },
          },
        },
      },
    },
  },
} as const;
