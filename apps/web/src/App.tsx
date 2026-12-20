import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  Sparkles,
  KeyRound,
  Download,
  Palette,
  Clapperboard,
  Code2,
  Layers,
  Loader2,
  Volume2,
  Server,
  AlertCircle,
  CheckCircle2,
  Wand2,
} from "lucide-react";
import stylesCatalogRaw from "./data/stylesCatalog.json";
import type { StyleEntry, StylesCatalog } from "./types/styles";
import {
  alignStoryboardToAudioDurations,
  type ExplainerStoryboard,
  type SceneBeat,
} from "./engine/sceneSchema";
import { EXAMPLE_PROMPTS_KO, SAMPLE_STORYBOARDS } from "./engine/sampleStoryboards";
import {
  generateCustomHtmlWithGemini,
  generateStoryboardWithGemini,
  repairCustomHtmlWithGemini,
} from "./engine/geminiDirector";
import {
  synthesizeBeatNarrationGemini,
  synthesizeStoryboardAudioGemini,
  type BeatAudioClip,
} from "./engine/geminiTts";
import { compileStoryboardToHtml } from "./engine/sceneCompiler";
import { ApiKeyModal, type StudioSettings } from "./components/ApiKeyModal";
import { StyleGalleryModal } from "./components/StyleGalleryModal";
import { StagePreviewPlayer, type StagePreviewHandle } from "./components/StagePreviewPlayer";
import { StoryboardEditor } from "./components/StoryboardEditor";
import { ExportModal } from "./components/ExportModal";

const STORAGE_KEY = "explainer_studio_settings_v1";
const CATALOG = stylesCatalogRaw as StylesCatalog;

function loadInitialSettings(): StudioSettings {
  const defaults: StudioSettings = {
    apiKey: "",
    ttsProvider: "gemini",
    ttsVoice: "Kore",
    bridgeUrl: "http://localhost:4321",
    thinkingLevel: "medium",
  };
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaults;
    return { ...defaults, ...JSON.parse(saved) };
  } catch {
    return defaults;
  }
}

export function App() {
  const [settings, setSettings] = useState<StudioSettings>(loadInitialSettings);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [styleModalOpen, setStyleModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState(false);

  // Composer inputs
  const [topic, setTopic] = useState(SAMPLE_STORYBOARDS.quantum.title);
  const [audience, setAudience] = useState("호기심 많은 일반 시청자·학생");
  const [durationSec, setDurationSec] = useState(25);
  const [lang, setLang] = useState<"ko" | "en">("ko");
  const [aspect, setAspect] = useState<"16:9" | "9:16">("16:9");
  const [genMode, setGenMode] = useState<"structured" | "custom-code">("structured");
  const [showCaptions, setShowCaptions] = useState(true);

  // Active style & storyboard
  const [selectedStyleId, setSelectedStyleId] = useState("kurzgesagt-cosmos");
  const [storyboard, setStoryboard] = useState<ExplainerStoryboard>(SAMPLE_STORYBOARDS.quantum);
  const [customHtml, setCustomHtml] = useState<string>("");
  const [voiceClips, setVoiceClips] = useState<Record<string, BeatAudioClip>>({});
  const [activeBeatId, setActiveBeatId] = useState<string>(SAMPLE_STORYBOARDS.quantum.beats[0].id);

  // Status feedback
  const [generating, setGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastTokenUsage, setLastTokenUsage] = useState<number | null>(null);
  const [isRepairing, setIsRepairing] = useState(false);

  const playerRef = useRef<StagePreviewHandle | null>(null);

  const selectedStyle: StyleEntry = useMemo(() => {
    return CATALOG.styles.find((s) => s.id === selectedStyleId) || CATALOG.styles[0];
  }, [selectedStyleId]);

  const runtimeBaseUrl = useMemo(() => {
    if (typeof window === "undefined") return "./explainer";
    return new URL("./explainer", window.location.href).href;
  }, []);

  const compiledBrowserHtml = useMemo(() => {
    if (genMode === "custom-code" && customHtml.trim()) {
      return customHtml;
    }
    return compileStoryboardToHtml({
      storyboard: { ...storyboard, styleId: selectedStyle.id, aspect },
      style: selectedStyle,
      runtimeBasePath: runtimeBaseUrl,
      embedMode: true,
      showCaptions,
    });
  }, [genMode, customHtml, storyboard, selectedStyle, aspect, runtimeBaseUrl, showCaptions]);

  const compiledServerHtml = useMemo(() => {
    if (genMode === "custom-code" && customHtml.trim()) {
      return customHtml.replaceAll(runtimeBaseUrl, "/core");
    }
    return compileStoryboardToHtml({
      storyboard: { ...storyboard, styleId: selectedStyle.id, aspect },
      style: selectedStyle,
      runtimeBasePath: "/core",
      embedMode: false,
      showCaptions,
    });
  }, [genMode, customHtml, storyboard, selectedStyle, aspect, runtimeBaseUrl, showCaptions]);

  const checkBridge = useCallback(async (url: string) => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1600);
      const res = await fetch(`${url.replace(/\/+$/, "")}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      setBridgeConnected(res.ok);
    } catch {
      setBridgeConnected(false);
    }
  }, []);

  useEffect(() => {
    checkBridge(settings.bridgeUrl);
  }, [settings.bridgeUrl, checkBridge]);

  const handleSaveSettings = (next: StudioSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    checkBridge(next.bridgeUrl);
  };

  const clearOldVoiceClips = useCallback((clips: Record<string, BeatAudioClip>) => {
    Object.values(clips).forEach((c) => URL.revokeObjectURL(c.blobUrl));
  }, []);

  const handleGenerate = async () => {
    if (!topic.trim()) {
      setErrorMessage("설명할 주제나 개념을 입력해 주세요.");
      return;
    }
    if (!settings.apiKey.trim()) {
      setErrorMessage("Gemini API Key를 먼저 입력해 주세요 (우측 상단 API Key 버튼).");
      setApiModalOpen(true);
      return;
    }

    playerRef.current?.pause();
    setGenerating(true);
    setErrorMessage(null);
    setStatusMessage("Gemini 3.5 Flash-Lite가 스토리보드와 연출안을 설계하는 중...");

    try {
      const { storyboard: rawSb, usageTokens } = await generateStoryboardWithGemini({
        apiKey: settings.apiKey,
        topic: topic.trim(),
        style: selectedStyle,
        aspect,
        durationSec,
        lang,
        audience,
        thinkingLevel: settings.thinkingLevel,
      });

      if (usageTokens) setLastTokenUsage(usageTokens);

      let finalSb = rawSb;
      clearOldVoiceClips(voiceClips);
      let nextClips: Record<string, BeatAudioClip> = {};

      if (settings.ttsProvider === "gemini") {
        setStatusMessage("Gemini 3.8 Flash-Lite TTS로 한국어/영어 나레이션 음성을 생성하고 타임라인을 정렬 중...");
        try {
          nextClips = await synthesizeStoryboardAudioGemini({
            apiKey: settings.apiKey,
            storyboard: rawSb,
            voice: settings.ttsVoice,
            onProgress: (done, total, beatTitle) => {
              setStatusMessage(`나레이션 음성 생성 중 (${done}/${total}) · ${beatTitle}`);
            },
          });
          const durations: Record<string, number> = {};
          for (const [id, clip] of Object.entries(nextClips)) {
            durations[id] = clip.durationSec;
          }
          finalSb = alignStoryboardToAudioDurations(rawSb, durations, 0.45);
        } catch (ttsErr) {
          setErrorMessage(
            `스토리보드는 생성되었으나 Gemini TTS 호출에 실패해 무료 브라우저 음성으로 전환되었습니다: ${(ttsErr as Error).message}`
          );
        }
      }

      setVoiceClips(nextClips);
      setStoryboard(finalSb);
      setActiveBeatId(finalSb.beats[0]?.id || "");

      if (genMode === "custom-code") {
        setStatusMessage("Track B · Gemini 3.5 Flash-Lite가 커스텀 ExplainerStage HTML 코드를 작성 중...");
        const { html, usageTokens: codeTokens } = await generateCustomHtmlWithGemini({
          apiKey: settings.apiKey,
          topic: topic.trim(),
          style: selectedStyle,
          aspect,
          durationSec: Math.round(finalSb.totalDurationSec),
          lang,
          audience,
          runtimeBasePath: runtimeBaseUrl,
          existingStoryboard: finalSb,
        });
        setCustomHtml(html);
        if (codeTokens) setLastTokenUsage((prev) => (prev || 0) + codeTokens);
      }

      setStatusMessage("생성 완료! 지금 바로 재생하거나 장면을 편집하고 MP4로 내보낼 수 있습니다.");
    } catch (err) {
      setErrorMessage(`영상 생성 실패: ${(err as Error).message}`);
      setStatusMessage(null);
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateBeatAudio = async (beat: SceneBeat) => {
    if (!settings.apiKey.trim()) {
      setApiModalOpen(true);
      return;
    }
    setStatusMessage(`"${beat.chapterTitle}" 나레이션 음성 재생성 중...`);
    setErrorMessage(null);
    try {
      const clip = await synthesizeBeatNarrationGemini({
        apiKey: settings.apiKey,
        beatId: beat.id,
        text: beat.narration,
        lang: storyboard.lang,
        voice: settings.ttsVoice,
      });
      if (voiceClips[beat.id]) URL.revokeObjectURL(voiceClips[beat.id].blobUrl);
      const nextClips = { ...voiceClips, [beat.id]: clip };
      setVoiceClips(nextClips);
      const durations: Record<string, number> = {};
      for (const [id, c] of Object.entries(nextClips)) durations[id] = c.durationSec;
      setStoryboard((prev) => alignStoryboardToAudioDurations(prev, durations, 0.45));
      setStatusMessage(`"${beat.chapterTitle}" 음성 업데이트 및 타임라인 정렬 완료`);
    } catch (err) {
      setErrorMessage(`음성 재생성 실패: ${(err as Error).message}`);
    }
  };

  const handleRepairCustomHtml = async () => {
    if (!settings.apiKey.trim() || !customHtml.trim()) return;
    setIsRepairing(true);
    setErrorMessage(null);
    try {
      const iframe = playerRef.current?.getIframe();
      const win = iframe?.contentWindow as (Window & {
        __EXPLAINER_READCHECK__?: (t: number) => { outOfBounds: unknown[]; overlaps: unknown[] };
      }) | null;

      let reportText = "Verify layout bounds, eliminate any text overlaps, and ensure crisp Pretendard Korean readability in both 16:9 and 9:16.";
      if (win && typeof win.__EXPLAINER_READCHECK__ === "function") {
        const samples = [1.5, storyboard.totalDurationSec * 0.4, storyboard.totalDurationSec * 0.75];
        const findings = samples.map((t) => ({ t, result: win.__EXPLAINER_READCHECK__!(t) }));
        reportText = JSON.stringify(findings, null, 2);
      }

      const repaired = await repairCustomHtmlWithGemini({
        apiKey: settings.apiKey,
        html: customHtml,
        errorReport: reportText,
      });
      setCustomHtml(repaired);
      setStatusMessage("Track B 커스텀 HTML 자동 수정이 적용되었습니다.");
    } catch (err) {
      setErrorMessage(`AI 자가 수정 실패: ${(err as Error).message}`);
    } finally {
      setIsRepairing(false);
    }
  };

  const loadSampleDemo = (key: "quantum" | "compound") => {
    const sample = SAMPLE_STORYBOARDS[key];
    clearOldVoiceClips(voiceClips);
    setVoiceClips({});
    setGenMode("structured");
    setStoryboard(sample);
    setTopic(sample.title);
    setSelectedStyleId(sample.styleId);
    setAspect(sample.aspect);
    setActiveBeatId(sample.beats[0].id);
    setStatusMessage(`샘플 프로젝트 "${sample.title}"을 불러왔습니다. 재생 버튼을 눌러 확인하세요.`);
    setErrorMessage(null);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0B0D12] text-zinc-100">
      {/* Top Studio Header */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800/90 bg-[#0E1118] px-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-slate-950 shadow-lg shadow-sky-500/20">
            <Clapperboard className="h-4 w-4 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-extrabold tracking-tight text-zinc-100">Explainer Studio</h1>
              <span className="font-mono-code rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                gemini-3.5-flash-lite
              </span>
            </div>
            <p className="hidden text-[11px] text-zinc-500 md:block">
              doorlessai/explainer-video 132 스타일 · 순수 코드 기반 AI 설명 영상 제작기
            </p>
          </div>
        </div>

        {/* Mode Toggle + Actions */}
        <div className="flex items-center gap-2">
          <div className="hidden items-center rounded-xl border border-zinc-800 bg-[#090B10] p-0.5 lg:inline-flex">
            <button
              type="button"
              onClick={() => setGenMode("structured")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                genMode === "structured" ? "bg-zinc-800 text-sky-300" : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Track A: 검증된 Scene-Graph JSON → ExplainerStage 컴파일 (무오류·실시간 편집)"
            >
              <Layers className="h-3.5 w-3.5" /> Track A · 구조화 엔진
            </button>
            <button
              type="button"
              onClick={() => setGenMode("custom-code")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                genMode === "custom-code" ? "bg-zinc-800 text-violet-300" : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Track B: Gemini가 커스텀 ExplainerStage HTML 코드를 직접 생성"
            >
              <Code2 className="h-3.5 w-3.5" /> Track B · 커스텀 코드
            </button>
          </div>

          <button
            type="button"
            onClick={() => setApiModalOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              settings.apiKey
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15"
                : "border-amber-500/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {settings.apiKey ? "API Key 연결됨" : "API Key 입력"}
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
          >
            <Download className="h-3.5 w-3.5" /> 내보내기
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Composer Sidebar */}
        <aside className="flex w-full shrink-0 flex-col border-b border-zinc-800/90 bg-[#0E1118] lg:w-[330px] lg:border-b-0 lg:border-r">
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {/* Topic Input */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-200">설명할 주제 또는 개념</label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => loadSampleDemo("quantum")}
                    className="text-[10.5px] font-medium text-sky-400 hover:underline"
                  >
                    양자 데모
                  </button>
                  <span className="text-zinc-700">·</span>
                  <button
                    type="button"
                    onClick={() => loadSampleDemo("compound")}
                    className="text-[10.5px] font-medium text-sky-400 hover:underline"
                  >
                    복리 데모
                  </button>
                </div>
              </div>
              <textarea
                rows={3}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="예: 트랜스포머 어텐션 메커니즘이 문맥을 이해하는 원리를 직관적으로 설명해줘"
                className="w-full resize-none rounded-xl border border-zinc-700/80 bg-[#090B10] p-3 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
              />
              {/* Quick Example Chips */}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EXAMPLE_PROMPTS_KO.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setTopic(ex.topic);
                      setSelectedStyleId(ex.styleId);
                    }}
                    className="rounded-lg border border-zinc-800 bg-[#131722] px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-sky-500/40 hover:text-sky-200"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Selected Style Card */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-200">비주얼 스타일 (132종)</label>
                <button
                  type="button"
                  onClick={() => setStyleModalOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300"
                >
                  <Palette className="h-3 w-3" /> 전체 갤러리
                </button>
              </div>
              <button
                type="button"
                onClick={() => setStyleModalOpen(true)}
                className="flex w-full items-center gap-3 rounded-xl border border-zinc-800 bg-[#131722] p-2.5 text-left transition hover:border-sky-500/50"
              >
                <div
                  className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-white/10"
                  style={{
                    background: `linear-gradient(135deg, ${selectedStyle.palette[0]} 0%, ${selectedStyle.palette[2] || "#38bdf8"} 100%)`,
                  }}
                >
                  <img
                    src={selectedStyle.cardUrl}
                    alt={selectedStyle.titleEn}
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-zinc-100">{selectedStyle.titleEn}</div>
                  <div className="font-mono-code truncate text-[10.5px] text-zinc-500">{selectedStyle.id}</div>
                  <div className="mt-1 flex items-center gap-1">
                    {selectedStyle.palette.slice(0, 5).map((c, idx) => (
                      <span
                        key={idx}
                        className="h-2.5 w-2.5 rounded-full border border-white/20"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </button>
            </div>

            {/* Parameters Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-400">언어</label>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-[#090B10] p-1">
                  {(
                    [
                      { id: "ko", label: "한국어" },
                      { id: "en", label: "English" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setLang(item.id)}
                      className={`rounded-lg py-1 text-xs font-semibold ${
                        lang === item.id ? "bg-zinc-800 text-sky-300" : "text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-400">영상 길이</label>
                <select
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className="w-full rounded-xl border border-zinc-800 bg-[#090B10] px-2.5 py-1.5 text-xs font-semibold text-zinc-200 focus:border-sky-500 focus:outline-none"
                >
                  <option value={15}>15초 (쇼츠 훅)</option>
                  <option value={25}>25초 (핵심 요약)</option>
                  <option value={40}>40초 (표준 설명)</option>
                  <option value={60}>60초 (심층 해설)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-400">대상 시청자 / 톤</label>
              <input
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                placeholder="예: 고등학생, 비전공자 개발자, 투자 입문자"
                className="w-full rounded-xl border border-zinc-800 bg-[#090B10] px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {/* TTS & Bridge quick summary */}
            <div className="space-y-1.5 rounded-xl border border-zinc-800/80 bg-[#0A0C12] p-3 text-[11px] text-zinc-400">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 text-sky-400" />
                  나레이션 TTS
                </span>
                <button
                  type="button"
                  onClick={() => setApiModalOpen(true)}
                  className="font-semibold text-zinc-200 hover:text-sky-300"
                >
                  {settings.ttsProvider === "gemini"
                    ? `Gemini TTS (${settings.ttsVoice})`
                    : settings.ttsProvider === "browser"
                      ? "무료 브라우저 음성"
                      : "자막만 (무음)"}
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Server className={`h-3.5 w-3.5 ${bridgeConnected ? "text-emerald-400" : "text-zinc-500"}`} />
                  렌더 모드
                </span>
                <span className={bridgeConnected ? "font-semibold text-emerald-300" : "text-zinc-500"}>
                  {bridgeConnected ? "로컬 1080p FFmpeg + 웹" : "브라우저 단독 WebCodecs"}
                </span>
              </div>
              {lastTokenUsage !== null && (
                <div className="flex items-center justify-between border-t border-zinc-800/80 pt-1.5">
                  <span>마지막 호출 토큰</span>
                  <span className="font-mono-code text-zinc-300">{lastTokenUsage.toLocaleString()} tok</span>
                </div>
              )}
            </div>

            {/* Status & Error Alerts */}
            {statusMessage && (
              <div className="flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs leading-relaxed text-sky-200">
                {generating ? (
                  <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                )}
                <span>{statusMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>

          {/* Primary Generate Button */}
          <div className="border-t border-zinc-800/90 p-4">
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-400 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/15 transition hover:from-sky-300 hover:to-indigo-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  AI 연출 & 렌더링 중...
                </>
              ) : (
                <>
                  {genMode === "custom-code" ? <Wand2 className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                  {genMode === "custom-code" ? "커스텀 코드 영상 생성" : "설명 영상 자동 생성"}
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Center Stage Preview */}
        <main className="flex min-h-[380px] flex-1 flex-col overflow-hidden">
          <StagePreviewPlayer
            ref={playerRef}
            html={compiledBrowserHtml}
            storyboard={storyboard}
            voiceClips={voiceClips}
            ttsProvider={settings.ttsProvider}
            aspect={aspect}
            showCaptions={showCaptions}
            onAspectChange={(nextAspect) => {
              setAspect(nextAspect);
              setStoryboard((prev) => ({ ...prev, aspect: nextAspect }));
            }}
            onToggleCaptions={() => setShowCaptions((v) => !v)}
            onActiveBeatChange={setActiveBeatId}
          />
        </main>

        {/* Right Storyboard / Code Inspector */}
        <aside className="flex w-full shrink-0 flex-col border-t border-zinc-800/90 bg-[#0E1118] lg:w-[350px] lg:border-l lg:border-t-0">
          <StoryboardEditor
            mode={genMode}
            storyboard={storyboard}
            activeBeatId={activeBeatId}
            voiceClips={voiceClips}
            customHtml={customHtml}
            isRepairingCode={isRepairing}
            onChangeStoryboard={setStoryboard}
            onChangeCustomHtml={setCustomHtml}
            onSeekToBeat={(beat) => playerRef.current?.seekTo(beat.startSec + 0.12)}
            onRegenerateBeatAudio={settings.apiKey ? handleRegenerateBeatAudio : undefined}
            onRepairCustomHtml={handleRepairCustomHtml}
          />
        </aside>
      </div>

      {/* Modals */}
      <ApiKeyModal
        open={apiModalOpen}
        settings={settings}
        bridgeConnected={bridgeConnected}
        onClose={() => setApiModalOpen(false)}
        onSave={handleSaveSettings}
        onCheckBridge={checkBridge}
      />

      <StyleGalleryModal
        open={styleModalOpen}
        styles={CATALOG.styles}
        selectedId={selectedStyle.id}
        onSelect={(style) => {
          setSelectedStyleId(style.id);
          setStoryboard((prev) => ({ ...prev, styleId: style.id, bgm: style.bgm as ExplainerStoryboard["bgm"] }));
        }}
        onClose={() => setStyleModalOpen(false)}
      />

      <ExportModal
        open={exportModalOpen}
        storyboard={storyboard}
        compiledHtml={compiledBrowserHtml}
        serverHtml={compiledServerHtml}
        voiceClips={voiceClips}
        bridgeConnected={bridgeConnected}
        bridgeUrl={settings.bridgeUrl}
        getIframe={() => playerRef.current?.getIframe() || null}
        onClose={() => setExportModalOpen(false)}
      />
    </div>
  );
}

export default App;
