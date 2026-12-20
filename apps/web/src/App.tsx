import { lazy, Suspense, useEffect, useMemo, useRef, useState, useCallback } from "react";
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
  FolderOpen,
  Undo2,
  Redo2,
  BookOpen,
  StopCircle,
  X,
  GraduationCap,
} from "lucide-react";
import stylesCatalogRaw from "./data/stylesCatalog.json";
import type { StyleEntry, StylesCatalog } from "./types/styles";
import {
  EDUCATION_GRADE_PRESETS,
  EDUCATION_SUBJECT_PRESETS,
  alignStoryboardToAudioDurations,
  normalizeStoryboardTiming,
  type CaptionStyle,
  type ExplainerStoryboard,
  type SceneBeat,
} from "./engine/sceneSchema";
import { EXAMPLE_PROMPTS_KO, SAMPLE_STORYBOARDS } from "./engine/sampleStoryboards";
import {
  generateCustomHtmlWithGemini,
  generateStoryboardWithGemini,
  recommendStylesWithGemini,
  repairCustomHtmlWithGemini,
  rewriteBeatWithGemini,
  translateStoryboardWithGemini,
  type StyleRecommendation,
} from "./engine/geminiDirector";
import {
  synthesizeBeatNarrationGemini,
  synthesizeStoryboardAudioGemini,
  type BeatAudioClip,
} from "./engine/geminiTts";
import {
  compileStoryboardPayload,
  compileStoryboardToHtml,
  instrumentCustomHtmlForStudio,
} from "./engine/sceneCompiler";
import {
  deleteProjectFromDb,
  exportProjectToJsonString,
  hydrateVoiceClipsFromStorage,
  listProjectsFromDb,
  loadLastProjectFromDb,
  parsePortableProjectJson,
  saveProjectToDb,
  serializeVoiceClipsForStorage,
  type StudioProjectRecord,
} from "./engine/projectStore";
import { triggerFileDownload } from "./engine/browserExporter";
import type { IngestedSource } from "./engine/sourceIngest";
import { ApiKeyModal, type StudioSettings } from "./components/ApiKeyModal";
import { StagePreviewPlayer, type StagePreviewHandle } from "./components/StagePreviewPlayer";
import { StoryboardEditor } from "./components/StoryboardEditor";

const StyleGalleryModal = lazy(() =>
  import("./components/StyleGalleryModal").then((m) => ({ default: m.StyleGalleryModal }))
);
const ExportModal = lazy(() =>
  import("./components/ExportModal").then((m) => ({ default: m.ExportModal }))
);
const SourceIngestModal = lazy(() =>
  import("./components/SourceIngestModal").then((m) => ({ default: m.SourceIngestModal }))
);
const ProjectDrawerModal = lazy(() =>
  import("./components/ProjectDrawerModal").then((m) => ({ default: m.ProjectDrawerModal }))
);

const STORAGE_KEY = "explainer_studio_settings_v2";
const CATALOG = stylesCatalogRaw as StylesCatalog;

function loadInitialSettings(): StudioSettings {
  const defaults: StudioSettings = {
    apiKey: "",
    model: "gemini-3.5-flash-lite",
    ttsProvider: "gemini",
    ttsVoice: "Kore",
    bridgeUrl: "http://localhost:4321",
    thinkingLevel: "medium",
  };
  try {
    const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("explainer_studio_settings_v1");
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
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState(false);

  // Project management & IndexedDB state
  const [projectId, setProjectId] = useState<string>(() => `proj-${Date.now()}`);
  const [savedProjects, setSavedProjects] = useState<StudioProjectRecord[]>([]);
  const [hydratedDb, setHydratedDb] = useState(false);

  // Composer inputs (Education-first defaults)
  const initialSample = SAMPLE_STORYBOARDS.photosynthesis;
  const [topic, setTopic] = useState(initialSample.title);
  const [gradeLevel, setGradeLevel] = useState<string>("중학생");
  const [subject, setSubject] = useState<string>("과학·물리·생명");
  const [audience, setAudience] = useState("중학생 · 교과 핵심 원리와 생활 예시 중심");
  const [includeQuiz, setIncludeQuiz] = useState(true);
  const [dialogueMode, setDialogueMode] = useState(true);
  const [durationSec, setDurationSec] = useState(32);
  const [lang, setLang] = useState<"ko" | "en" | "ja">("ko");
  const [aspect, setAspect] = useState<"16:9" | "9:16">("16:9");
  const [genMode, setGenMode] = useState<"structured" | "custom-code">("structured");
  const [showCaptions, setShowCaptions] = useState(true);
  const [attachedSource, setAttachedSource] = useState<IngestedSource | null>(null);

  // Active style, storyboard & Undo/Redo history
  const [selectedStyleId, setSelectedStyleId] = useState(initialSample.styleId);
  const [storyboard, setStoryboard] = useState<ExplainerStoryboard>(initialSample);
  const [undoStack, setUndoStack] = useState<ExplainerStoryboard[]>([]);
  const [redoStack, setRedoStack] = useState<ExplainerStoryboard[]>([]);
  const [customHtml, setCustomHtml] = useState<string>("");
  const [voiceClips, setVoiceClips] = useState<Record<string, BeatAudioClip>>({});
  const [activeBeatId, setActiveBeatId] = useState<string>(initialSample.beats[0].id);

  // AI Copilot, Style Recommender & Track B status
  const [generating, setGenerating] = useState(false);
  const [recommendingStyles, setRecommendingStyles] = useState(false);
  const [styleRecommendations, setStyleRecommendations] = useState<StyleRecommendation[]>([]);
  const [rewritingBeatId, setRewritingBeatId] = useState<string | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);
  const [stageErrors, setStageErrors] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastTokenUsage, setLastTokenUsage] = useState<number | null>(null);

  const playerRef = useRef<StagePreviewHandle | null>(null);
  const generateAbortRef = useRef<AbortController | null>(null);

  const selectedStyle: StyleEntry = useMemo(() => {
    return CATALOG.styles.find((s) => s.id === selectedStyleId) || CATALOG.styles[0];
  }, [selectedStyleId]);

  const runtimeBaseUrl = useMemo(() => {
    if (typeof window === "undefined") return "./explainer";
    return new URL("./explainer", window.location.href).href;
  }, []);

  // Live lightweight payload for flicker-free Track A updates
  const livePayload = useMemo(() => {
    return compileStoryboardPayload({
      storyboard: { ...storyboard, styleId: selectedStyle.id, aspect },
      style: selectedStyle,
      showCaptions,
    });
  }, [storyboard, selectedStyle, aspect, showCaptions]);

  // Initial static HTML for Track A iframe shell (only re-generated on mode switch or Track B edit!)
  const [trackAShellHtml] = useState<string>(() =>
    compileStoryboardToHtml({
      storyboard: initialSample,
      style: CATALOG.styles.find((s) => s.id === initialSample.styleId) || CATALOG.styles[0],
      runtimeBasePath: typeof window === "undefined" ? "./explainer" : new URL("./explainer", window.location.href).href,
      embedMode: true,
      showCaptions: true,
    })
  );

  const iframePreviewHtml = useMemo(() => {
    if (genMode === "custom-code" && customHtml.trim()) {
      return instrumentCustomHtmlForStudio(customHtml);
    }
    return trackAShellHtml;
  }, [genMode, customHtml, trackAShellHtml]);

  // Push flicker-free payload updates into Track A iframe whenever storyboard/style/aspect/captions change
  useEffect(() => {
    if (genMode !== "structured") return;
    playerRef.current?.updatePayload(livePayload);
  }, [genMode, livePayload]);

  // Full standalone HTML for ExportModal (always fresh snapshot)
  const compiledExportHtml = useMemo(() => {
    if (genMode === "custom-code" && customHtml.trim()) {
      return customHtml;
    }
    return compileStoryboardToHtml({
      storyboard: { ...storyboard, styleId: selectedStyle.id, aspect },
      style: selectedStyle,
      runtimeBasePath: runtimeBaseUrl,
      embedMode: false,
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

  // Push initial payload right after Track A iframe reloads (e.g., returning from Track B)
  useEffect(() => {
    if (genMode === "structured") {
      const timer = setTimeout(() => {
        playerRef.current?.updatePayload(livePayload);
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [genMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Storyboard update helper with Undo/Redo stack
  const commitStoryboard = useCallback((next: ExplainerStoryboard) => {
    setStoryboard((prev) => {
      setUndoStack((u) => [...u.slice(-29), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setStoryboard((cur) => {
        setRedoStack((r) => [cur, ...r.slice(0, 29)]);
        return previous;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[0];
      setStoryboard((cur) => {
        setUndoStack((u) => [...u.slice(-29), cur]);
        return next;
      });
      return r.slice(1);
    });
  }, []);

  // Global Cmd/Ctrl+Z & Cmd/Ctrl+Shift+Z keyboard shortcuts
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "z") {
        ev.preventDefault();
        if (ev.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleUndo, handleRedo]);

  // Load last project from IndexedDB on startup
  useEffect(() => {
    let active = true;
    (async () => {
      const [last, all] = await Promise.all([loadLastProjectFromDb(), listProjectsFromDb()]);
      if (!active) return;
      setSavedProjects(all);
      if (last) {
        setProjectId(last.id);
        setTopic(last.topic || last.storyboard.title);
        setAudience(last.audience || "중학생 · 교과 핵심 원리와 생활 예시 중심");
        setSubject(last.subject || last.storyboard.education?.subject || "과학·물리·생명");
        setGradeLevel(last.gradeLevel || last.storyboard.education?.gradeLevel || "중학생");
        setDurationSec(last.durationSec || Math.round(last.storyboard.totalDurationSec));
        setLang(last.lang || last.storyboard.lang || "ko");
        setAspect(last.aspect || last.storyboard.aspect || "16:9");
        setGenMode(last.genMode || "structured");
        setSelectedStyleId(last.selectedStyleId || last.storyboard.styleId);
        setShowCaptions(last.showCaptions ?? true);
        setStoryboard(last.storyboard);
        setCustomHtml(last.customHtml || "");
        setVoiceClips(hydrateVoiceClipsFromStorage(last.voiceClips));
        setActiveBeatId(last.storyboard.beats[0]?.id || "");
      }
      setHydratedDb(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Debounced auto-save to IndexedDB
  useEffect(() => {
    if (!hydratedDb) return;
    const timer = setTimeout(async () => {
      const record: StudioProjectRecord = {
        id: projectId,
        title: storyboard.title || topic || "제목 없는 수업 영상",
        updatedAt: Date.now(),
        topic,
        audience,
        subject,
        gradeLevel,
        durationSec,
        lang,
        aspect,
        genMode,
        selectedStyleId,
        showCaptions,
        storyboard,
        customHtml,
        voiceClips: serializeVoiceClipsForStorage(voiceClips),
      };
      await saveProjectToDb(record);
      const list = await listProjectsFromDb();
      setSavedProjects(list);
    }, 850);
    return () => clearTimeout(timer);
  }, [
    hydratedDb,
    projectId,
    topic,
    audience,
    subject,
    gradeLevel,
    durationSec,
    lang,
    aspect,
    genMode,
    selectedStyleId,
    showCaptions,
    storyboard,
    customHtml,
    voiceClips,
  ]);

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

  const handleRecommendStyles = async () => {
    if (!topic.trim()) {
      setErrorMessage("먼저 설명할 수업 주제를 입력해 주세요.");
      return;
    }
    if (!settings.apiKey.trim()) {
      setApiModalOpen(true);
      return;
    }
    setRecommendingStyles(true);
    setErrorMessage(null);
    try {
      const recs = await recommendStylesWithGemini({
        apiKey: settings.apiKey,
        topic: topic.trim(),
        subject,
        gradeLevel,
        styles: CATALOG.styles,
        model: settings.model,
      });
      setStyleRecommendations(recs);
      if (recs[0]) {
        setSelectedStyleId(recs[0].styleId);
        setStatusMessage(`AI가 수업 주제에 가장 어울리는 스타일 3종을 추천하고 1순위를 적용했습니다.`);
      }
    } catch (err) {
      setErrorMessage(`AI 스타일 추천 실패: ${(err as Error).message}`);
    } finally {
      setRecommendingStyles(false);
    }
  };

  const handleGenerate = async () => {
    if (!topic.trim()) {
      setErrorMessage("설명할 수업 주제나 개념을 입력해 주세요.");
      return;
    }
    if (!settings.apiKey.trim()) {
      setErrorMessage("Gemini API Key를 먼저 입력해 주세요 (우측 상단 API Key 버튼).");
      setApiModalOpen(true);
      return;
    }

    const abortController = new AbortController();
    generateAbortRef.current = abortController;

    playerRef.current?.pause();
    setGenerating(true);
    setErrorMessage(null);
    setStageErrors([]);
    setStatusMessage(`${settings.model}가 수업용 스토리보드·학습목표·시각 아키타입을 설계 중...`);

    try {
      const { storyboard: rawSb, usageTokens } = await generateStoryboardWithGemini({
        apiKey: settings.apiKey,
        topic: topic.trim(),
        style: selectedStyle,
        aspect,
        durationSec,
        lang,
        audience,
        subject,
        gradeLevel,
        includeQuiz,
        dialogueMode,
        sourceContext: attachedSource?.contextText,
        model: settings.model,
        thinkingLevel: settings.thinkingLevel,
      });

      if (abortController.signal.aborted) throw new Error("사용자에 의해 생성이 중단되었습니다.");
      if (usageTokens) setLastTokenUsage(usageTokens);

      let finalSb = rawSb;
      clearOldVoiceClips(voiceClips);
      let nextClips: Record<string, BeatAudioClip> = {};

      if (settings.ttsProvider === "gemini") {
        setStatusMessage("Gemini TTS(병렬 3배속)로 수업 나레이션 음성을 생성하고 타임라인을 정렬 중...");
        try {
          nextClips = await synthesizeStoryboardAudioGemini({
            apiKey: settings.apiKey,
            storyboard: rawSb,
            voice: settings.ttsVoice,
            concurrency: 3,
            signal: abortController.signal,
            onProgress: (done, total, beatTitle) => {
              setStatusMessage(`나레이션 병렬 생성 중 (${done}/${total}) · ${beatTitle}`);
            },
          });
          const durations: Record<string, number> = {};
          for (const [id, clip] of Object.entries(nextClips)) {
            durations[id] = clip.durationSec;
          }
          finalSb = alignStoryboardToAudioDurations(rawSb, durations, 0.45);
        } catch (ttsErr) {
          if (abortController.signal.aborted) throw ttsErr;
          setErrorMessage(
            `스토리보드는 생성되었으나 Gemini TTS 호출에 실패해 무료 브라우저 음성으로 전환되었습니다: ${(ttsErr as Error).message}`
          );
        }
      }

      setVoiceClips(nextClips);
      commitStoryboard(finalSb);
      setActiveBeatId(finalSb.beats[0]?.id || "");

      if (genMode === "custom-code") {
        setStatusMessage("Track B · 커스텀 ExplainerStage HTML 코드를 생성하고 QA를 준비 중...");
        const { html, usageTokens: codeTokens } = await generateCustomHtmlWithGemini({
          apiKey: settings.apiKey,
          topic: topic.trim(),
          style: selectedStyle,
          aspect,
          durationSec: Math.round(finalSb.totalDurationSec),
          lang,
          audience,
          subject,
          gradeLevel,
          model: settings.model,
          runtimeBasePath: runtimeBaseUrl,
          existingStoryboard: finalSb,
        });
        setCustomHtml(html);
        if (codeTokens) setLastTokenUsage((prev) => (prev || 0) + codeTokens);
      }

      setStatusMessage("생성 완료! 지금 바로 수업 발표 모드로 재생하거나 장면을 편집하고 수업 패키지 ZIP으로 내보낼 수 있습니다.");
    } catch (err) {
      setErrorMessage(`영상 생성 중단/실패: ${(err as Error).message}`);
      setStatusMessage(null);
    } finally {
      generateAbortRef.current = null;
      setGenerating(false);
    }
  };

  const handleRecordBeatAudio = (beat: SceneBeat, clip: BeatAudioClip) => {
    if (voiceClips[beat.id]) URL.revokeObjectURL(voiceClips[beat.id].blobUrl);
    const nextClips = { ...voiceClips, [beat.id]: clip };
    setVoiceClips(nextClips);
    const durations: Record<string, number> = {};
    for (const [id, c] of Object.entries(nextClips)) durations[id] = c.durationSec;
    commitStoryboard(alignStoryboardToAudioDurations(storyboard, durations, 0.45));
    setStatusMessage(`"${beat.chapterTitle}" 교사 육성 녹음(${clip.durationSec.toFixed(1)}초) 저장 및 타임라인 정렬 완료!`);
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
      commitStoryboard(alignStoryboardToAudioDurations(storyboard, durations, 0.45));
      setStatusMessage(`"${beat.chapterTitle}" 음성 업데이트 및 타임라인 정렬 완료`);
    } catch (err) {
      setErrorMessage(`음성 재생성 실패: ${(err as Error).message}`);
    }
  };

  const handleRewriteBeatWithAi = async (beat: SceneBeat, instruction: string) => {
    if (!settings.apiKey.trim()) {
      setApiModalOpen(true);
      return;
    }
    setRewritingBeatId(beat.id);
    setErrorMessage(null);
    setStatusMessage(`"${beat.chapterTitle}" 장면만 AI로 재연출하는 중...`);
    try {
      const { beat: updatedBeat, usageTokens } = await rewriteBeatWithGemini({
        apiKey: settings.apiKey,
        storyboard,
        beat,
        instruction,
        model: settings.model,
      });
      if (usageTokens) setLastTokenUsage((prev) => (prev || 0) + usageTokens);
      const nextBeats = storyboard.beats.map((b) => (b.id === beat.id ? updatedBeat : b));
      commitStoryboard(normalizeStoryboardTiming({ ...storyboard, beats: nextBeats }));
      setStatusMessage(`"${updatedBeat.chapterTitle}" 장면이 업데이트되었습니다!`);
    } catch (err) {
      setErrorMessage(`장면 AI 재연출 실패: ${(err as Error).message}`);
    } finally {
      setRewritingBeatId(null);
    }
  };

  const handleTranslateStoryboard = async (targetLang: "ko" | "en" | "ja") => {
    if (!settings.apiKey.trim()) {
      setApiModalOpen(true);
      return;
    }
    setIsTranslating(true);
    setErrorMessage(null);
    setStatusMessage(`스토리보드를 ${targetLang.toUpperCase()} 버전으로 번역하고 더빙을 준비 중...`);
    try {
      const { storyboard: translated, usageTokens } = await translateStoryboardWithGemini({
        apiKey: settings.apiKey,
        storyboard,
        targetLang,
        model: settings.model,
      });
      if (usageTokens) setLastTokenUsage((prev) => (prev || 0) + usageTokens);
      let finalSb = translated;
      clearOldVoiceClips(voiceClips);
      let nextClips: Record<string, BeatAudioClip> = {};

      if (settings.ttsProvider === "gemini") {
        nextClips = await synthesizeStoryboardAudioGemini({
          apiKey: settings.apiKey,
          storyboard: translated,
          voice: settings.ttsVoice,
          concurrency: 3,
          onProgress: (done, total, title) =>
            setStatusMessage(`${targetLang.toUpperCase()} 더빙 음성 생성 중 (${done}/${total}) · ${title}`),
        });
        const durations: Record<string, number> = {};
        for (const [id, c] of Object.entries(nextClips)) durations[id] = c.durationSec;
        finalSb = alignStoryboardToAudioDurations(translated, durations, 0.45);
      }

      setLang(targetLang);
      setVoiceClips(nextClips);
      commitStoryboard(finalSb);
      setStatusMessage(`${targetLang.toUpperCase()} 다국어 번역 및 더빙이 완료되었습니다!`);
    } catch (err) {
      setErrorMessage(`다국어 번역 실패: ${(err as Error).message}`);
    } finally {
      setIsTranslating(false);
    }
  };

  // Track B Autonomous Self-Healing Loop (Runtime Errors + Full Readcheck QA, up to 2 iterations)
  const handleRepairCustomHtml = async (autoLoop = true) => {
    if (!settings.apiKey.trim() || !customHtml.trim()) {
      if (!settings.apiKey.trim()) setApiModalOpen(true);
      return;
    }
    setIsRepairing(true);
    setErrorMessage(null);
    const maxAttempts = autoLoop ? 2 : 1;
    let workingHtml = customHtml;

    try {
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const qa = playerRef.current?.runFullReadcheck();
        const combinedIssues = [
          ...stageErrors.map((e) => `[JS Runtime Error] ${e}`),
          ...(qa?.issues || []).map((i) => `[Readcheck QA] ${i}`),
        ];

        if (attempt > 1 && combinedIssues.length === 0) {
          setStatusMessage(`Track B 자율 치유 완료! (${attempt - 1}회 수정 후 오류 0건 · Readcheck 통과)`);
          break;
        }

        const reportText =
          combinedIssues.length > 0
            ? combinedIssues.join("\n")
            : "Verify layout bounds, eliminate any text overlaps, ensure crisp Pretendard Korean readability in both 16:9 and 9:16.";

        setStatusMessage(`Track B 자율 치유 루프 (${attempt}/${maxAttempts}회차) · 이슈 ${combinedIssues.length}건 수정 중...`);
        workingHtml = await repairCustomHtmlWithGemini({
          apiKey: settings.apiKey,
          html: workingHtml,
          errorReport: reportText,
          model: settings.model,
        });
        setStageErrors([]);
        setCustomHtml(workingHtml);

        if (attempt < maxAttempts) {
          // Allow iframe to reload & execute before second QA pass
          await new Promise((r) => setTimeout(r, 900));
        } else {
          setStatusMessage("Track B 자율 QA 치유가 적용되었습니다.");
        }
      }
    } catch (err) {
      setErrorMessage(`AI 자가 수정 실패: ${(err as Error).message}`);
    } finally {
      setIsRepairing(false);
    }
  };

  const loadSampleDemo = (key: keyof typeof SAMPLE_STORYBOARDS) => {
    const sample = SAMPLE_STORYBOARDS[key];
    clearOldVoiceClips(voiceClips);
    setVoiceClips({});
    setGenMode("structured");
    setStageErrors([]);
    commitStoryboard(sample);
    setTopic(sample.title);
    setSelectedStyleId(sample.styleId);
    setAspect(sample.aspect);
    setLang(sample.lang);
    setSubject(sample.education?.subject || "과학·물리·생명");
    setGradeLevel(sample.education?.gradeLevel || "중학생");
    setActiveBeatId(sample.beats[0].id);
    setStatusMessage(`수업 샘플 "${sample.title}"을 불러왔습니다. 재생 또는 수업 발표 버튼을 눌러 확인하세요.`);
    setErrorMessage(null);
  };

  const handleSelectProject = (proj: StudioProjectRecord) => {
    clearOldVoiceClips(voiceClips);
    setProjectId(proj.id);
    setTopic(proj.topic || proj.storyboard.title);
    setAudience(proj.audience || "중학생 · 교과 핵심 원리와 생활 예시 중심");
    setSubject(proj.subject || proj.storyboard.education?.subject || "과학·물리·생명");
    setGradeLevel(proj.gradeLevel || proj.storyboard.education?.gradeLevel || "중학생");
    setDurationSec(proj.durationSec || Math.round(proj.storyboard.totalDurationSec));
    setLang(proj.lang || proj.storyboard.lang);
    setAspect(proj.aspect || proj.storyboard.aspect);
    setGenMode(proj.genMode || "structured");
    setSelectedStyleId(proj.selectedStyleId || proj.storyboard.styleId);
    setShowCaptions(proj.showCaptions ?? true);
    setStoryboard(proj.storyboard);
    setCustomHtml(proj.customHtml || "");
    setVoiceClips(hydrateVoiceClipsFromStorage(proj.voiceClips));
    setUndoStack([]);
    setRedoStack([]);
    setActiveBeatId(proj.storyboard.beats[0]?.id || "");
    setStatusMessage(`프로젝트 "${proj.title}"을 불러왔습니다.`);
  };

  const handleCreateNewProject = () => {
    const newId = `proj-${Date.now()}`;
    setProjectId(newId);
    loadSampleDemo("photosynthesis");
    setStatusMessage("새 수업 프로젝트가 생성되었습니다.");
  };

  const handleDuplicateProject = async (proj: StudioProjectRecord) => {
    const copy: StudioProjectRecord = {
      ...proj,
      id: `proj-${Date.now()}`,
      title: `${proj.title} (사본)`,
      updatedAt: Date.now(),
    };
    await saveProjectToDb(copy);
    setSavedProjects(await listProjectsFromDb());
  };

  const handleDeleteProject = async (id: string) => {
    await deleteProjectFromDb(id);
    const list = await listProjectsFromDb();
    setSavedProjects(list);
    if (id === projectId && list[0]) {
      handleSelectProject(list[0]);
    }
  };

  const handleExportCurrentJson = () => {
    const json = exportProjectToJsonString({
      topic,
      audience,
      subject,
      gradeLevel,
      genMode,
      selectedStyleId,
      storyboard,
      customHtml,
    });
    const safeName = (storyboard.title || "project").replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 40);
    triggerFileDownload(new Blob([json], { type: "application/json;charset=utf-8" }), `${safeName}.explainer.json`);
  };

  const handleImportJsonFile = (rawText: string) => {
    const imported = parsePortableProjectJson(rawText);
    clearOldVoiceClips(voiceClips);
    setVoiceClips({});
    setProjectId(`proj-${Date.now()}`);
    setTopic(imported.topic);
    setAudience(imported.audience);
    if (imported.subject) setSubject(imported.subject);
    if (imported.gradeLevel) setGradeLevel(imported.gradeLevel);
    setGenMode(imported.genMode);
    setSelectedStyleId(imported.selectedStyleId);
    setAspect(imported.storyboard.aspect);
    setLang(imported.storyboard.lang);
    setCustomHtml(imported.customHtml || "");
    commitStoryboard(imported.storyboard);
    setActiveBeatId(imported.storyboard.beats[0]?.id || "");
    setStatusMessage(`프로젝트 "${imported.storyboard.title}" JSON을 성공적으로 불러왔습니다.`);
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
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                <GraduationCap className="h-3 w-3" /> Edu Edition
              </span>
              <span className="font-mono-code hidden rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300 sm:inline-block">
                {settings.model}
              </span>
            </div>
            <p className="hidden text-[11px] text-zinc-500 xl:block">
              132 스타일 · 6대 스킨 · 18종 교육 아키타입 · HWPX/PPTX · 판서 · A4 학습지 통합 스튜디오
            </p>
          </div>
        </div>

        {/* Mode Toggle + Undo/Redo + Projects + API Key + Export */}
        <div className="flex items-center gap-1.5">
          {/* Undo / Redo */}
          <div className="hidden items-center gap-0.5 rounded-xl border border-zinc-800 bg-[#090B10] p-0.5 md:inline-flex">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30"
              title="실행 취소 (Cmd/Ctrl+Z)"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30"
              title="다시 실행 (Cmd/Ctrl+Shift+Z)"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setProjectModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#090B10] px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
            title="자동 저장된 프로젝트 목록 및 JSON 백업"
          >
            <FolderOpen className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden sm:inline">보관함 ({savedProjects.length})</span>
          </button>

          <div className="hidden items-center rounded-xl border border-zinc-800 bg-[#090B10] p-0.5 lg:inline-flex">
            <button
              type="button"
              onClick={() => setGenMode("structured")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                genMode === "structured" ? "bg-zinc-800 text-sky-300" : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Track A: 검증된 14종 Scene-Graph JSON → 6대 스킨 컴파일 (무깜빡 실시간 편집)"
            >
              <Layers className="h-3.5 w-3.5" /> Track A
            </button>
            <button
              type="button"
              onClick={() => setGenMode("custom-code")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                genMode === "custom-code" ? "bg-zinc-800 text-violet-300" : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Track B: Gemini가 커스텀 ExplainerStage HTML 코드를 직접 생성 + 자율 QA 치유"
            >
              <Code2 className="h-3.5 w-3.5" /> Track B
            </button>
          </div>

          <button
            type="button"
            onClick={() => setApiModalOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
              settings.apiKey
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15"
                : "border-amber-500/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{settings.apiKey ? "API 연결됨" : "API Key"}</span>
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
          >
            <Download className="h-3.5 w-3.5" /> 내보내기
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Education Composer Sidebar */}
        <aside className="flex w-full shrink-0 flex-col border-b border-zinc-800/90 bg-[#0E1118] lg:w-[335px] lg:border-b-0 lg:border-r">
          <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
            {/* Topic Input + 4 Built-in Samples */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-200">수업 개념 또는 설명 주제</label>
                <div className="flex gap-1.5 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => loadSampleDemo("classroomV2")}
                    className="font-bold text-amber-300 hover:underline"
                    title="캐릭터 Q&A · 수학 그래프 · 순환도 · 벤 다이어그램 · 퀴즈 쇼케이스"
                  >
                    교실v2
                  </button>
                  <span className="text-zinc-700">·</span>
                  <button
                    type="button"
                    onClick={() => loadSampleDemo("photosynthesis")}
                    className="font-semibold text-emerald-400 hover:underline"
                  >
                    광합성
                  </button>
                  <span className="text-zinc-700">·</span>
                  <button
                    type="button"
                    onClick={() => loadSampleDemo("submarineCable")}
                    className="font-medium text-sky-400 hover:underline"
                  >
                    해저망
                  </button>
                  <span className="text-zinc-700">·</span>
                  <button
                    type="button"
                    onClick={() => loadSampleDemo("quantum")}
                    className="font-medium text-sky-400 hover:underline"
                  >
                    양자
                  </button>
                </div>
              </div>
              <textarea
                rows={3}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="예: 식물의 광합성 원리와 반응식을 중학생 눈높이로 퀴즈와 함께 설명해줘"
                className="w-full resize-none rounded-xl border border-zinc-700/80 bg-[#090B10] p-2.5 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
              />

              {/* Multi-Source Ingest Trigger + Attached Badge */}
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSourceModalOpen(true)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700/90 bg-[#131722] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-sky-500/50 hover:text-sky-200"
                >
                  <BookOpen className="h-3.5 w-3.5 text-sky-400" />
                  {attachedSource ? "첨부 자료 변경" : "HWPX · PPTX · DOCX · GitHub 첨부"}
                </button>
              </div>

              {attachedSource && (
                <div className="mt-2 flex items-start justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2 text-[11px] text-emerald-200">
                  <div className="min-w-0">
                    <div className="truncate font-bold">
                      {attachedSource.kind === "github" ? "GitHub · " : "문서 · "}
                      {attachedSource.title}
                    </div>
                    <div className="truncate text-[10px] text-emerald-300/80">{attachedSource.summaryPreview}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedSource(null)}
                    className="text-emerald-300 hover:text-white"
                    title="첨부 제거"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Quick Curriculum Prompts */}
              <div className="mt-2 flex flex-wrap gap-1">
                {EXAMPLE_PROMPTS_KO.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setTopic(ex.topic);
                      setSelectedStyleId(ex.styleId);
                      setSubject(ex.subject);
                      setGradeLevel(ex.gradeLevel);
                    }}
                    className="rounded-md border border-zinc-800 bg-[#131722] px-2 py-0.5 text-[10.5px] font-medium text-zinc-300 transition hover:border-sky-500/40 hover:text-sky-200"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Education Grade & Subject Presets */}
            <div className="space-y-2 rounded-xl border border-zinc-800/90 bg-[#0A0C12] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-emerald-300">수업 대상 · 교과</span>
                <div className="flex items-center gap-2">
                  <label className="flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-zinc-300">
                    <input
                      type="checkbox"
                      checked={includeQuiz}
                      onChange={(e) => setIncludeQuiz(e.target.checked)}
                      className="accent-emerald-400"
                    />
                    퀴즈
                  </label>
                  <label className="flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-sky-300">
                    <input
                      type="checkbox"
                      checked={dialogueMode}
                      onChange={(e) => setDialogueMode(e.target.checked)}
                      className="accent-sky-400"
                    />
                    2인 대화
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {EDUCATION_GRADE_PRESETS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setGradeLevel(g.label);
                      setAudience(g.audience);
                    }}
                    className={`rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition ${
                      gradeLevel === g.label
                        ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                        : "border-zinc-800 bg-[#121622] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-[#121622] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-200 focus:border-sky-500 focus:outline-none"
              >
                {EDUCATION_SUBJECT_PRESETS.map((s) => (
                  <option key={s} value={s}>
                    교과 · {s}
                  </option>
                ))}
              </select>
            </div>

            {/* Selected Style Card + AI Recommender */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-200">비주얼 스타일 (132종 · 6대 스킨)</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={recommendingStyles}
                    onClick={handleRecommendStyles}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200 disabled:opacity-50"
                    title="주제에 맞는 최적 스타일 3종 AI 자동 추천"
                  >
                    {recommendingStyles ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                    AI 추천
                  </button>
                  <button
                    type="button"
                    onClick={() => setStyleModalOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300"
                  >
                    <Palette className="h-3 w-3" /> 갤러리
                  </button>
                </div>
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
                  <div className="truncate text-[10px] font-semibold text-sky-400">{livePayload.theme.skinLabelKo}</div>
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

              {/* AI Style Recommendations Chips */}
              {styleRecommendations.length > 0 && (
                <div className="mt-2 space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/8 p-2">
                  <div className="text-[10px] font-bold text-amber-300">AI 추천 Top 3 스타일</div>
                  {styleRecommendations.map((rec) => {
                    const st = CATALOG.styles.find((s) => s.id === rec.styleId);
                    if (!st) return null;
                    const active = st.id === selectedStyleId;
                    return (
                      <button
                        key={rec.styleId}
                        type="button"
                        onClick={() => {
                          setSelectedStyleId(st.id);
                          commitStoryboard({ ...storyboard, styleId: st.id, bgm: st.bgm as ExplainerStoryboard["bgm"] });
                        }}
                        className={`w-full rounded-lg border p-1.5 text-left transition ${
                          active
                            ? "border-amber-400 bg-amber-400/15"
                            : "border-zinc-800 bg-[#0D1017] hover:border-zinc-700"
                        }`}
                      >
                        <div className="text-[11px] font-bold text-zinc-100">{st.titleEn}</div>
                        <div className="text-[10px] text-zinc-400">{rec.reasonKo}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Language & Duration */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-400">언어</label>
                <div className="grid grid-cols-3 gap-0.5 rounded-xl border border-zinc-800 bg-[#090B10] p-1">
                  {(
                    [
                      { id: "ko", label: "한" },
                      { id: "en", label: "EN" },
                      { id: "ja", label: "日" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setLang(item.id)}
                      className={`rounded-lg py-1 text-[11px] font-bold ${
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
                  className="w-full rounded-xl border border-zinc-800 bg-[#090B10] px-2 py-1.5 text-xs font-semibold text-zinc-200 focus:border-sky-500 focus:outline-none"
                >
                  <option value={18}>18초 (도입 훅)</option>
                  <option value={32}>32초 (개념+퀴즈)</option>
                  <option value={45}>45초 (표준 수업)</option>
                  <option value={60}>60초 (심층 해설)</option>
                </select>
              </div>
            </div>

            {/* TTS & Bridge quick summary */}
            <div className="space-y-1.5 rounded-xl border border-zinc-800/80 bg-[#0A0C12] p-2.5 text-[11px] text-zinc-400">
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
                  {bridgeConnected ? "로컬 1080p FFmpeg + 웹" : "브라우저 WebCodecs + ZIP"}
                </span>
              </div>
              {lastTokenUsage !== null && (
                <div className="flex items-center justify-between border-t border-zinc-800/80 pt-1.5">
                  <span>누적 호출 토큰</span>
                  <span className="font-mono-code text-zinc-300">{lastTokenUsage.toLocaleString()} tok</span>
                </div>
              )}
            </div>

            {/* Status & Error Alerts */}
            {statusMessage && (
              <div className="flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-2.5 text-xs leading-relaxed text-sky-200">
                {generating || isTranslating || isRepairing ? (
                  <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                )}
                <span>{statusMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs leading-relaxed text-rose-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>

          {/* Primary Generate / Abort Button */}
          <div className="flex gap-2 border-t border-zinc-800/90 p-3.5">
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-400 py-2.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/15 transition hover:from-sky-300 hover:to-indigo-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  AI 수업 영상 제작 중...
                </>
              ) : (
                <>
                  {genMode === "custom-code" ? <Wand2 className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                  {genMode === "custom-code" ? "커스텀 코드 영상 생성" : "수업 설명 영상 생성"}
                </>
              )}
            </button>
            {generating && (
              <button
                type="button"
                onClick={() => generateAbortRef.current?.abort()}
                className="inline-flex items-center justify-center rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 text-rose-300 hover:bg-rose-500/25"
                title="생성 중단"
              >
                <StopCircle className="h-4 w-4" />
              </button>
            )}
          </div>
        </aside>

        {/* Center Stage Preview */}
        <main className="flex min-h-[380px] flex-1 flex-col overflow-hidden">
          <StagePreviewPlayer
            ref={playerRef}
            html={iframePreviewHtml}
            storyboard={storyboard}
            voiceClips={voiceClips}
            ttsProvider={settings.ttsProvider}
            aspect={aspect}
            showCaptions={showCaptions}
            captionStyle={storyboard.captionStyle || "modern_box"}
            skinLabel={livePayload.theme.skinLabelKo}
            stageErrors={stageErrors}
            onAspectChange={(nextAspect) => {
              setAspect(nextAspect);
              commitStoryboard({ ...storyboard, aspect: nextAspect });
            }}
            onToggleCaptions={() => setShowCaptions((v) => !v)}
            onCaptionStyleChange={(nextStyle: CaptionStyle) => {
              commitStoryboard({ ...storyboard, captionStyle: nextStyle });
            }}
            onActiveBeatChange={setActiveBeatId}
            onStageError={(msg) => setStageErrors((prev) => [...prev.slice(-9), msg])}
          />
        </main>

        {/* Right Full Storyboard / Lesson Guide / Code Inspector */}
        <aside className="flex w-full shrink-0 flex-col border-t border-zinc-800/90 bg-[#0E1118] lg:w-[370px] lg:border-l lg:border-t-0">
          <StoryboardEditor
            mode={genMode}
            storyboard={storyboard}
            activeBeatId={activeBeatId}
            voiceClips={voiceClips}
            customHtml={customHtml}
            stageErrors={stageErrors}
            isRepairingCode={isRepairing}
            isTranslating={isTranslating}
            rewritingBeatId={rewritingBeatId}
            onChangeStoryboard={commitStoryboard}
            onChangeCustomHtml={(html) => {
              setStageErrors([]);
              setCustomHtml(html);
            }}
            onSeekToBeat={(beat) => playerRef.current?.seekTo(beat.startSec + 0.12)}
            onRegenerateBeatAudio={settings.apiKey ? handleRegenerateBeatAudio : undefined}
            onRecordBeatAudio={handleRecordBeatAudio}
            onRewriteBeatWithAi={settings.apiKey ? handleRewriteBeatWithAi : undefined}
            onTranslateStoryboard={settings.apiKey ? handleTranslateStoryboard : undefined}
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

      <Suspense fallback={null}>
        {styleModalOpen && (
          <StyleGalleryModal
            open={styleModalOpen}
            styles={CATALOG.styles}
            selectedId={selectedStyle.id}
            onSelect={(style) => {
              setSelectedStyleId(style.id);
              commitStoryboard({ ...storyboard, styleId: style.id, bgm: style.bgm as ExplainerStoryboard["bgm"] });
            }}
            onClose={() => setStyleModalOpen(false)}
          />
        )}

        {sourceModalOpen && (
          <SourceIngestModal
            open={sourceModalOpen}
            onClose={() => setSourceModalOpen(false)}
            onApplySource={(src) => {
              setAttachedSource(src);
              setTopic(src.suggestedTopic);
              if (src.suggestedStyleId) setSelectedStyleId(src.suggestedStyleId);
              if (src.suggestedSubject) setSubject(src.suggestedSubject);
              setStatusMessage(`참고 자료 "${src.title}"이 첨부되었습니다. [수업 설명 영상 생성]을 눌러 반영하세요.`);
            }}
          />
        )}

        {projectModalOpen && (
          <ProjectDrawerModal
            open={projectModalOpen}
            projects={savedProjects}
            activeProjectId={projectId}
            onClose={() => setProjectModalOpen(false)}
            onSelectProject={handleSelectProject}
            onCreateNewProject={handleCreateNewProject}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
            onExportCurrentJson={handleExportCurrentJson}
            onImportJsonFile={handleImportJsonFile}
          />
        )}

        {exportModalOpen && (
          <ExportModal
            open={exportModalOpen}
            storyboard={storyboard}
            compiledHtml={compiledExportHtml}
            serverHtml={compiledServerHtml}
            voiceClips={voiceClips}
            bridgeConnected={bridgeConnected}
            bridgeUrl={settings.bridgeUrl}
            getIframe={() => playerRef.current?.getIframe() || null}
            onClose={() => setExportModalOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
