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
  // Education & Visual Expansion (v1)
  "quiz-check",
  "formula-breakdown",
  "world-map-route",
  "donut-breakdown",
  "code-terminal-diff",
  // Classroom Interactive Expansion (v2)
  "character-dialogue",
  "math-function-graph",
  "process-cycle",
  "venn-compare",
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

export const BGM_LABELS_KO: Record<BgmPreset, string> = {
  editorial_pulse: "에디토리얼 펄스 (지식·탐구)",
  minimal_pad: "미니멀 패드 (차분한 개념 설명)",
  cyber_grid: "사이버 그리드 (SW·AI·테크)",
  docu_drone: "다큐 드론 (역사·심층 해설)",
  bento_warm: "벤토 웜 (밝은 교실·생활 과학)",
  finance_drive: "파이낸스 드라이브 (경제·사회)",
};

export const CAPTION_STYLES = ["modern_box", "cinema_yellow", "edu_minimal"] as const;
export type CaptionStyle = (typeof CAPTION_STYLES)[number];

export const CAPTION_STYLE_LABELS_KO: Record<CaptionStyle, string> = {
  modern_box: "모던 다크 박스",
  cinema_yellow: "시네마 옐로우 (고대비)",
  edu_minimal: "교실 미니멀 바",
};

export const ARCHETYPE_LABELS_KO: Record<VisualArchetype, { name: string; desc: string; eduTag?: string }> = {
  "paradox-hook": { name: "역설·충격 훅", desc: "강렬한 핵심 수치나 반전 질문으로 첫 3.5초 시선 고정", eduTag: "도입" },
  "scale-comparison": { name: "스케일 비교 바", desc: "2~4개 대상의 압도적 크기·비율 차이를 막대로 시각화", eduTag: "비교" },
  "concept-flow": { name: "개념 흐름도", desc: "원인→과정→결과 노드와 연결 화살표 애니메이션", eduTag: "원리" },
  "split-contrast": { name: "오개념 vs 원리 대비", desc: "흔한 오개념과 실제 과학·개념 원리를 선명하게 비교", eduTag: "오개념 교정" },
  "data-curve": { name: "데이터 곡선", desc: "선형·지수 성장, 임계점 돌파 그래프와 마커 강조", eduTag: "그래프" },
  "orbit-metaphor": { name: "궤도·구조 메타포", desc: "중심 개념과 주변 구성 요소를 궤도 다이어그램으로 표현", eduTag: "구조" },
  "timeline-chronicle": { name: "타임라인 연대기", desc: "시간 순 변화와 역사·발전 이정표를 순차 전개", eduTag: "역사·과정" },
  "step-cards": { name: "단계별 핵심 카드", desc: "3~4개의 원리나 풀이 단계를 번호와 함께 강조", eduTag: "정리" },
  "quote-verdict": { name: "핵심 요약·펀치라인", desc: "학습 핵심 통찰을 하이라이터와 스탬프로 마무리", eduTag: "결론" },
  "quiz-check": { name: "수업 형성평가 퀴즈", desc: "질문 제시 → 카운트다운 → 정답 공개·해설로 수업 참여 유도", eduTag: "수업 퀴즈" },
  "formula-breakdown": { name: "공식·정의 해부", desc: "핵심 수식이나 법칙을 기호·요소별로 컬러 분해 해설", eduTag: "공식·법칙" },
  "world-map-route": { name: "세계 지도·경로", desc: "지리적 위치, 전파 경로, 글로벌 네트워크를 지도 위에 시각화", eduTag: "지리·역사" },
  "donut-breakdown": { name: "구성비 도넛 차트", desc: "전체 대비 구성 비율(대기 성분, 예산, 비중 등)을 직관화", eduTag: "비율" },
  "code-terminal-diff": { name: "코드·알고리즘 창", desc: "핵심 코드·명령어·실행 흐름을 하이라이트와 함께 해설", eduTag: "정보·SW" },
  "character-dialogue": { name: "캐릭터 Q&A 대화", desc: "호기심 학생 질문 ↔ 선생님 핵심 답변을 손그림 캐릭터로 연출", eduTag: "대화형" },
  "math-function-graph": { name: "수학·물리 함수 그래프", desc: "좌표평면 위 수식 곡선(이차함수·사인파 등)과 교점/극점 시각화", eduTag: "수학·물리" },
  "process-cycle": { name: "순환·피드백 사이클", desc: "물·탄소·세포·경제 순환 등 원형 화살표 순환 구조 시각화", eduTag: "순환 구조" },
  "venn-compare": { name: "벤 다이어그램 비교", desc: "두 개념의 고유 특징과 핵심 교집합(공통점)을 한눈에 비교", eduTag: "교집합 비교" },
};

export const EDUCATION_GRADE_PRESETS = [
  { id: "elem", label: "초등 고학년 (5~6학년)", audience: "초등학생(5~6학년) · 쉬운 비유와 친근한 어조" },
  { id: "middle", label: "중학생", audience: "중학생 · 교과 핵심 원리와 생활 예시 중심" },
  { id: "high", label: "고등학생", audience: "고등학생 · 정확한 개념 정의, 오개념 교정, 시험 핵심" },
  { id: "univ", label: "대학·성인 입문", audience: "대학생·일반 학습자 · 구조적 원리와 심화 통찰" },
] as const;

export const EDUCATION_SUBJECT_PRESETS = [
  "과학·물리·생명",
  "수학·통계",
  "사회·역사·지리",
  "정보·AI·코딩",
  "경제·금융",
  "국어·인문·예술",
] as const;

export const SfxEventSchema = z.object({
  offsetSec: z.number().min(0).max(20).default(0.2),
  type: z.enum(SFX_TYPES).default("whoosh"),
});

export const VisualItemSchema = z.object({
  label: z.string().min(1).max(60),
  value: z.number().optional(),
  detail: z.string().max(100).optional(),
  highlight: z.boolean().optional(),
});

export const MapPointSchema = z.object({
  label: z.string().min(1).max(40),
  lon: z.number().min(-180).max(180),
  lat: z.number().min(-85).max(85),
  highlight: z.boolean().optional(),
});

export const MathFunctionSpecSchema = z.object({
  label: z.string().min(1).max(40),
  kind: z.enum(["linear", "quadratic", "cubic", "sine", "exponential", "inverse"]).default("quadratic"),
  a: z.number().default(1),
  b: z.number().default(0),
  c: z.number().default(0),
  highlight: z.boolean().optional(),
});

export const BeatDataSchema = z.object({
  metricPrimary: z.string().max(48).optional(),
  metricSecondary: z.string().max(80).optional(),
  items: z.array(VisualItemSchema).max(5).optional(),
  curvePoints: z.array(z.number()).min(2).max(16).optional(),
  leftTitle: z.string().max(44).optional(),
  rightTitle: z.string().max(44).optional(),
  leftPoints: z.array(z.string().max(80)).max(4).optional(),
  rightPoints: z.array(z.string().max(80)).max(4).optional(),
  badgeText: z.string().max(36).optional(),
  // v1 Education extensions
  quizOptions: z.array(z.string().max(70)).max(4).optional(),
  quizAnswerIndex: z.number().int().min(0).max(3).optional(),
  quizExplanation: z.string().max(120).optional(),
  formulaExpression: z.string().max(64).optional(),
  mapPoints: z.array(MapPointSchema).max(5).optional(),
  codeTitle: z.string().max(50).optional(),
  codeLines: z.array(z.string().max(90)).max(9).optional(),
  highlightLines: z.array(z.number().int().min(1).max(9)).max(4).optional(),
  imageDataUrl: z.string().max(2_500_000).optional(),
  // v2 Classroom Interactive extensions
  speakerA: z.string().max(24).optional(),
  speakerB: z.string().max(24).optional(),
  questionText: z.string().max(120).optional(),
  answerText: z.string().max(140).optional(),
  overlapTitle: z.string().max(36).optional(),
  overlapPoints: z.array(z.string().max(54)).max(3).optional(),
  mathFunctions: z.array(MathFunctionSpecSchema).max(2).optional(),
  mathHighlightLabel: z.string().max(44).optional(),
  mathHighlightX: z.number().optional(),
  mathHighlightY: z.number().optional(),
});

export const SceneBeatSchema = z.object({
  id: z.string().min(1),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  chapterTitle: z.string().min(1).max(48),
  archetype: z.enum(VISUAL_ARCHETYPES),
  headline: z.string().min(1).max(64),
  subline: z.string().max(120).optional(),
  narration: z.string().min(1).max(450),
  sfx: z.array(SfxEventSchema).max(4).default([]),
  data: BeatDataSchema.default({}),
});

export const EducationMetaSchema = z.object({
  gradeLevel: z.string().max(40).optional(),
  subject: z.string().max(40).optional(),
  unitTag: z.string().max(48).optional(),
  learningObjectives: z.array(z.string().max(100)).max(5).optional(),
  keyTerms: z
    .array(
      z.object({
        term: z.string().min(1).max(48),
        definition: z.string().min(1).max(160),
      })
    )
    .max(8)
    .optional(),
});

export const BrandKitSchema = z.object({
  watermarkText: z.string().max(40).optional(),
  watermarkPos: z.enum(["top-right", "bottom-right", "bottom-left"]).default("bottom-right"),
  accentOverride: z.string().max(16).optional(),
  outroCta: z.string().max(64).optional(),
});

export const ExplainerStoryboardSchema = z.object({
  title: z.string().min(1).max(90),
  lang: z.enum(["ko", "en", "ja"]).default("ko"),
  styleId: z.string().min(1),
  aspect: z.enum(["16:9", "9:16"]).default("16:9"),
  totalDurationSec: z.number().min(6).max(240),
  bgm: z.enum(BGM_PRESETS).default("editorial_pulse"),
  captionStyle: z.enum(CAPTION_STYLES).optional(),
  captionHighlight: z.boolean().optional(),
  dialogueMode: z.boolean().optional(),
  education: EducationMetaSchema.optional(),
  brandKit: BrandKitSchema.optional(),
  beats: z.array(SceneBeatSchema).min(2).max(12),
});

export type SceneBeat = z.infer<typeof SceneBeatSchema>;
export type BeatData = z.infer<typeof BeatDataSchema>;
export type VisualItem = z.infer<typeof VisualItemSchema>;
export type MapPoint = z.infer<typeof MapPointSchema>;
export type MathFunctionSpec = z.infer<typeof MathFunctionSpecSchema>;
export type EducationMeta = z.infer<typeof EducationMetaSchema>;
export type BrandKit = z.infer<typeof BrandKitSchema>;
export type ExplainerStoryboard = z.infer<typeof ExplainerStoryboardSchema>;

/**
 * Normalizes beat timestamps so there are zero gaps or overlaps
 * and totalDurationSec always equals the last beat's endSec.
 */
export function normalizeStoryboardTiming(raw: ExplainerStoryboard): ExplainerStoryboard {
  let cursor = 0;
  const beats = raw.beats.map((b, idx) => {
    const rawDur = b.endSec - b.startSec;
    const duration = Number.isFinite(rawDur) ? Math.max(2.5, Math.min(18, rawDur)) : 5.0;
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
 * Re-aligns beat durations to match actual measured TTS/mic audio clip durations.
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

export const BEAT_JSON_SCHEMA = {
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
        quizOptions: { type: "array", items: { type: "string" } },
        quizAnswerIndex: { type: "integer" },
        quizExplanation: { type: "string" },
        formulaExpression: { type: "string" },
        mapPoints: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["label", "lon", "lat"],
            properties: {
              label: { type: "string" },
              lon: { type: "number" },
              lat: { type: "number" },
              highlight: { type: "boolean" },
            },
          },
        },
        codeTitle: { type: "string" },
        codeLines: { type: "array", items: { type: "string" } },
        highlightLines: { type: "array", items: { type: "integer" } },
        speakerA: { type: "string" },
        speakerB: { type: "string" },
        questionText: { type: "string" },
        answerText: { type: "string" },
        overlapTitle: { type: "string" },
        overlapPoints: { type: "array", items: { type: "string" } },
        mathFunctions: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["label", "kind", "a", "b", "c"],
            properties: {
              label: { type: "string" },
              kind: { type: "string", enum: ["linear", "quadratic", "cubic", "sine", "exponential", "inverse"] },
              a: { type: "number" },
              b: { type: "number" },
              c: { type: "number" },
              highlight: { type: "boolean" },
            },
          },
        },
        mathHighlightLabel: { type: "string" },
        mathHighlightX: { type: "number" },
        mathHighlightY: { type: "number" },
      },
    },
  },
} as const;

/**
 * JSON Schema passed to Gemini Interactions API response_format.
 */
export const STORYBOARD_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "lang", "styleId", "aspect", "totalDurationSec", "bgm", "education", "beats"],
  properties: {
    title: { type: "string", description: "Short compelling film title" },
    lang: { type: "string", enum: ["ko", "en", "ja"] },
    styleId: { type: "string" },
    aspect: { type: "string", enum: ["16:9", "9:16"] },
    totalDurationSec: { type: "number" },
    bgm: { type: "string", enum: [...BGM_PRESETS] },
    education: {
      type: "object",
      additionalProperties: false,
      required: ["learningObjectives", "keyTerms"],
      properties: {
        gradeLevel: { type: "string" },
        subject: { type: "string" },
        unitTag: { type: "string" },
        learningObjectives: { type: "array", items: { type: "string" } },
        keyTerms: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["term", "definition"],
            properties: {
              term: { type: "string" },
              definition: { type: "string" },
            },
          },
        },
      },
    },
    beats: {
      type: "array",
      minItems: 4,
      maxItems: 8,
      items: BEAT_JSON_SCHEMA,
    },
  },
} as const;
