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
} from "lucide-react";
import {
  ARCHETYPE_LABELS_KO,
  VISUAL_ARCHETYPES,
  normalizeStoryboardTiming,
  type ExplainerStoryboard,
  type SceneBeat,
  type VisualArchetype,
} from "../engine/sceneSchema";
import type { BeatAudioClip } from "../engine/geminiTts";

interface StoryboardEditorProps {
  mode: "structured" | "custom-code";
  storyboard: ExplainerStoryboard;
  activeBeatId: string;
  voiceClips: Record<string, BeatAudioClip>;
  customHtml: string;
  isRepairingCode: boolean;
  onChangeStoryboard: (next: ExplainerStoryboard) => void;
  onChangeCustomHtml: (html: string) => void;
  onSeekToBeat: (beat: SceneBeat) => void;
  onRegenerateBeatAudio?: (beat: SceneBeat) => void;
  onRepairCustomHtml?: () => void;
}

export function StoryboardEditor({
  mode,
  storyboard,
  activeBeatId,
  voiceClips,
  customHtml,
  isRepairingCode,
  onChangeStoryboard,
  onChangeCustomHtml,
  onSeekToBeat,
  onRegenerateBeatAudio,
  onRepairCustomHtml,
}: StoryboardEditorProps) {
  const [expandedId, setExpandedId] = useState<string>(storyboard.beats[0]?.id || "");

  if (mode === "custom-code") {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-bold text-zinc-200">
            <Code2 className="h-4 w-4 text-violet-400" />
            Track B · 커스텀 ExplainerStage HTML
          </div>
          {onRepairCustomHtml && (
            <button
              type="button"
              disabled={isRepairingCode || !customHtml}
              onClick={onRepairCustomHtml}
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/25 disabled:opacity-50"
            >
              {isRepairingCode ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
              AI 자가 수정
            </button>
          )}
        </div>
        <div className="flex-1 p-3">
          <textarea
            value={customHtml}
            onChange={(e) => onChangeCustomHtml(e.target.value)}
            spellCheck={false}
            placeholder="Track B (커스텀 코드 모드)로 영상을 생성하면 이곳에 ExplainerStage HTML 소스가 표시됩니다."
            className="font-mono-code h-full w-full resize-none rounded-xl border border-zinc-800 bg-[#090B10] p-3 text-[11.5px] leading-relaxed text-zinc-200 focus:border-violet-500 focus:outline-none"
          />
        </div>
      </div>
    );
  }

  const updateBeat = (beatId: string, updater: (beat: SceneBeat) => SceneBeat) => {
    const nextBeats = storyboard.beats.map((b) => (b.id === beatId ? updater(b) : b));
    onChangeStoryboard(normalizeStoryboardTiming({ ...storyboard, beats: nextBeats }));
  };

  const addBeat = () => {
    const idx = storyboard.beats.length + 1;
    const lastEnd = storyboard.beats[storyboard.beats.length - 1]?.endSec || 0;
    const newBeat: SceneBeat = {
      id: `beat-${Date.now()}`,
      startSec: lastEnd,
      endSec: lastEnd + 4.5,
      chapterTitle: `0${idx} · 새 장면`,
      archetype: "step-cards",
      headline: "핵심 포인트 제목",
      subline: "짧고 명확한 보조 설명을 입력하세요",
      narration: "이 장면에 어울리는 자연스러운 나레이션 대본을 입력하세요.",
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

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-bold text-zinc-100">
            스토리보드 편집 ({storyboard.beats.length}장면 · {storyboard.totalDurationSec.toFixed(1)}초)
          </span>
        </div>
        <button
          type="button"
          onClick={addBeat}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700"
        >
          <Plus className="h-3 w-3" /> 장면 추가
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {storyboard.beats.map((beat, idx) => {
          const isOpen = expandedId === beat.id;
          const isActive = activeBeatId === beat.id;
          const dur = Number((beat.endSec - beat.startSec).toFixed(1));
          const hasVoice = Boolean(voiceClips[beat.id]);

          return (
            <div
              key={beat.id}
              className={`rounded-xl border transition ${
                isActive
                  ? "border-sky-500/60 bg-[#131926]"
                  : "border-zinc-800/90 bg-[#10131C]"
              }`}
            >
              {/* Card Header */}
              <div className="flex items-center gap-2 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setExpandedId(isOpen ? "" : beat.id);
                    onSeekToBeat(beat);
                  }}
                  className="flex flex-1 items-center gap-2 text-left min-w-0"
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
                    <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-zinc-500">
                      <span>{ARCHETYPE_LABELS_KO[beat.archetype]?.name || beat.archetype}</span>
                      <span>·</span>
                      <span className="font-mono-code">{dur}s</span>
                      {hasVoice && <span className="text-emerald-400">● TTS 준비됨</span>}
                    </div>
                  </div>
                </button>

                {storyboard.beats.length > 2 && (
                  <button
                    type="button"
                    onClick={() => deleteBeat(beat.id)}
                    className="rounded-md p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                    title="장면 삭제"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Expanded Editor Body */}
              {isOpen && (
                <div className="space-y-3 border-t border-zinc-800/80 px-3 py-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-zinc-400">시각 아키타입</label>
                      <select
                        value={beat.archetype}
                        onChange={(e) =>
                          updateBeat(beat.id, (b) => ({ ...b, archetype: e.target.value as VisualArchetype }))
                        }
                        className="w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                      >
                        {VISUAL_ARCHETYPES.map((arch) => (
                          <option key={arch} value={arch}>
                            {ARCHETYPE_LABELS_KO[arch].name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-zinc-400">
                        길이 (초)
                      </label>
                      <input
                        type="number"
                        min={2.5}
                        max={14}
                        step={0.5}
                        value={dur}
                        onChange={(e) => {
                          const nextDur = Math.max(2.5, Math.min(14, Number(e.target.value) || 4));
                          updateBeat(beat.id, (b) => ({ ...b, endSec: b.startSec + nextDur }));
                        }}
                        className="font-mono-code w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10.5px] font-semibold text-zinc-400">챕터 라벨</label>
                    <input
                      type="text"
                      value={beat.chapterTitle}
                      onChange={(e) => updateBeat(beat.id, (b) => ({ ...b, chapterTitle: e.target.value }))}
                      className="w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[10.5px] font-semibold text-zinc-400">헤드라인 (화면 핵심 문구)</label>
                    <input
                      type="text"
                      value={beat.headline}
                      onChange={(e) => updateBeat(beat.id, (b) => ({ ...b, headline: e.target.value }))}
                      className="w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2.5 py-1.5 text-xs font-semibold text-zinc-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[10.5px] font-semibold text-zinc-400">보조 설명 (1줄)</label>
                    <input
                      type="text"
                      value={beat.subline || ""}
                      onChange={(e) => updateBeat(beat.id, (b) => ({ ...b, subline: e.target.value }))}
                      className="w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  {(beat.archetype === "paradox-hook" ||
                    beat.archetype === "data-curve" ||
                    beat.archetype === "orbit-metaphor" ||
                    beat.archetype === "quote-verdict") && (
                    <div>
                      <label className="mb-1 block text-[10.5px] font-semibold text-zinc-400">핵심 수치 / 심볼 강조</label>
                      <input
                        type="text"
                        value={beat.data?.metricPrimary || ""}
                        onChange={(e) =>
                          updateBeat(beat.id, (b) => ({
                            ...b,
                            data: { ...b.data, metricPrimary: e.target.value },
                          }))
                        }
                        placeholder="예: 99%, 0.000s, |Ψ⟩"
                        className="font-mono-code w-full rounded-lg border border-zinc-700/80 bg-[#090B10] px-2.5 py-1.5 text-xs text-sky-300 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-[10.5px] font-semibold text-zinc-400">나레이션 & 자막 대본</label>
                      {onRegenerateBeatAudio && (
                        <button
                          type="button"
                          onClick={() => onRegenerateBeatAudio(beat)}
                          className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-sky-400 hover:text-sky-300"
                        >
                          <Volume2 className="h-3 w-3" /> 이 장면 음성만 다시 생성
                        </button>
                      )}
                    </div>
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
    </div>
  );
}
