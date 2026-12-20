import { useEffect, useRef, useState, useCallback, forwardRef, useImperativeHandle } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Monitor,
  Smartphone,
  ShieldCheck,
  AlertTriangle,
  Subtitles,
  Maximize2,
  Minimize2,
  Music,
  Sparkles,
  PenTool,
  Highlighter,
  Crosshair,
  Eraser,
  PauseCircle,
  CheckCircle2,
  Gauge,
} from "lucide-react";
import {
  CAPTION_STYLES,
  CAPTION_STYLE_LABELS_KO,
  type CaptionStyle,
  type ExplainerStoryboard,
} from "../engine/sceneSchema";
import type { CompiledStagePayload } from "../engine/sceneCompiler";
import { speakBeatWithWebSpeech, stopWebSpeech, type BeatAudioClip, type TtsProvider } from "../engine/geminiTts";
import { scheduleSfxOnContext, startLivePreviewBgm, type LiveBgmHandle } from "../engine/webAudioSynth";

export interface StagePreviewHandle {
  getIframe: () => HTMLIFrameElement | null;
  seekTo: (sec: number) => void;
  pause: () => void;
  updatePayload: (payload: CompiledStagePayload) => void;
  runFullReadcheck: () => ReadcheckSummary;
}

export interface ReadcheckSummary {
  passed: boolean;
  checkedFrames: number;
  issueCount: number;
  issues: string[];
}

type DrawTool = "none" | "pen" | "highlighter" | "laser";

interface StagePreviewPlayerProps {
  html: string;
  storyboard: ExplainerStoryboard;
  voiceClips: Record<string, BeatAudioClip>;
  ttsProvider: TtsProvider;
  aspect: "16:9" | "9:16";
  showCaptions: boolean;
  captionStyle: CaptionStyle;
  skinLabel?: string;
  stageErrors: string[];
  onAspectChange: (aspect: "16:9" | "9:16") => void;
  onToggleCaptions: () => void;
  onCaptionStyleChange: (style: CaptionStyle) => void;
  onActiveBeatChange?: (beatId: string) => void;
  onStageError?: (message: string) => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, "0")}:${rem.toFixed(1).padStart(4, "0")}`;
}

export const StagePreviewPlayer = forwardRef<StagePreviewHandle, StagePreviewPlayerProps>(
  function StagePreviewPlayer(
    {
      html,
      storyboard,
      voiceClips,
      ttsProvider,
      aspect,
      showCaptions,
      captionStyle,
      skinLabel,
      stageErrors,
      onAspectChange,
      onToggleCaptions,
      onCaptionStyleChange,
      onActiveBeatChange,
      onStageError,
    },
    ref
  ) {
    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const theaterContainerRef = useRef<HTMLDivElement | null>(null);
    const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const [playing, setPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(1.6);
    const [muted, setMuted] = useState(false);
    const [bgmEnabled, setBgmEnabled] = useState(true);
    const [playbackRate, setPlaybackRate] = useState<number>(1);
    const [quizHoldMode, setQuizHoldMode] = useState(true);
    const [quizHeldBeatId, setQuizHeldBeatId] = useState<string | null>(null);
    const [stageReady, setStageReady] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [qaResult, setQaResult] = useState<ReadcheckSummary | null>(null);

    // Live classroom annotation state
    const [drawTool, setDrawTool] = useState<DrawTool>("none");
    const [drawColor, setDrawColor] = useState<string>("#FACC15");
    const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
    const isDrawingRef = useRef(false);

    const timeRef = useRef(1.6);
    const playingRef = useRef(false);
    const rateRef = useRef(1);
    const quizHoldRef = useRef(true);
    const heldQuizzesDoneRef = useRef<Set<string>>(new Set());
    const audioCtxRef = useRef<AudioContext | null>(null);
    const liveBgmRef = useRef<LiveBgmHandle | null>(null);
    const activeAudioElRef = useRef<HTMLAudioElement | null>(null);
    const triggeredBeatsRef = useRef<Set<string>>(new Set());
    const triggeredSfxRef = useRef<Set<string>>(new Set());
    const lastBeatIdRef = useRef<string>("");

    useEffect(() => {
      rateRef.current = playbackRate;
      if (activeAudioElRef.current) {
        activeAudioElRef.current.playbackRate = playbackRate;
      }
    }, [playbackRate]);

    useEffect(() => {
      quizHoldRef.current = quizHoldMode;
    }, [quizHoldMode]);

    const totalDur = Math.max(1, storyboard.totalDurationSec);

    const stopAllAudio = useCallback(() => {
      if (activeAudioElRef.current) {
        activeAudioElRef.current.pause();
        activeAudioElRef.current = null;
      }
      if (liveBgmRef.current) {
        liveBgmRef.current.stop();
        liveBgmRef.current = null;
      }
      stopWebSpeech();
    }, []);

    const clearAnnotationCanvas = useCallback(() => {
      const c = drawCanvasRef.current;
      if (!c) return;
      const ctx = c.getContext("2d");
      ctx?.clearRect(0, 0, c.width, c.height);
    }, []);

    const seekIframe = useCallback(
      (t: number) => {
        const clamped = Math.max(0, Math.min(totalDur - 0.001, t));
        timeRef.current = clamped;
        setCurrentTime(clamped);

        const win = iframeRef.current?.contentWindow as (Window & { seekTo?: (sec: number) => void }) | null;
        if (win && typeof win.seekTo === "function") {
          win.seekTo(clamped);
        } else {
          iframeRef.current?.contentWindow?.postMessage({ type: "seek", time: clamped }, "*");
        }

        const activeBeat =
          storyboard.beats.find(
            (b, idx) => clamped >= b.startSec && (clamped < b.endSec || idx === storyboard.beats.length - 1)
          ) || storyboard.beats[0];
        if (activeBeat && activeBeat.id !== lastBeatIdRef.current) {
          lastBeatIdRef.current = activeBeat.id;
          onActiveBeatChange?.(activeBeat.id);
        }
      },
      [storyboard.beats, totalDur, onActiveBeatChange]
    );

    const runReadcheckInternal = useCallback((): ReadcheckSummary => {
      const win = iframeRef.current?.contentWindow as (Window & {
        __EXPLAINER_READCHECK__?: (t: number) => {
          textCount: number;
          outOfBounds: Array<{ text: string }>;
          overlaps: Array<{ a: string; b: string; iou: number }>;
        };
      }) | null;

      if (!win || typeof win.__EXPLAINER_READCHECK__ !== "function") {
        return {
          passed: false,
          checkedFrames: 0,
          issueCount: 1,
          issues: ["스테이지가 아직 로드되지 않았습니다."],
        };
      }

      const issues: string[] = [];
      let checked = 0;
      for (const beat of storyboard.beats) {
        const sampleT = Number(((beat.startSec + beat.endSec) / 2).toFixed(2));
        const res = win.__EXPLAINER_READCHECK__(sampleT);
        checked++;
        for (const oob of res.outOfBounds || []) {
          issues.push(`[${beat.chapterTitle}] 화면 이탈: "${oob.text}"`);
        }
        for (const ov of res.overlaps || []) {
          issues.push(`[${beat.chapterTitle}] 텍스트 겹침(${Math.round(ov.iou * 100)}%): "${ov.a}" ↔ "${ov.b}"`);
        }
      }
      seekIframe(timeRef.current);
      return {
        passed: issues.length === 0,
        checkedFrames: checked,
        issueCount: issues.length,
        issues,
      };
    }, [storyboard.beats, seekIframe]);

    useImperativeHandle(
      ref,
      () => ({
        getIframe: () => iframeRef.current,
        seekTo: (sec: number) => {
          setPlaying(false);
          playingRef.current = false;
          setQuizHeldBeatId(null);
          stopAllAudio();
          triggeredBeatsRef.current.clear();
          triggeredSfxRef.current.clear();
          seekIframe(sec);
        },
        pause: () => {
          setPlaying(false);
          playingRef.current = false;
          stopAllAudio();
        },
        updatePayload: (payload: CompiledStagePayload) => {
          iframeRef.current?.contentWindow?.postMessage({ type: "updatePayload", payload }, "*");
        },
        runFullReadcheck: () => {
          setPlaying(false);
          const summary = runReadcheckInternal();
          setQaResult(summary);
          return summary;
        },
      }),
      [seekIframe, stopAllAudio, runReadcheckInternal]
    );

    useEffect(() => {
      setStageReady(false);
      setQaResult(null);
      setPlaying(false);
      playingRef.current = false;
      setQuizHeldBeatId(null);
      stopAllAudio();
      triggeredBeatsRef.current.clear();
      triggeredSfxRef.current.clear();
      heldQuizzesDoneRef.current.clear();
    }, [html, stopAllAudio]);

    useEffect(() => {
      const onMessage = (ev: MessageEvent) => {
        if (ev.data?.type === "stageReady") {
          setStageReady(true);
          iframeRef.current?.contentWindow?.postMessage({ type: "pause" }, "*");
          seekIframe(Math.min(timeRef.current, totalDur - 0.05));
        } else if (ev.data?.type === "stageError" && typeof ev.data.message === "string") {
          onStageError?.(ev.data.message);
        }
      };
      window.addEventListener("message", onMessage);
      return () => window.removeEventListener("message", onMessage);
    }, [seekIframe, totalDur, onStageError]);

    useEffect(() => {
      const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
      document.addEventListener("fullscreenchange", onFsChange);
      return () => document.removeEventListener("fullscreenchange", onFsChange);
    }, []);

    // Classroom keyboard shortcuts (Space, Left/Right, P=pen, H=highlighter, L=laser, C=clear)
    useEffect(() => {
      const onKeyDown = (ev: KeyboardEvent) => {
        const tag = (ev.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        const k = ev.key.toLowerCase();
        if (ev.code === "Space") {
          ev.preventDefault();
          setQuizHeldBeatId(null);
          setPlaying((p) => !p);
        } else if (ev.code === "ArrowRight") {
          ev.preventDefault();
          stopAllAudio();
          triggeredBeatsRef.current.clear();
          triggeredSfxRef.current.clear();
          seekIframe(timeRef.current + 0.5);
        } else if (ev.code === "ArrowLeft") {
          ev.preventDefault();
          stopAllAudio();
          triggeredBeatsRef.current.clear();
          triggeredSfxRef.current.clear();
          seekIframe(Math.max(0, timeRef.current - 0.5));
        } else if (k === "p" && !ev.metaKey && !ev.ctrlKey) {
          setDrawTool((t) => (t === "pen" ? "none" : "pen"));
        } else if (k === "h" && !ev.metaKey && !ev.ctrlKey) {
          setDrawTool((t) => (t === "highlighter" ? "none" : "highlighter"));
        } else if (k === "l" && !ev.metaKey && !ev.ctrlKey) {
          setDrawTool((t) => (t === "laser" ? "none" : "laser"));
        } else if (k === "c" && !ev.metaKey && !ev.ctrlKey) {
          clearAnnotationCanvas();
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [seekIframe, stopAllAudio, clearAnnotationCanvas]);

    // Playback loop with speed control, quiz auto-hold, synchronized audio, SFX, and dynamic ducking BGM
    useEffect(() => {
      playingRef.current = playing;
      if (!playing) {
        stopAllAudio();
        return;
      }

      if (!muted && !audioCtxRef.current) {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current?.state === "suspended") {
        audioCtxRef.current.resume().catch(() => {});
      }

      if (!muted && bgmEnabled && audioCtxRef.current) {
        liveBgmRef.current = startLivePreviewBgm(
          audioCtxRef.current,
          storyboard.bgm,
          Object.keys(voiceClips).length > 0
        );
      }

      let rafId = 0;
      let lastWall = performance.now();

      const step = (now: number) => {
        if (!playingRef.current) return;
        const dt = Math.min(0.1, (now - lastWall) / 1000) * rateRef.current;
        lastWall = now;
        const prevT = timeRef.current;
        const nextT = prevT + dt;

        // Classroom Quiz Auto-Hold right before answer reveal (55% of quiz beat)
        if (quizHoldRef.current) {
          for (const beat of storyboard.beats) {
            if (beat.archetype === "quiz-check" && !heldQuizzesDoneRef.current.has(beat.id)) {
              const dur = Math.max(1, beat.endSec - beat.startSec);
              const holdTime = beat.startSec + dur * 0.55;
              if (prevT < holdTime && nextT >= holdTime) {
                heldQuizzesDoneRef.current.add(beat.id);
                seekIframe(holdTime);
                setPlaying(false);
                playingRef.current = false;
                setQuizHeldBeatId(beat.id);
                stopAllAudio();
                return;
              }
            }
          }
        }

        if (nextT >= totalDur) {
          seekIframe(totalDur - 0.01);
          setPlaying(false);
          playingRef.current = false;
          stopAllAudio();
          return;
        }

        seekIframe(nextT);

        if (!muted) {
          let isVoiceActiveNow = false;
          for (const beat of storyboard.beats) {
            const voiceStart = beat.startSec + 0.08;
            const clip = voiceClips[beat.id];
            if (clip && nextT >= voiceStart && nextT <= voiceStart + clip.durationSec) {
              isVoiceActiveNow = true;
            }

            if (!triggeredBeatsRef.current.has(beat.id) && nextT >= voiceStart && nextT < beat.endSec - 0.4) {
              triggeredBeatsRef.current.add(beat.id);
              if (clip) {
                if (activeAudioElRef.current) activeAudioElRef.current.pause();
                const el = new Audio(clip.blobUrl);
                el.playbackRate = rateRef.current;
                const offset = Math.max(0, nextT - voiceStart);
                if (offset > 0.15 && offset < clip.durationSec) {
                  el.currentTime = offset;
                }
                activeAudioElRef.current = el;
                el.play().catch(() => {});
              } else if (ttsProvider === "browser") {
                speakBeatWithWebSpeech(beat.narration, storyboard.lang, rateRef.current);
              }
            }

            for (let si = 0; si < beat.sfx.length; si++) {
              const ev = beat.sfx[si];
              const key = `${beat.id}-${si}`;
              const evT = beat.startSec + ev.offsetSec;
              if (!triggeredSfxRef.current.has(key) && nextT >= evT && prevT <= evT + 0.15) {
                triggeredSfxRef.current.add(key);
                if (audioCtxRef.current) {
                  scheduleSfxOnContext(
                    audioCtxRef.current,
                    audioCtxRef.current.destination,
                    ev.type,
                    audioCtxRef.current.currentTime,
                    0.22
                  );
                }
              }
            }
          }
          liveBgmRef.current?.setDucked(isVoiceActiveNow);
        }

        rafId = requestAnimationFrame(step);
      };

      rafId = requestAnimationFrame(step);
      return () => {
        cancelAnimationFrame(rafId);
        if (liveBgmRef.current) {
          liveBgmRef.current.stop();
          liveBgmRef.current = null;
        }
      };
    }, [playing, muted, bgmEnabled, totalDur, storyboard, voiceClips, ttsProvider, seekIframe, stopAllAudio]);

    // Live Annotation Pointer Handlers
    const getCanvasPoint = (ev: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = drawCanvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
        y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
        relX: ev.clientX - rect.left,
        relY: ev.clientY - rect.top,
      };
    };

    const handlePointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
      if (drawTool === "none" || drawTool === "laser") return;
      const canvas = drawCanvasRef.current;
      if (!canvas) return;
      canvas.setPointerCapture(ev.pointerId);
      isDrawingRef.current = true;
      const pt = getCanvasPoint(ev);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (drawTool === "highlighter") {
        ctx.strokeStyle = drawColor;
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = 28;
      } else {
        ctx.strokeStyle = drawColor;
        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 6;
      }
    };

    const handlePointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
      if (drawTool === "laser") {
        const pt = getCanvasPoint(ev);
        setLaserPos({ x: pt.relX, y: pt.relY });
        return;
      }
      if (!isDrawingRef.current || drawTool === "none") return;
      const canvas = drawCanvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      const pt = getCanvasPoint(ev);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    };

    const handlePointerUp = () => {
      isDrawingRef.current = false;
    };

    const togglePlay = () => {
      if (playing) {
        setPlaying(false);
      } else {
        setQuizHeldBeatId(null);
        if (timeRef.current >= totalDur - 0.15) {
          triggeredBeatsRef.current.clear();
          triggeredSfxRef.current.clear();
          heldQuizzesDoneRef.current.clear();
          seekIframe(0);
        }
        setPlaying(true);
      }
    };

    const handleRevealHeldQuiz = () => {
      if (!quizHeldBeatId) return;
      const beat = storyboard.beats.find((b) => b.id === quizHeldBeatId);
      setQuizHeldBeatId(null);
      if (beat) {
        const dur = Math.max(1, beat.endSec - beat.startSec);
        seekIframe(beat.startSec + dur * 0.6);
      }
      setPlaying(true);
    };

    const handleRestart = () => {
      setPlaying(false);
      setQuizHeldBeatId(null);
      stopAllAudio();
      triggeredBeatsRef.current.clear();
      triggeredSfxRef.current.clear();
      heldQuizzesDoneRef.current.clear();
      seekIframe(0);
      setTimeout(() => setPlaying(true), 40);
    };

    const handleScrub = (val: number) => {
      setQuizHeldBeatId(null);
      stopAllAudio();
      triggeredBeatsRef.current.clear();
      triggeredSfxRef.current.clear();
      heldQuizzesDoneRef.current.clear();
      seekIframe(val);
    };

    const handleToggleFullscreen = async () => {
      if (!theaterContainerRef.current) return;
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        } else {
          await theaterContainerRef.current.requestFullscreen();
        }
      } catch {
        // ignore unsupported fullscreen
      }
    };

    const cycleCaptionStyle = () => {
      const idx = CAPTION_STYLES.indexOf(captionStyle);
      const next = CAPTION_STYLES[(idx + 1) % CAPTION_STYLES.length];
      onCaptionStyleChange(next);
    };

    const cycleSpeed = () => {
      const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
      const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
      setPlaybackRate(next);
    };

    const runInBrowserReadcheck = () => {
      setPlaying(false);
      setQaResult(runReadcheckInternal());
    };

    const activeBeat =
      storyboard.beats.find(
        (b, idx) => currentTime >= b.startSec && (currentTime < b.endSec || idx === storyboard.beats.length - 1)
      ) || storyboard.beats[0];

    return (
      <div ref={theaterContainerRef} className="flex h-full flex-col bg-[#07090D]">
        {/* Top Stage Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-[#0E1118] px-4 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-bold text-zinc-200">{storyboard.title}</span>
            {activeBeat && (
              <span className="hidden rounded-md bg-zinc-800/90 px-2 py-0.5 text-[11px] font-medium text-sky-300 sm:inline-block">
                {activeBeat.chapterTitle}
              </span>
            )}
            {skinLabel && (
              <span className="hidden items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900/90 px-2 py-0.5 text-[10px] font-semibold text-zinc-400 xl:inline-flex">
                <Sparkles className="h-2.5 w-2.5 text-amber-400" /> {skinLabel}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Aspect switcher */}
            <div className="inline-flex rounded-lg border border-zinc-800 bg-[#090B10] p-0.5">
              <button
                type="button"
                onClick={() => onAspectChange("16:9")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  aspect === "16:9" ? "bg-sky-500 text-slate-950" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Monitor className="h-3 w-3" /> 16:9
              </button>
              <button
                type="button"
                onClick={() => onAspectChange("9:16")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  aspect === "9:16" ? "bg-sky-500 text-slate-950" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Smartphone className="h-3 w-3" /> 9:16
              </button>
            </div>

            {/* Classroom Quiz Auto-Hold Toggle */}
            <button
              type="button"
              onClick={() => setQuizHoldMode((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                quizHoldMode
                  ? "border-emerald-500/45 bg-emerald-500/14 text-emerald-300"
                  : "border-zinc-800 bg-[#090B10] text-zinc-400 hover:text-zinc-200"
              }`}
              title="퀴즈 장면에서 정답 공개 직전 자동 일시정지 (교실 토론용)"
            >
              <PauseCircle className="h-3.5 w-3.5" /> 퀴즈 대기
            </button>

            {/* Live Annotation Tools */}
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-[#090B10] p-0.5">
              <button
                type="button"
                onClick={() => setDrawTool((t) => (t === "pen" ? "none" : "pen"))}
                className={`rounded-md p-1 transition ${
                  drawTool === "pen" ? "bg-amber-400 text-slate-950" : "text-zinc-400 hover:text-zinc-200"
                }`}
                title="실시간 판서 펜 (단축키 P)"
              >
                <PenTool className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDrawTool((t) => (t === "highlighter" ? "none" : "highlighter"))}
                className={`rounded-md p-1 transition ${
                  drawTool === "highlighter" ? "bg-amber-400 text-slate-950" : "text-zinc-400 hover:text-zinc-200"
                }`}
                title="형광펜 밑줄 (단축키 H)"
              >
                <Highlighter className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDrawTool((t) => (t === "laser" ? "none" : "laser"))}
                className={`rounded-md p-1 transition ${
                  drawTool === "laser" ? "bg-rose-500 text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
                title="레이저 포인터 (단축키 L)"
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>
              {drawTool !== "none" && drawTool !== "laser" && (
                <div className="mx-1 flex items-center gap-1">
                  {["#FACC15", "#F43F5E", "#38BDF8"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setDrawColor(c)}
                      className={`h-3.5 w-3.5 rounded-full border ${
                        drawColor === c ? "scale-110 border-white" : "border-white/30"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={clearAnnotationCanvas}
                className="rounded-md p-1 text-zinc-400 hover:text-rose-300"
                title="판서 모두 지우기 (단축키 C)"
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleCaptions}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                showCaptions
                  ? "border-sky-500/40 bg-sky-500/12 text-sky-300"
                  : "border-zinc-800 bg-[#090B10] text-zinc-400 hover:text-zinc-200"
              }`}
              title="자막 표시 전환"
            >
              <Subtitles className="h-3.5 w-3.5" /> 자막
            </button>

            {showCaptions && (
              <button
                type="button"
                onClick={cycleCaptionStyle}
                className="hidden rounded-lg border border-zinc-800 bg-[#090B10] px-2 py-1 text-[10.5px] font-medium text-zinc-300 hover:border-zinc-600 xl:inline-flex"
                title="자막 스타일 변경 (클릭하여 순환)"
              >
                {CAPTION_STYLE_LABELS_KO[captionStyle]}
              </button>
            )}

            <button
              type="button"
              onClick={runInBrowserReadcheck}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#090B10] px-2 py-1 text-[11px] font-semibold text-zinc-300 hover:border-emerald-500/50 hover:text-emerald-300"
              title="ExplainerStage 텍스트 겹침·안전 영역 자동 검사"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Readcheck
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#090B10] px-2 py-1 text-[11px] font-semibold text-zinc-300 hover:border-sky-500/50 hover:text-sky-300"
              title="교실 발표용 전체화면 (Space: 재생/정지, P/H/L: 판서·레이저)"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">{isFullscreen ? "창 모드" : "수업 발표"}</span>
            </button>
          </div>
        </div>

        {/* Stage Runtime Error Banner */}
        {stageErrors.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-b border-rose-500/35 bg-rose-500/12 px-4 py-1.5 text-xs text-rose-200">
            <span className="truncate">
              <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5 text-rose-400" />
              스테이지 런타임 오류 {stageErrors.length}건 감지: {stageErrors[stageErrors.length - 1]}
            </span>
          </div>
        )}

        {/* QA Banner if run */}
        {qaResult && (
          <div
            className={`flex items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
              qaResult.passed
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-200"
            }`}
          >
            <div className="flex items-center gap-2">
              {qaResult.passed ? (
                <ShieldCheck className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>
                {qaResult.passed
                  ? `Readcheck QA 통과 (${qaResult.checkedFrames}개 장면 검사 · 화면 이탈 0건 · 텍스트 겹침 0건)`
                  : `Readcheck 경고 ${qaResult.issueCount}건: ${qaResult.issues[0]}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setQaResult(null)}
              className="text-[11px] underline opacity-80 hover:opacity-100"
            >
              닫기
            </button>
          </div>
        )}

        {/* Theater Stage Area with Live Annotation Overlay & Quiz Hold Banner */}
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-[#07090D] p-3 sm:p-5">
          <div
            className={`relative overflow-hidden rounded-xl border border-zinc-800 bg-black shadow-2xl transition-all duration-200 ${
              aspect === "16:9"
                ? "aspect-video w-full max-w-[1100px] max-h-full"
                : "aspect-[9/16] h-full max-h-[700px]"
            }`}
          >
            <iframe
              ref={iframeRef}
              title="ExplainerStage Preview"
              srcDoc={html}
              className="h-full w-full border-0"
              sandbox="allow-scripts allow-same-origin"
            />

            {/* Transparent Classroom Live Annotation Canvas */}
            <canvas
              ref={drawCanvasRef}
              width={aspect === "16:9" ? 1920 : 1080}
              height={aspect === "16:9" ? 1080 : 1920}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => {
                handlePointerUp();
                setLaserPos(null);
              }}
              className={`absolute inset-0 h-full w-full touch-none ${
                drawTool === "none" ? "pointer-events-none" : drawTool === "laser" ? "cursor-none" : "cursor-crosshair"
              }`}
            />

            {/* Red Laser Pointer Dot */}
            {drawTool === "laser" && laserPos && (
              <div
                className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 shadow-[0_0_16px_6px_rgba(244,63,94,0.85)]"
                style={{ left: laserPos.x, top: laserPos.y }}
              />
            )}

            {/* Classroom Quiz Auto-Hold Floating Reveal Action */}
            {quizHeldBeatId && (
              <div className="absolute inset-x-0 bottom-6 flex justify-center px-4">
                <button
                  type="button"
                  onClick={handleRevealHeldQuiz}
                  className="inline-flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-2xl shadow-emerald-500/40 transition hover:scale-105 hover:bg-emerald-400"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  학생 토의 완료 · 정답 공개 & 계속 재생
                </button>
              </div>
            )}

            {!stageReady && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 text-xs text-zinc-400">
                ExplainerStage 렌더링 엔진 초기화 중...
              </div>
            )}
          </div>
        </div>

        {/* Transport & Timeline Controls */}
        <div className="border-t border-zinc-800/90 bg-[#0E1118] px-4 py-2.5">
          {/* Chapter timeline bar */}
          <div className="mb-2 flex items-center gap-1">
            {storyboard.beats.map((b) => {
              const widthPct = ((b.endSec - b.startSec) / totalDur) * 100;
              const isActive = activeBeat?.id === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => handleScrub(b.startSec + 0.05)}
                  style={{ width: `${widthPct}%` }}
                  className={`group relative h-6 overflow-hidden rounded-md border px-2 text-left text-[10px] font-semibold transition ${
                    isActive
                      ? "border-sky-500/70 bg-sky-500/20 text-sky-200"
                      : "border-zinc-800 bg-[#141824] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  }`}
                  title={`${b.chapterTitle} (${b.startSec}s - ${b.endSec}s)`}
                >
                  <span className="block truncate">{b.chapterTitle}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-slate-950 transition hover:bg-sky-400"
              aria-label={playing ? "일시정지" : "재생"}
              title="재생/일시정지 (Space)"
            >
              {playing ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 translate-x-0.5 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={handleRestart}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              title="처음부터 재생"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <input
              type="range"
              min={0}
              max={totalDur}
              step={0.05}
              value={currentTime}
              onChange={(e) => handleScrub(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-sky-500"
              aria-label="타임라인 스크러버"
            />

            <span className="font-mono-code shrink-0 text-xs text-zinc-400">
              {formatTime(currentTime)} <span className="text-zinc-600">/</span> {formatTime(totalDur)}
            </span>

            {/* Playback Speed Switcher */}
            <button
              type="button"
              onClick={cycleSpeed}
              className="font-mono-code inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-800 bg-[#090B10] px-2 text-[11px] font-bold text-zinc-300 hover:border-sky-500/40 hover:text-sky-300"
              title="재생 배속 변경 (0.75x ~ 1.5x)"
            >
              <Gauge className="h-3 w-3 text-sky-400" /> {playbackRate}x
            </button>

            <button
              type="button"
              onClick={() => setBgmEnabled((v) => !v)}
              className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-semibold transition ${
                bgmEnabled
                  ? "border-sky-500/40 bg-sky-500/12 text-sky-300"
                  : "border-zinc-800 text-zinc-500 hover:text-zinc-300"
              }`}
              title="라이브 프리뷰 배경음악(BGM) 켜기/끄기"
            >
              <Music className="h-3 w-3" /> BGM
            </button>

            <button
              type="button"
              onClick={() => {
                setMuted((m) => !m);
                stopAllAudio();
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              title={muted ? "음소거 해제" : "음소거"}
            >
              {muted ? <VolumeX className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    );
  }
);
