import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  Volume2,
  Wand2,
  Code2,
  Layers,
  Loader2,
  ArrowUp,
  ArrowDown,
  Copy,
  Sparkles,
  BookOpen,
  Languages,
  ImagePlus,
  X,
  Music,
  ShieldAlert,
  Mic,
  Square,
} from "lucide-react";
import {
  ARCHETYPE_LABELS_KO,
  BGM_LABELS_KO,
  BGM_PRESETS,
  SFX_TYPES,
  VISUAL_ARCHETYPES,
  normalizeStoryboardTiming,
  type BgmPreset,
  type ExplainerStoryboard,
  type MathFunctionSpec,
  type SceneBeat,
  type SfxType,
  type VisualArchetype,
} from "../engine/sceneSchema";
import type { BeatAudioClip } from "../engine/geminiTts";
import { startBeatMicRecording, type ActiveMicSession } from "../engine/micRecorder";

interface StoryboardEditorProps {
  mode: "structured" | "custom-code";
  storyboard: ExplainerStoryboard;
  activeBeatId: string;
  voiceClips: Record<string, BeatAudioClip>;
  customHtml: string;
  stageErrors: string[];
  isRepairingCode: boolean;
  isTranslating: boolean;
  rewritingBeatId: string | null;
  onChangeStoryboard: (next: ExplainerStoryboard) => void;
  onChangeCustomHtml: (html: string) => void;
  onSeekToBeat: (beat: SceneBeat) => void;
  onRegenerateBeatAudio?: (beat: SceneBeat) => void;
  onRecordBeatAudio?: (beat: SceneBeat, clip: BeatAudioClip) => void;
  onRewriteBeatWithAi?: (beat: SceneBeat, instruction: string) => Promise<void>;
  onTranslateStoryboard?: (targetLang: "ko" | "en" | "ja") => void;
  onRepairCustomHtml?: (autoLoop?: boolean) => void;
}

const CITY_PRESETS = [
  { label: "서울", lon: 127.0, lat: 37.5 },
  { label: "도쿄", lon: 139.7, lat: 35.7 },
  { label: "베이징", lon: 116.4, lat: 39.9 },
  { label: "뉴욕", lon: -74.0, lat: 40.7 },
  { label: "샌프란시스코", lon: -122.4, lat: 37.8 },
  { label: "런던", lon: -0.1, lat: 51.5 },
  { label: "카이로", lon: 31.2, lat: 30.0 },
  { label: "시드니", lon: 151.2, lat: -33.9 },
];

export function StoryboardEditor({
  mode,
  storyboard,
  activeBeatId,
  voiceClips,
  customHtml,
  stageErrors,
  isRepairingCode,
  isTranslating,
  rewritingBeatId,
  onChangeStoryboard,
  onChangeCustomHtml,
  onSeekToBeat,
  onRegenerateBeatAudio,
  onRecordBeatAudio,
  onRewriteBeatWithAi,
  onTranslateStoryboard,
  onRepairCustomHtml,
}: StoryboardEditorProps) {
  const [expandedId, setExpandedId] = useState<string>(storyboard.beats[0]?.id || "");
  const [rightTab, setRightTab] = useState<"beats" | "lesson">("beats");
  const [aiPromptByBeat, setAiPromptByBeat] = useState<Record<string, string>>({});
  const [recordingBeatId, setRecordingBeatId] = useState<string | null>(null);
  const [micSession, setMicSession] = useState<ActiveMicSession | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  const handleToggleMicRecord = async (beat: SceneBeat) => {
    setMicError(null);
    if (recordingBeatId === beat.id && micSession) {
      try {
        const clip = await micSession.stop();
        setMicSession(null);
        setRecordingBeatId(null);
        onRecordBeatAudio?.(beat, clip);
      } catch (err) {
        setMicError((err as Error).message);
        setMicSession(null);
        setRecordingBeatId(null);
      }
      return;
    }
    if (micSession) {
      micSession.cancel();
      setMicSession(null);
    }
    try {
      const session = await startBeatMicRecording(beat.id);
      setMicSession(session);
      setRecordingBeatId(beat.id);
    } catch (err) {
      setMicError((err as Error).message);
    }
  };

  // Track B Enhanced Code Editor with line numbers & self-healing QA loop
  if (mode === "custom-code") {
    const lineCount = Math.max(1, customHtml.split("\n").length);
    return (
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-zinc-200">
            <Code2 className="h-4 w-4 text-violet-400" />
            Track B · 커스텀 코드
          </div>
          {onRepairCustomHtml && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isRepairingCode || !customHtml}
                onClick={() => onRepairCustomHtml(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-violet-500/45 bg-violet-500/18 px-2.5 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/28 disabled:opacity-50"
                title="런타임 에러 + 전 장면 Readcheck 검사 후 최대 2회 자동 자가 치유"
              >
                {isRepairingCode ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                자율 QA 치유
              </button>
            </div>
          )}
        </div>

        {stageErrors.length > 0 && (
          <div className="border-b border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-[11px] text-rose-200">
            <div className="flex items-center gap-1.5 font-bold text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" /> 감지된 런타임 오류 ({stageErrors.length})
            </div>
            <div className="font-mono-code mt-1 max-h-16 overflow-y-auto text-[10.5px] opacity-90">
              {stageErrors.slice(-3).map((e, i) => (
                <div key={i}>• {e}</div>
              ))}
            </div>
          </div>
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden p-2.5">
          <div className="flex h-full w-full overflow-hidden rounded-xl border border-zinc-800 bg-[#090B10]">
            <div className="font-mono-code select-none overflow-hidden border-r border-zinc-800/80 bg-[#0C0F16] px-2 py-3 text-right text-[10.5px] leading-[1.6] text-zinc-600">
              {Array.from({ length: Math.min(lineCount, 400) }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              value={customHtml}
              onChange={(e) => onChangeCustomHtml(e.target.value)}
              spellCheck={false}
              placeholder="Track B (커스텀 코드 모드)로 영상을 생성하면 이곳에 ExplainerStage HTML 소스가 표시됩니다."
              className="font-mono-code h-full flex-1 resize-none bg-transparent p-3 text-[11px] leading-[1.6] text-zinc-200 focus:outline-none"
            />
          </div>
        </div>
      </div>
    );
  }

  const updateBeat = (beatId: string, updater: (beat: SceneBeat) => SceneBeat) => {
    const nextBeats = storyboard.beats.map((b) => (b.id === beatId ? updater(b) : b));
    onChangeStoryboard(normalizeStoryboardTiming({ ...storyboard, beats: nextBeats }));
  };

  const moveBeat = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= storyboard.beats.length) return;
    const next = [...storyboard.beats];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChangeStoryboard(normalizeStoryboardTiming({ ...storyboard, beats: next }));
  };

  const duplicateBeat = (idx: number) => {
    const orig = storyboard.beats[idx];
    const copy: SceneBeat = {
      ...JSON.parse(JSON.stringify(orig)),
      id: `beat-${Date.now()}`,
      chapterTitle: `${orig.chapterTitle} (복사)`,
    };
    const next = [...storyboard.beats];
    next.splice(idx + 1, 0, copy);
    onChangeStoryboard(normalizeStoryboardTiming({ ...storyboard, beats: next }));
    setExpandedId(copy.id);
  };

  const addBeat = (presetArchetype: VisualArchetype = "step-cards") => {
    const idx = storyboard.beats.length + 1;
    const lastEnd = storyboard.beats[storyboard.beats.length - 1]?.endSec || 0;
    const newBeat: SceneBeat =
      presetArchetype === "quiz-check"
        ? {
            id: `beat-${Date.now()}`,
            startSec: lastEnd,
            endSec: lastEnd + 5.5,
            chapterTitle: `0${idx} · 형성평가 퀴즈`,
            archetype: "quiz-check",
            headline: "수업 확인 퀴즈: 핵심 원리는?",
            subline: "잠시 멈추고 3초 동안 정답을 생각해 보세요",
            narration: "잠시 화면을 멈추고 정답을 생각해 보세요. 정답은 B입니다!",
            sfx: [
              { offsetSec: 0.2, type: "radar_ping" },
              { offsetSec: 3.3, type: "chime" },
            ],
            data: {
              quizOptions: ["보기 A", "정답 보기 B", "보기 C"],
              quizAnswerIndex: 1,
              quizExplanation: "핵심 원리를 한 줄로 정리한 해설입니다.",
            },
          }
        : {
            id: `beat-${Date.now()}`,
            startSec: lastEnd,
            endSec: lastEnd + 4.5,
            chapterTitle: `0${idx} · 새 장면`,
            archetype: presetArchetype,
            headline: "핵심 개념 제목",
            subline: "짧고 명확한 보조 설명을 입력하세요",
            narration: "이 장면에 어울리는 자연스러운 수업 나레이션 대본을 입력하세요.",
            sfx: [{ offsetSec: 0.2, type: "whoosh" }],
            data: {
              items: [
                { label: "포인트 1", detail: "설명 1" },
                { label: "포인트 2", detail: "설명 2", highlight: true },
              ],
            },
          };
    onChangeStoryboard(normalizeStoryboardTiming({ ...storyboard, beats: [...storyboard.beats, newBeat] }));
    setExpandedId(newBeat.id);
  };

  const deleteBeat = (beatId: string) => {
    if (storyboard.beats.length <= 2) return;
    const next = storyboard.beats.filter((b) => b.id !== beatId);
    onChangeStoryboard(normalizeStoryboardTiming({ ...storyboard, beats: next }));
  };

  const handleUploadBeatImage = (beatId: string, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateBeat(beatId, (b) => ({
          ...b,
          data: { ...b.data, imageDataUrl: reader.result as string },
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Top Tabs Header */}
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2.5">
        <div className="inline-flex rounded-lg border border-zinc-800 bg-[#090B10] p-0.5">
          <button
            type="button"
            onClick={() => setRightTab("beats")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
              rightTab === "beats" ? "bg-zinc-800 text-sky-300" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Layers className="h-3 w-3" /> 장면 ({storyboard.beats.length})
          </button>
          <button
            type="button"
            onClick={() => setRightTab("lesson")}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
              rightTab === "lesson" ? "bg-zinc-800 text-emerald-300" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <BookOpen className="h-3 w-3" /> 교안·오디오·번역
          </button>
        </div>

        {rightTab === "beats" && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => addBeat("quiz-check")}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
              title="형성평가 퀴즈 장면 바로 추가"
            >
              + 퀴즈
            </button>
            <button
              type="button"
              onClick={() => addBeat("step-cards")}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2 py-1 text-[10.5px] font-semibold text-zinc-200 hover:bg-zinc-700"
            >
              <Plus className="h-3 w-3" /> 장면
            </button>
          </div>
        )}
      </div>

      {/* Tab 2: Lesson Guide, Brand Kit, BGM & Multilingual Dubbing */}
      {rightTab === "lesson" ? (
        <div className="flex-1 space-y-4 overflow-y-auto p-3.5 text-xs">
          {/* BGM Preset */}
          <div className="rounded-xl border border-zinc-800 bg-[#10131C] p-3">
            <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-zinc-200">
              <Music className="h-3.5 w-3.5 text-sky-400" /> 배경음악 (BGM) 프리셋
            </label>
            <select
              value={storyboard.bgm}
              onChange={(e) => onChangeStoryboard({ ...storyboard, bgm: e.target.value as BgmPreset })}
              className="w-full rounded-lg border border-zinc-700 bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            >
              {BGM_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {BGM_LABELS_KO[p]}
                </option>
              ))}
            </select>
          </div>

          {/* Multilingual One-Click Translation & Dubbing */}
          {onTranslateStoryboard && (
            <div className="rounded-xl border border-zinc-800 bg-[#10131C] p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-zinc-200">
                <Languages className="h-3.5 w-3.5 text-indigo-400" /> 다국어 원클릭 번역 & 더빙
              </div>
              <p className="mb-2 text-[11px] text-zinc-400">
                현재 영상 구조와 시각 데이터를 유지한 채 다른 언어로 번역하고 TTS를 재합성합니다.
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "ko", label: "한국어" },
                    { id: "en", label: "English" },
                    { id: "ja", label: "日本語" },
                  ] as const
                ).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    disabled={isTranslating || storyboard.lang === l.id}
                    onClick={() => onTranslateStoryboard(l.id)}
                    className={`rounded-lg border py-1.5 text-[11px] font-bold transition ${
                      storyboard.lang === l.id
                        ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                        : "border-zinc-700 bg-[#090B10] text-zinc-300 hover:border-indigo-400 hover:text-indigo-200 disabled:opacity-45"
                    }`}
                  >
                    {isTranslating ? "..." : l.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Classroom Brand Kit / Watermark + Unit Tag + Caption Focus */}
          <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-[#10131C] p-3">
            <div className="text-[11px] font-bold text-zinc-200">교실 · 단원 · 브랜드 키트</div>
            <div>
              <label className="mb-1 block text-[10.5px] text-zinc-400">단원 / 시리즈 태그 (보관함 필터용)</label>
              <input
                type="text"
                value={storyboard.education?.unitTag || ""}
                onChange={(e) =>
                  onChangeStoryboard({
                    ...storyboard,
                    education: { ...storyboard.education, unitTag: e.target.value },
                  })
                }
                placeholder="예: 중2 과학 · 4단원 광합성"
                className="w-full rounded-lg border border-zinc-700 bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-[#090B10] px-2.5 py-1.5 text-[11px] text-zinc-200">
              <span>읽기 집중 자막 진행선 표시</span>
              <input
                type="checkbox"
                checked={storyboard.captionHighlight !== false}
                onChange={(e) =>
                  onChangeStoryboard({ ...storyboard, captionHighlight: e.target.checked })
                }
                className="accent-sky-400"
              />
            </label>
            <div>
              <label className="mb-1 block text-[10.5px] text-zinc-400">워터마크 / 학교·수업명</label>
              <input
                type="text"
                value={storyboard.brandKit?.watermarkText || ""}
                onChange={(e) =>
                  onChangeStoryboard({
                    ...storyboard,
                    brandKit: {
                      watermarkPos: storyboard.brandKit?.watermarkPos || "bottom-right",
                      ...storyboard.brandKit,
                      watermarkText: e.target.value,
                    },
                  })
                }
                placeholder="예: 2학년 3반 과학 · 김선생님"
                className="w-full rounded-lg border border-zinc-700 bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10.5px] text-zinc-400">워터마크 위치</label>
                <select
                  value={storyboard.brandKit?.watermarkPos || "bottom-right"}
                  onChange={(e) =>
                    onChangeStoryboard({
                      ...storyboard,
                      brandKit: {
                        ...storyboard.brandKit,
                        watermarkPos: e.target.value as "top-right" | "bottom-right" | "bottom-left",
                      },
                    })
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-[#090B10] px-2 py-1.5 text-xs text-zinc-200"
                >
                  <option value="bottom-right">우측 하단</option>
                  <option value="bottom-left">좌측 하단</option>
                  <option value="top-right">우측 상단</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] text-zinc-400">포인트 컬러 커스텀</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={storyboard.brandKit?.accentOverride || "#38BDF8"}
                    onChange={(e) =>
                      onChangeStoryboard({
                        ...storyboard,
                        brandKit: {
                          watermarkPos: storyboard.brandKit?.watermarkPos || "bottom-right",
                          ...storyboard.brandKit,
                          accentOverride: e.target.value,
                        },
                      })
                    }
                    className="h-7 w-9 cursor-pointer rounded border border-zinc-700 bg-transparent"
                  />
                  {storyboard.brandKit?.accentOverride && (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeStoryboard({
                          ...storyboard,
                          brandKit: {
                            watermarkPos: storyboard.brandKit?.watermarkPos || "bottom-right",
                            ...storyboard.brandKit,
                            accentOverride: undefined,
                          },
                        })
                      }
                      className="text-[10.5px] text-zinc-400 hover:text-zinc-200"
                    >
                      초기화
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Learning Objectives */}
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-[#10131C] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-300">학습 목표 (수업 교안 자동 포함)</span>
              <button
                type="button"
                onClick={() =>
                  onChangeStoryboard({
                    ...storyboard,
                    education: {
                      ...storyboard.education,
                      learningObjectives: [...(storyboard.education?.learningObjectives || []), "새 학습 목표"],
                    },
                  })
                }
                className="text-[10.5px] font-semibold text-sky-400 hover:underline"
              >
                + 추가
              </button>
            </div>
            {(storyboard.education?.learningObjectives || []).map((obj, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={obj}
                  onChange={(e) => {
                    const next = [...(storyboard.education?.learningObjectives || [])];
                    next[idx] = e.target.value;
                    onChangeStoryboard({
                      ...storyboard,
                      education: { ...storyboard.education, learningObjectives: next },
                    });
                  }}
                  className="flex-1 rounded-lg border border-zinc-700 bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = (storyboard.education?.learningObjectives || []).filter((_, i) => i !== idx);
                    onChangeStoryboard({
                      ...storyboard,
                      education: { ...storyboard.education, learningObjectives: next },
                    });
                  }}
                  className="text-zinc-500 hover:text-rose-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Key Terms Glossary */}
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-[#10131C] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-sky-300">핵심 개념 용어 사전</span>
              <button
                type="button"
                onClick={() =>
                  onChangeStoryboard({
                    ...storyboard,
                    education: {
                      ...storyboard.education,
                      keyTerms: [...(storyboard.education?.keyTerms || []), { term: "새 용어", definition: "간단한 정의" }],
                    },
                  })
                }
                className="text-[10.5px] font-semibold text-sky-400 hover:underline"
              >
                + 추가
              </button>
            </div>
            {(storyboard.education?.keyTerms || []).map((kt, idx) => (
              <div key={idx} className="space-y-1 rounded-lg border border-zinc-800 bg-[#090B10] p-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={kt.term}
                    onChange={(e) => {
                      const next = [...(storyboard.education?.keyTerms || [])];
                      next[idx] = { ...kt, term: e.target.value };
                      onChangeStoryboard({
                        ...storyboard,
                        education: { ...storyboard.education, keyTerms: next },
                      });
                    }}
                    className="flex-1 bg-transparent text-xs font-bold text-sky-300 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = (storyboard.education?.keyTerms || []).filter((_, i) => i !== idx);
                      onChangeStoryboard({
                        ...storyboard,
                        education: { ...storyboard.education, keyTerms: next },
                      });
                    }}
                    className="text-zinc-500 hover:text-rose-400"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  value={kt.definition}
                  onChange={(e) => {
                    const next = [...(storyboard.education?.keyTerms || [])];
                    next[idx] = { ...kt, definition: e.target.value };
                    onChangeStoryboard({
                      ...storyboard,
                      education: { ...storyboard.education, keyTerms: next },
                    });
                  }}
                  className="w-full bg-transparent text-[11px] text-zinc-300 focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Tab 1: Full-Data Beat Editor */
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
          {storyboard.beats.map((beat, idx) => {
            const isOpen = expandedId === beat.id;
            const isActive = activeBeatId === beat.id;
            const dur = Number((beat.endSec - beat.startSec).toFixed(1));
            const hasVoice = Boolean(voiceClips[beat.id]);
            const isRewriting = rewritingBeatId === beat.id;
            const usesItems =
              beat.archetype === "scale-comparison" ||
              beat.archetype === "concept-flow" ||
              beat.archetype === "orbit-metaphor" ||
              beat.archetype === "timeline-chronicle" ||
              beat.archetype === "step-cards" ||
              beat.archetype === "formula-breakdown" ||
              beat.archetype === "donut-breakdown" ||
              beat.archetype === "process-cycle";
            const usesValue = beat.archetype === "scale-comparison" || beat.archetype === "donut-breakdown";

            return (
              <div
                key={beat.id}
                className={`rounded-xl border transition ${
                  isActive ? "border-sky-500/60 bg-[#131926]" : "border-zinc-800/90 bg-[#10131C]"
                }`}
              >
                {/* Card Header */}
                <div className="flex items-center gap-1.5 px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedId(isOpen ? "" : beat.id);
                      onSeekToBeat(beat);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    )}
                    <span className="font-mono-code shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-zinc-100">{beat.headline}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-500">
                        <span>{ARCHETYPE_LABELS_KO[beat.archetype]?.name || beat.archetype}</span>
                        <span>·</span>
                        <span className="font-mono-code">{dur}s</span>
                        {hasVoice && <span className="text-emerald-400">● TTS</span>}
                      </div>
                    </div>
                  </button>

                  {/* Reorder / Duplicate / Delete */}
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveBeat(idx, -1)}
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-25"
                      title="위로 이동"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === storyboard.beats.length - 1}
                      onClick={() => moveBeat(idx, 1)}
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-25"
                      title="아래로 이동"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateBeat(idx)}
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                      title="장면 복제"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    {storyboard.beats.length > 2 && (
                      <button
                        type="button"
                        onClick={() => deleteBeat(beat.id)}
                        className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                        title="장면 삭제"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Editor Body */}
                {isOpen && (
                  <div className="space-y-3 border-t border-zinc-800/80 px-3 py-3">
                    {/* Beat-Level AI Copilot */}
                    {onRewriteBeatWithAi && (
                      <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/8 p-2">
                        <div className="mb-1 flex items-center gap-1 text-[10.5px] font-bold text-indigo-300">
                          <Sparkles className="h-3 w-3" /> 이 장면만 AI로 재연출
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={aiPromptByBeat[beat.id] || ""}
                            onChange={(e) =>
                              setAiPromptByBeat((prev) => ({ ...prev, [beat.id]: e.target.value }))
                            }
                            placeholder="예: 중학생 쉬운 비유로 바꿔줘 / 퀴즈로 변경"
                            className="flex-1 rounded-md border border-zinc-700/80 bg-[#090B10] px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isRewriting || !(aiPromptByBeat[beat.id] || "").trim()}
                            onClick={async () => {
                              const prompt = (aiPromptByBeat[beat.id] || "").trim();
                              if (!prompt) return;
                              await onRewriteBeatWithAi(beat, prompt);
                              setAiPromptByBeat((prev) => ({ ...prev, [beat.id]: "" }));
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-400 disabled:opacity-45"
                          >
                            {isRewriting ? <Loader2 className="h-3 w-3 animate-spin" /> : "적용"}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Archetype & Duration */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-2">
                        <label className="mb-1 block text-[10.5px] font-semibold text-zinc-400">시각 아키타입 (18종)</label>
                        <select
                          value={beat.archetype}
                          onChange={(e) =>
                            updateBeat(beat.id, (b) => ({ ...b, archetype: e.target.value as VisualArchetype }))
                          }
                          className="w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                        >
                          {VISUAL_ARCHETYPES.map((arch) => (
                            <option key={arch} value={arch}>
                              {ARCHETYPE_LABELS_KO[arch].eduTag ? `[${ARCHETYPE_LABELS_KO[arch].eduTag}] ` : ""}
                              {ARCHETYPE_LABELS_KO[arch].name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-zinc-400">길이 (초)</label>
                        <input
                          type="number"
                          min={2.5}
                          max={18}
                          step={0.5}
                          value={dur}
                          onChange={(e) => {
                            const nextDur = Math.max(2.5, Math.min(18, Number(e.target.value) || 4));
                            updateBeat(beat.id, (b) => ({ ...b, endSec: b.startSec + nextDur }));
                          }}
                          className="font-mono-code w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Chapter / Headline / Subline */}
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={beat.chapterTitle}
                        onChange={(e) => updateBeat(beat.id, (b) => ({ ...b, chapterTitle: e.target.value }))}
                        placeholder="챕터 라벨"
                        className="w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2.5 py-1.5 text-[11.5px] text-sky-300 focus:border-sky-500 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={beat.headline}
                        onChange={(e) => updateBeat(beat.id, (b) => ({ ...b, headline: e.target.value }))}
                        placeholder="화면 핵심 헤드라인"
                        className="w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2.5 py-1.5 text-xs font-bold text-zinc-100 focus:border-sky-500 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={beat.subline || ""}
                        onChange={(e) => updateBeat(beat.id, (b) => ({ ...b, subline: e.target.value }))}
                        placeholder="보조 설명 (1줄)"
                        className="w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2.5 py-1.5 text-[11.5px] text-zinc-200 focus:border-sky-500 focus:outline-none"
                      />
                    </div>

                    {/* Archetype-specific Full Data Editors */}
                    {(beat.archetype === "paradox-hook" ||
                      beat.archetype === "data-curve" ||
                      beat.archetype === "orbit-metaphor" ||
                      beat.archetype === "donut-breakdown" ||
                      beat.archetype === "process-cycle" ||
                      beat.archetype === "quote-verdict") && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold text-zinc-400">핵심 수치 / 심볼</label>
                          <input
                            type="text"
                            value={beat.data?.metricPrimary || ""}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: { ...b.data, metricPrimary: e.target.value },
                              }))
                            }
                            placeholder="예: 99%, |Ψ⟩"
                            className="font-mono-code w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2 py-1 text-xs text-sky-300"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold text-zinc-400">배지 / 보조 수치</label>
                          <input
                            type="text"
                            value={beat.data?.badgeText || beat.data?.metricSecondary || ""}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: { ...b.data, badgeText: e.target.value, metricSecondary: e.target.value },
                              }))
                            }
                            placeholder="예: CORE CONCEPT"
                            className="w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2 py-1 text-xs text-zinc-200"
                          />
                        </div>
                      </div>
                    )}

                    {/* Formula Breakdown Editor */}
                    {beat.archetype === "formula-breakdown" && (
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-amber-300">핵심 공식 / 반응식</label>
                        <input
                          type="text"
                          value={beat.data?.formulaExpression || ""}
                          onChange={(e) =>
                            updateBeat(beat.id, (b) => ({
                              ...b,
                              data: { ...b.data, formulaExpression: e.target.value },
                            }))
                          }
                          placeholder="예: 6CO₂ + 6H₂O + 빛 → C₆H₁₂O₆ + 6O₂"
                          className="font-mono-code w-full rounded-lg border border-amber-500/40 bg-[#090B10] px-2.5 py-1.5 text-xs font-bold text-amber-200"
                        />
                      </div>
                    )}

                    {/* Items List Editor (Scale / Flow / Orbit / Timeline / Cards / Formula / Donut) */}
                    {usesItems && (
                      <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-[#0A0C12] p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold text-zinc-300">시각 항목 데이터</span>
                          {(beat.data?.items?.length || 0) < 5 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateBeat(beat.id, (b) => ({
                                  ...b,
                                  data: {
                                    ...b.data,
                                    items: [
                                      ...(b.data?.items || []),
                                      { label: "새 항목", value: 50, detail: "설명" },
                                    ],
                                  },
                                }))
                              }
                              className="text-[10.5px] font-semibold text-sky-400 hover:underline"
                            >
                              + 항목 추가
                            </button>
                          )}
                        </div>
                        {(beat.data?.items || []).map((it, itemIdx) => (
                          <div key={itemIdx} className="space-y-1 rounded-md border border-zinc-800/90 bg-[#111520] p-2">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={it.label}
                                onChange={(e) => {
                                  const items = [...(beat.data?.items || [])];
                                  items[itemIdx] = { ...it, label: e.target.value };
                                  updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, items } }));
                                }}
                                placeholder="라벨"
                                className="min-w-0 flex-1 rounded border border-zinc-700 bg-[#090B10] px-2 py-1 text-[11px] font-semibold text-zinc-100"
                              />
                              {usesValue && (
                                <input
                                  type="number"
                                  value={it.value ?? 50}
                                  onChange={(e) => {
                                    const items = [...(beat.data?.items || [])];
                                    items[itemIdx] = { ...it, value: Number(e.target.value) || 0 };
                                    updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, items } }));
                                  }}
                                  className="font-mono-code w-16 rounded border border-zinc-700 bg-[#090B10] px-1.5 py-1 text-[11px] text-sky-300"
                                  title="수치"
                                />
                              )}
                              <label className="flex items-center gap-1 text-[10px] text-amber-300" title="강조">
                                <input
                                  type="checkbox"
                                  checked={Boolean(it.highlight)}
                                  onChange={(e) => {
                                    const items = [...(beat.data?.items || [])];
                                    items[itemIdx] = { ...it, highlight: e.target.checked };
                                    updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, items } }));
                                  }}
                                  className="accent-amber-400"
                                />
                                강조
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  const items = (beat.data?.items || []).filter((_, i) => i !== itemIdx);
                                  updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, items } }));
                                }}
                                className="text-zinc-500 hover:text-rose-400"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                            <input
                              type="text"
                              value={it.detail || ""}
                              onChange={(e) => {
                                const items = [...(beat.data?.items || [])];
                                items[itemIdx] = { ...it, detail: e.target.value };
                                updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, items } }));
                              }}
                              placeholder="세부 설명 또는 단위 (예: 18.9억 원)"
                              className="w-full rounded border border-zinc-800 bg-[#090B10] px-2 py-1 text-[10.5px] text-zinc-300"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Split Contrast Editor */}
                    {beat.archetype === "split-contrast" && (
                      <div className="grid grid-cols-2 gap-2 rounded-lg border border-zinc-800 bg-[#0A0C12] p-2.5">
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={beat.data?.leftTitle || ""}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: { ...b.data, leftTitle: e.target.value },
                              }))
                            }
                            placeholder="왼쪽 제목 (오개념)"
                            className="w-full rounded border border-zinc-700 bg-[#090B10] px-2 py-1 text-[11px] font-bold text-zinc-300"
                          />
                          <textarea
                            rows={3}
                            value={(beat.data?.leftPoints || []).join("\n")}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: {
                                  ...b.data,
                                  leftPoints: e.target.value
                                    .split("\n")
                                    .map((s) => s.trim())
                                    .filter(Boolean)
                                    .slice(0, 4),
                                },
                              }))
                            }
                            placeholder="줄바꿈으로 항목 구분"
                            className="w-full resize-none rounded border border-zinc-800 bg-[#090B10] p-1.5 text-[10.5px] text-zinc-300"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={beat.data?.rightTitle || ""}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: { ...b.data, rightTitle: e.target.value },
                              }))
                            }
                            placeholder="오른쪽 제목 (원리)"
                            className="w-full rounded border border-sky-500/40 bg-[#090B10] px-2 py-1 text-[11px] font-bold text-sky-300"
                          />
                          <textarea
                            rows={3}
                            value={(beat.data?.rightPoints || []).join("\n")}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: {
                                  ...b.data,
                                  rightPoints: e.target.value
                                    .split("\n")
                                    .map((s) => s.trim())
                                    .filter(Boolean)
                                    .slice(0, 4),
                                },
                              }))
                            }
                            placeholder="줄바꿈으로 항목 구분"
                            className="w-full resize-none rounded border border-zinc-800 bg-[#090B10] p-1.5 text-[10.5px] text-zinc-200"
                          />
                        </div>
                      </div>
                    )}

                    {/* Data Curve Points Editor */}
                    {beat.archetype === "data-curve" && (
                      <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-[#0A0C12] p-2.5">
                        <label className="block text-[10.5px] font-bold text-zinc-300">
                          데이터 곡선 좌표 (쉼표 구분 숫자)
                        </label>
                        <input
                          type="text"
                          value={(beat.data?.curvePoints || [10, 20, 35, 60, 100]).join(", ")}
                          onChange={(e) => {
                            const nums = e.target.value
                              .split(/[,\s]+/)
                              .map((s) => Number(s))
                              .filter((n) => Number.isFinite(n));
                            if (nums.length >= 2) {
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: { ...b.data, curvePoints: nums.slice(0, 16) },
                              }));
                            }
                          }}
                          className="font-mono-code w-full rounded border border-zinc-700 bg-[#090B10] px-2 py-1 text-[11px] text-sky-300"
                        />
                      </div>
                    )}

                    {/* Quiz Check Editor */}
                    {beat.archetype === "quiz-check" && (
                      <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/6 p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold text-emerald-300">형성평가 퀴즈 보기 & 정답</span>
                          {(beat.data?.quizOptions?.length || 0) < 4 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateBeat(beat.id, (b) => ({
                                  ...b,
                                  data: {
                                    ...b.data,
                                    quizOptions: [...(b.data?.quizOptions || []), "새 보기"],
                                  },
                                }))
                              }
                              className="text-[10.5px] font-semibold text-emerald-300 hover:underline"
                            >
                              + 보기
                            </button>
                          )}
                        </div>
                        {(beat.data?.quizOptions || []).map((opt, oi) => (
                          <div key={oi} className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              name={`quiz-ans-${beat.id}`}
                              checked={(beat.data?.quizAnswerIndex ?? 0) === oi}
                              onChange={() =>
                                updateBeat(beat.id, (b) => ({
                                  ...b,
                                  data: { ...b.data, quizAnswerIndex: oi },
                                }))
                              }
                              className="accent-emerald-400"
                              title="정답 선택"
                            />
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) => {
                                const opts = [...(beat.data?.quizOptions || [])];
                                opts[oi] = e.target.value;
                                updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, quizOptions: opts } }));
                              }}
                              className="flex-1 rounded border border-zinc-700 bg-[#090B10] px-2 py-1 text-[11px] text-zinc-100"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const opts = (beat.data?.quizOptions || []).filter((_, i) => i !== oi);
                                updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, quizOptions: opts } }));
                              }}
                              className="text-zinc-500 hover:text-rose-400"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        <input
                          type="text"
                          value={beat.data?.quizExplanation || ""}
                          onChange={(e) =>
                            updateBeat(beat.id, (b) => ({
                              ...b,
                              data: { ...b.data, quizExplanation: e.target.value },
                            }))
                          }
                          placeholder="정답 공개 시 표시할 1줄 해설"
                          className="w-full rounded border border-zinc-700 bg-[#090B10] px-2 py-1 text-[11px] text-emerald-200"
                        />
                      </div>
                    )}

                    {/* World Map Points Editor */}
                    {beat.archetype === "world-map-route" && (
                      <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-[#0A0C12] p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold text-zinc-300">지도 경로 거점 (경도/위도)</span>
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              const city = CITY_PRESETS.find((c) => c.label === e.target.value);
                              if (!city) return;
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: {
                                  ...b.data,
                                  mapPoints: [...(b.data?.mapPoints || []), { ...city, highlight: true }].slice(0, 5),
                                },
                              }));
                              e.target.value = "";
                            }}
                            className="rounded border border-zinc-700 bg-[#090B10] px-1.5 py-0.5 text-[10px] text-sky-300"
                          >
                            <option value="">+ 도시 추가</option>
                            {CITY_PRESETS.map((c) => (
                              <option key={c.label} value={c.label}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        {(beat.data?.mapPoints || []).map((pt, pi) => (
                          <div key={pi} className="flex items-center gap-1">
                            <input
                              type="text"
                              value={pt.label}
                              onChange={(e) => {
                                const pts = [...(beat.data?.mapPoints || [])];
                                pts[pi] = { ...pt, label: e.target.value };
                                updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mapPoints: pts } }));
                              }}
                              className="min-w-0 flex-1 rounded border border-zinc-700 bg-[#090B10] px-1.5 py-0.5 text-[11px] text-zinc-100"
                            />
                            <input
                              type="number"
                              value={pt.lon}
                              onChange={(e) => {
                                const pts = [...(beat.data?.mapPoints || [])];
                                pts[pi] = { ...pt, lon: Number(e.target.value) || 0 };
                                updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mapPoints: pts } }));
                              }}
                              className="font-mono-code w-14 rounded border border-zinc-700 bg-[#090B10] px-1 py-0.5 text-[10px] text-zinc-300"
                              title="경도"
                            />
                            <input
                              type="number"
                              value={pt.lat}
                              onChange={(e) => {
                                const pts = [...(beat.data?.mapPoints || [])];
                                pts[pi] = { ...pt, lat: Number(e.target.value) || 0 };
                                updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mapPoints: pts } }));
                              }}
                              className="font-mono-code w-14 rounded border border-zinc-700 bg-[#090B10] px-1 py-0.5 text-[10px] text-zinc-300"
                              title="위도"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const pts = (beat.data?.mapPoints || []).filter((_, i) => i !== pi);
                                updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mapPoints: pts } }));
                              }}
                              className="text-zinc-500 hover:text-rose-400"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Code Terminal Editor */}
                    {beat.archetype === "code-terminal-diff" && (
                      <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-[#0A0C12] p-2.5">
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={beat.data?.codeTitle || ""}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, codeTitle: e.target.value } }))
                            }
                            placeholder="창 제목 (예: lesson.py)"
                            className="font-mono-code flex-1 rounded border border-zinc-700 bg-[#090B10] px-2 py-1 text-[11px] text-zinc-200"
                          />
                          <input
                            type="text"
                            value={(beat.data?.highlightLines || []).join(",")}
                            onChange={(e) => {
                              const nums = e.target.value
                                .split(/[,\s]+/)
                                .map((s) => parseInt(s, 10))
                                .filter((n) => n >= 1 && n <= 9);
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, highlightLines: nums } }));
                            }}
                            placeholder="강조줄 (2,4)"
                            className="font-mono-code w-24 rounded border border-zinc-700 bg-[#090B10] px-2 py-1 text-[11px] text-sky-300"
                          />
                        </div>
                        <textarea
                          rows={4}
                          value={(beat.data?.codeLines || []).join("\n")}
                          onChange={(e) =>
                            updateBeat(beat.id, (b) => ({
                              ...b,
                              data: { ...b.data, codeLines: e.target.value.split("\n").slice(0, 9) },
                            }))
                          }
                          placeholder="코드 또는 터미널 줄 입력 (+ 녹색, - 빨강 강조)"
                          className="font-mono-code w-full resize-none rounded border border-zinc-800 bg-[#090B10] p-2 text-[10.5px] text-zinc-200"
                        />
                      </div>
                    )}

                    {/* Optional Custom Image Upload for Orbit Metaphor */}
                    {beat.archetype === "orbit-metaphor" && (
                      <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0A0C12] px-2.5 py-1.5">
                        <span className="text-[10.5px] text-zinc-400">
                          {beat.data?.imageDataUrl ? "사용자 이미지 삽입됨" : "도표·사진 이미지 삽입 (선택)"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {beat.data?.imageDataUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                updateBeat(beat.id, (b) => ({
                                  ...b,
                                  data: { ...b.data, imageDataUrl: undefined },
                                }))
                              }
                              className="text-[10.5px] text-rose-400 hover:underline"
                            >
                              제거
                            </button>
                          )}
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded bg-zinc-800 px-2 py-1 text-[10.5px] font-semibold text-zinc-200 hover:bg-zinc-700">
                            <ImagePlus className="h-3 w-3" /> 이미지
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadBeatImage(beat.id, f);
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {/* Beat SFX Editor */}
                    <div className="space-y-1 rounded-lg border border-zinc-800/80 bg-[#0A0C12] p-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-zinc-400">효과음 (SFX) 큐</span>
                        {beat.sfx.length < 4 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                sfx: [...b.sfx, { offsetSec: 0.3, type: "pop" }],
                              }))
                            }
                            className="text-[10px] font-semibold text-sky-400 hover:underline"
                          >
                            + SFX
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {beat.sfx.map((ev, si) => (
                          <div key={si} className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-[#121622] px-1.5 py-0.5">
                            <select
                              value={ev.type}
                              onChange={(e) => {
                                const nextSfx = [...beat.sfx];
                                nextSfx[si] = { ...ev, type: e.target.value as SfxType };
                                updateBeat(beat.id, (b) => ({ ...b, sfx: nextSfx }));
                              }}
                              className="bg-transparent text-[10px] text-zinc-200 focus:outline-none"
                            >
                              {SFX_TYPES.map((st) => (
                                <option key={st} value={st} className="bg-zinc-900">
                                  {st}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={0.05}
                              max={dur}
                              step={0.1}
                              value={ev.offsetSec}
                              onChange={(e) => {
                                const nextSfx = [...beat.sfx];
                                nextSfx[si] = { ...ev, offsetSec: Number(e.target.value) || 0.2 };
                                updateBeat(beat.id, (b) => ({ ...b, sfx: nextSfx }));
                              }}
                              className="font-mono-code w-11 bg-transparent text-[10px] text-sky-300 focus:outline-none"
                            />
                            <span className="text-[9.5px] text-zinc-500">s</span>
                            <button
                              type="button"
                              onClick={() =>
                                updateBeat(beat.id, (b) => ({
                                  ...b,
                                  sfx: b.sfx.filter((_, i) => i !== si),
                                }))
                              }
                              className="text-zinc-500 hover:text-rose-400"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Character Q&A Dialogue Editor */}
                    {beat.archetype === "character-dialogue" && (
                      <div className="space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/8 p-2.5">
                        <div className="text-[10.5px] font-bold text-sky-300">캐릭터 Q&A 대화 (2인 화자 TTS 지원)</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={beat.data?.speakerA || "호기심 학생"}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, speakerA: e.target.value } }))
                            }
                            placeholder="화자 A (질문자)"
                            className="rounded border border-zinc-700 bg-[#090B10] px-2 py-1 text-[11px] text-zinc-200"
                          />
                          <input
                            type="text"
                            value={beat.data?.speakerB || "선생님"}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, speakerB: e.target.value } }))
                            }
                            placeholder="화자 B (해설자)"
                            className="rounded border border-zinc-700 bg-[#090B10] px-2 py-1 text-[11px] text-sky-300"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={beat.data?.questionText || ""}
                          onChange={(e) =>
                            updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, questionText: e.target.value } }))
                          }
                          placeholder="학생 질문 말풍선 내용"
                          className="w-full resize-none rounded border border-zinc-700 bg-[#090B10] p-1.5 text-[11px] text-zinc-100"
                        />
                        <textarea
                          rows={2}
                          value={beat.data?.answerText || ""}
                          onChange={(e) =>
                            updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, answerText: e.target.value } }))
                          }
                          placeholder="선생님 핵심 답변 말풍선 내용"
                          className="w-full resize-none rounded border border-sky-500/40 bg-[#090B10] p-1.5 text-[11px] text-zinc-100"
                        />
                      </div>
                    )}

                    {/* Math Function Graph Editor */}
                    {beat.archetype === "math-function-graph" && (
                      <div className="space-y-2 rounded-lg border border-indigo-500/30 bg-indigo-500/8 p-2.5">
                        <div className="text-[10.5px] font-bold text-indigo-300">좌표평면 수학 함수 설정</div>
                        {(beat.data?.mathFunctions || [{ label: "y = 0.25x² - 1", kind: "quadratic", a: 0.25, b: 0, c: -1, highlight: true }]).map(
                          (fn, fi) => (
                            <div key={fi} className="space-y-1 rounded border border-zinc-800 bg-[#090B10] p-2">
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  value={fn.label}
                                  onChange={(e) => {
                                    const list = [...(beat.data?.mathFunctions || [fn])];
                                    list[fi] = { ...fn, label: e.target.value };
                                    updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mathFunctions: list } }));
                                  }}
                                  className="font-mono-code flex-1 rounded border border-zinc-700 bg-[#111520] px-1.5 py-0.5 text-[11px] text-sky-300"
                                />
                                <select
                                  value={fn.kind}
                                  onChange={(e) => {
                                    const list = [...(beat.data?.mathFunctions || [fn])];
                                    list[fi] = { ...fn, kind: e.target.value as MathFunctionSpec["kind"] };
                                    updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mathFunctions: list } }));
                                  }}
                                  className="rounded border border-zinc-700 bg-[#111520] px-1.5 py-0.5 text-[10.5px] text-zinc-200"
                                >
                                  <option value="linear">일차 (ax+b)</option>
                                  <option value="quadratic">이차 (ax²+bx+c)</option>
                                  <option value="cubic">삼차</option>
                                  <option value="sine">사인파</option>
                                  <option value="exponential">지수함수</option>
                                  <option value="inverse">반비례</option>
                                </select>
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                {(["a", "b", "c"] as const).map((coef) => (
                                  <label key={coef} className="flex items-center gap-1 text-[10px] text-zinc-400">
                                    {coef}:
                                    <input
                                      type="number"
                                      step={0.1}
                                      value={fn[coef]}
                                      onChange={(e) => {
                                        const list = [...(beat.data?.mathFunctions || [fn])];
                                        list[fi] = { ...fn, [coef]: Number(e.target.value) || 0 };
                                        updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mathFunctions: list } }));
                                      }}
                                      className="font-mono-code w-full rounded border border-zinc-700 bg-[#111520] px-1 py-0.5 text-[10.5px] text-zinc-100"
                                    />
                                  </label>
                                ))}
                              </div>
                            </div>
                          )
                        )}
                        <div className="grid grid-cols-3 gap-1.5">
                          <input
                            type="text"
                            value={beat.data?.mathHighlightLabel || ""}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mathHighlightLabel: e.target.value } }))
                            }
                            placeholder="강조점 라벨"
                            className="col-span-1 rounded border border-zinc-700 bg-[#090B10] px-1.5 py-1 text-[10.5px] text-amber-200"
                          />
                          <input
                            type="number"
                            step={0.5}
                            value={beat.data?.mathHighlightX ?? 0}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mathHighlightX: Number(e.target.value) } }))
                            }
                            placeholder="x"
                            className="font-mono-code rounded border border-zinc-700 bg-[#090B10] px-1.5 py-1 text-[10.5px] text-zinc-200"
                          />
                          <input
                            type="number"
                            step={0.5}
                            value={beat.data?.mathHighlightY ?? 0}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, mathHighlightY: Number(e.target.value) } }))
                            }
                            placeholder="y"
                            className="font-mono-code rounded border border-zinc-700 bg-[#090B10] px-1.5 py-1 text-[10.5px] text-zinc-200"
                          />
                        </div>
                      </div>
                    )}

                    {/* Venn Diagram Editor */}
                    {beat.archetype === "venn-compare" && (
                      <div className="space-y-2 rounded-lg border border-zinc-800 bg-[#0A0C12] p-2.5">
                        <div className="grid grid-cols-3 gap-1.5">
                          <input
                            type="text"
                            value={beat.data?.leftTitle || ""}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, leftTitle: e.target.value } }))
                            }
                            placeholder="개념 A"
                            className="rounded border border-zinc-700 bg-[#090B10] px-1.5 py-1 text-[10.5px] font-bold text-zinc-200"
                          />
                          <input
                            type="text"
                            value={beat.data?.overlapTitle || "공통점"}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, overlapTitle: e.target.value } }))
                            }
                            placeholder="교집합"
                            className="rounded border border-amber-500/40 bg-[#090B10] px-1.5 py-1 text-[10.5px] font-bold text-amber-300"
                          />
                          <input
                            type="text"
                            value={beat.data?.rightTitle || ""}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({ ...b, data: { ...b.data, rightTitle: e.target.value } }))
                            }
                            placeholder="개념 B"
                            className="rounded border border-sky-500/40 bg-[#090B10] px-1.5 py-1 text-[10.5px] font-bold text-sky-300"
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <textarea
                            rows={3}
                            value={(beat.data?.leftPoints || []).join("\n")}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: { ...b.data, leftPoints: e.target.value.split("\n").filter(Boolean).slice(0, 3) },
                              }))
                            }
                            placeholder="A 특징"
                            className="resize-none rounded border border-zinc-800 bg-[#090B10] p-1 text-[10px] text-zinc-300"
                          />
                          <textarea
                            rows={3}
                            value={(beat.data?.overlapPoints || []).join("\n")}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: { ...b.data, overlapPoints: e.target.value.split("\n").filter(Boolean).slice(0, 2) },
                              }))
                            }
                            placeholder="공통점"
                            className="resize-none rounded border border-amber-500/30 bg-[#090B10] p-1 text-[10px] text-amber-200"
                          />
                          <textarea
                            rows={3}
                            value={(beat.data?.rightPoints || []).join("\n")}
                            onChange={(e) =>
                              updateBeat(beat.id, (b) => ({
                                ...b,
                                data: { ...b.data, rightPoints: e.target.value.split("\n").filter(Boolean).slice(0, 3) },
                              }))
                            }
                            placeholder="B 특징"
                            className="resize-none rounded border border-zinc-800 bg-[#090B10] p-1 text-[10px] text-zinc-200"
                          />
                        </div>
                      </div>
                    )}

                    {/* Narration Script, Individual TTS Regen & Teacher Direct Mic Recording */}
                    <div>
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                        <label className="text-[10.5px] font-semibold text-zinc-400">나레이션 & 자막 대본</label>
                        <div className="flex items-center gap-2">
                          {onRecordBeatAudio && (
                            <button
                              type="button"
                              onClick={() => handleToggleMicRecord(beat)}
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-bold transition ${
                                recordingBeatId === beat.id
                                  ? "animate-pulse bg-rose-500 text-white"
                                  : "text-emerald-400 hover:bg-emerald-500/15"
                              }`}
                              title="교사 본인 목소리로 이 장면 직접 녹음 (비용 ₩0 · 48kHz WAV 자동 정렬)"
                            >
                              {recordingBeatId === beat.id ? (
                                <>
                                  <Square className="h-2.5 w-2.5 fill-current" /> 녹음 완료
                                </>
                              ) : (
                                <>
                                  <Mic className="h-3 w-3" /> 직접 녹음
                                </>
                              )}
                            </button>
                          )}
                          {onRegenerateBeatAudio && (
                            <button
                              type="button"
                              onClick={() => onRegenerateBeatAudio(beat)}
                              className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-sky-400 hover:text-sky-300"
                            >
                              <Volume2 className="h-3 w-3" /> AI 음성
                            </button>
                          )}
                        </div>
                      </div>
                      {micError && (
                        <div className="mb-1 rounded bg-rose-500/15 px-2 py-1 text-[10.5px] text-rose-300">{micError}</div>
                      )}
                      <textarea
                        rows={3}
                        value={beat.narration}
                        onChange={(e) => updateBeat(beat.id, (b) => ({ ...b, narration: e.target.value }))}
                        className="w-full resize-none rounded-lg border border-zinc-700/80 bg-[#090B10] p-2.5 text-xs leading-relaxed text-zinc-100 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
