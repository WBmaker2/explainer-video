import { Muxer, ArrayBufferTarget } from "mp4-muxer";
import { strToU8, zipSync } from "fflate";
import type { ExplainerStoryboard } from "./sceneSchema";
import { generateSrtFromStoryboard, type BeatAudioClip } from "./geminiTts";
import { audioBufferToWavBlob, renderMixedAudioTrack } from "./webAudioSynth";
import { buildPrintableWorksheetHtml } from "./worksheetGenerator";
import { buildWorksheetHwpxBytes } from "./hwpxWorksheetGenerator";

export interface BrowserExportProgress {
  phase: "preparing" | "audio" | "encoding" | "muxing" | "done";
  percent: number;
  message: string;
}

export interface BrowserExportOptions {
  iframe: HTMLIFrameElement;
  storyboard: ExplainerStoryboard;
  voiceClips: Record<string, BeatAudioClip>;
  fps?: number;
  includeAudio?: boolean;
  signal?: AbortSignal;
  onProgress?: (p: BrowserExportProgress) => void;
}

function getStageInternals(iframe: HTMLIFrameElement): {
  canvas: HTMLCanvasElement;
  glCanvas: HTMLCanvasElement | null;
  seekTo: (t: number) => void;
  duration: number;
} {
  const win = iframe.contentWindow as (Window & {
    seekTo?: (t: number) => void;
    DUR?: number;
    STAGE?: { glContainer?: HTMLElement };
  }) | null;
  const doc = iframe.contentDocument;
  if (!win || !doc) {
    throw new Error("프리뷰 스테이지 iframe에 접근할 수 없습니다.");
  }
  const canvas = doc.getElementById("explainer-canvas") as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error("ExplainerStage 캔버스를 찾을 수 없습니다.");
  }
  if (typeof win.seekTo !== "function") {
    throw new Error("스테이지의 window.seekTo(t)가 아직 초기화되지 않았습니다.");
  }

  // Detect optional WebGL/Three.js background canvas inside glContainer
  const glCanvas =
    (win.STAGE?.glContainer?.querySelector("canvas") as HTMLCanvasElement | null) ||
    (Array.from(doc.querySelectorAll("canvas")).find((c) => c !== canvas) as HTMLCanvasElement | null) ||
    null;

  return {
    canvas,
    glCanvas,
    seekTo: win.seekTo.bind(win),
    duration: win.DUR || 15,
  };
}

/**
 * Composites optional WebGL/Three.js backdrop + primary 2D ExplainerStage canvas
 * onto a clean even-dimension offscreen canvas for pixel-perfect export.
 */
function createFrameCompositor(
  canvas: HTMLCanvasElement,
  glCanvas: HTMLCanvasElement | null,
  width: number,
  height: number
): { getSource: () => HTMLCanvasElement } {
  const needsComposite = Boolean(glCanvas) || width !== canvas.width || height !== canvas.height;
  if (!needsComposite) {
    return { getSource: () => canvas };
  }
  const comp = document.createElement("canvas");
  comp.width = width;
  comp.height = height;
  const ctx = comp.getContext("2d")!;

  return {
    getSource: () => {
      ctx.clearRect(0, 0, width, height);
      if (glCanvas && glCanvas.width > 0 && glCanvas.height > 0) {
        try {
          ctx.drawImage(glCanvas, 0, 0, width, height);
        } catch {
          // Ignore tainted/unready WebGL buffer gracefully
        }
      }
      ctx.drawImage(canvas, 0, 0, width, height);
      return comp;
    },
  };
}

/**
 * Captures a crisp 1080p PNG poster/thumbnail from the active stage at a given timestamp.
 */
export async function captureStagePosterPng(
  iframe: HTMLIFrameElement,
  timeSec = 1.6
): Promise<Blob> {
  const { canvas, glCanvas, seekTo } = getStageInternals(iframe);
  seekTo(timeSec);
  const comp = createFrameCompositor(canvas, glCanvas, canvas.width, canvas.height);
  const src = comp.getSource();
  return new Promise<Blob>((resolve, reject) => {
    src.toBlob((blob) => {
      if (!blob) reject(new Error("썸네일 PNG 캡처에 실패했습니다."));
      else resolve(blob);
    }, "image/png");
  });
}

/**
 * Generates a classroom-ready Markdown lesson guide + YouTube chapters metadata
 * directly from the storyboard and education metadata.
 */
export function buildLessonGuideMarkdown(storyboard: ExplainerStoryboard): string {
  const lines: string[] = [];
  lines.push(`# ${storyboard.title}`);
  lines.push("");
  if (storyboard.education?.subject || storyboard.education?.gradeLevel) {
    lines.push(
      `- **교과 / 대상**: ${storyboard.education.subject || "일반 교과"} · ${storyboard.education.gradeLevel || "학생"}`
    );
  }
  lines.push(`- **영상 길이 / 비율**: ${storyboard.totalDurationSec.toFixed(1)}초 · ${storyboard.aspect}`);
  lines.push(`- **비주얼 스타일**: \`${storyboard.styleId}\``);
  lines.push("");

  if (storyboard.education?.learningObjectives?.length) {
    lines.push("## 학습 목표");
    storyboard.education.learningObjectives.forEach((obj, i) => {
      lines.push(`${i + 1}. ${obj}`);
    });
    lines.push("");
  }

  if (storyboard.education?.keyTerms?.length) {
    lines.push("## 핵심 개념 용어 사전");
    lines.push("| 용어 | 설명 |");
    lines.push("|---|---|");
    storyboard.education.keyTerms.forEach((kt) => {
      lines.push(`| **${kt.term}** | ${kt.definition} |`);
    });
    lines.push("");
  }

  lines.push("## 장면별 수업 흐름 및 타임스탬프");
  storyboard.beats.forEach((b, i) => {
    const mins = Math.floor(b.startSec / 60);
    const secs = Math.floor(b.startSec % 60);
    const ts = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    lines.push(`### ${ts} · ${b.chapterTitle} (${b.headline})`);
    if (b.subline) lines.push(`> ${b.subline}`);
    lines.push("");
    lines.push(`- **나레이션**: ${b.narration}`);
    if (b.archetype === "formula-breakdown" && b.data?.formulaExpression) {
      lines.push(`- **핵심 공식**: \`${b.data.formulaExpression}\``);
    }
    if (b.archetype === "quiz-check" && b.data?.quizOptions?.length) {
      lines.push("- **형성평가 퀴즈**:");
      const letters = ["A", "B", "C", "D"];
      b.data.quizOptions.forEach((opt, oi) => {
        const mark = oi === (b.data?.quizAnswerIndex ?? 0) ? " **(정답)**" : "";
        lines.push(`  - ${letters[oi]}. ${opt}${mark}`);
      });
      if (b.data.quizExplanation) {
        lines.push(`- **정답 해설**: ${b.data.quizExplanation}`);
      }
    }
    if (i < storyboard.beats.length - 1) lines.push("");
  });

  return lines.join("\n");
}

export function buildYoutubeChaptersText(storyboard: ExplainerStoryboard): string {
  const chapters = storyboard.beats
    .map((b) => {
      const mins = Math.floor(b.startSec / 60);
      const secs = Math.floor(b.startSec % 60);
      return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")} ${b.chapterTitle} - ${b.headline}`;
    })
    .join("\n");

  const objectives = storyboard.education?.learningObjectives?.length
    ? `\n\n[학습 목표]\n${storyboard.education.learningObjectives.map((o) => `• ${o}`).join("\n")}`
    : "";

  return `${storyboard.title}${objectives}\n\n[타임스탬프 챕터]\n${chapters}\n`;
}

/**
 * Deterministic frame-by-frame browser MP4 export using WebCodecs VideoEncoder + mp4-muxer,
 * with WebGL+2D compositing, encodeQueueSize backpressure control, and AbortSignal cancellation.
 */
export async function exportVideoInBrowser(
  opts: BrowserExportOptions
): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
  const fps = opts.fps || 30;
  const { canvas, glCanvas, seekTo, duration } = getStageInternals(opts.iframe);
  const totalDur = Math.max(2, opts.storyboard.totalDurationSec || duration);
  const width = canvas.width % 2 === 0 ? canvas.width : canvas.width - 1;
  const height = canvas.height % 2 === 0 ? canvas.height : canvas.height - 1;
  const compositor = createFrameCompositor(canvas, glCanvas, width, height);

  const canUseWebCodecs = typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";

  if (!canUseWebCodecs) {
    return exportWithMediaRecorderFallback(compositor, seekTo, totalDur, fps, opts.signal, opts.onProgress);
  }

  opts.onProgress?.({ phase: "preparing", percent: 2, message: "WebCodecs H.264 인코더 초기화 중..." });

  let audioBuffer: AudioBuffer | null = null;
  let audioSupported = false;
  if (opts.includeAudio !== false && typeof AudioEncoder !== "undefined" && typeof AudioData !== "undefined") {
    try {
      const check = await AudioEncoder.isConfigSupported({
        codec: "mp4a.40.2",
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 128_000,
      });
      if (check.supported) {
        opts.onProgress?.({ phase: "audio", percent: 8, message: "나레이션·사이드체인 덕킹 BGM·SFX 믹싱 중..." });
        audioBuffer = await renderMixedAudioTrack({
          storyboard: opts.storyboard,
          voiceClips: opts.voiceClips,
          sampleRate: 48000,
        });
        audioSupported = true;
      }
    } catch {
      audioSupported = false;
    }
  }

  if (opts.signal?.aborted) {
    throw new Error("사용자에 의해 내보내기가 취소되었습니다.");
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width,
      height,
    },
    ...(audioSupported
      ? {
          audio: {
            codec: "aac",
            numberOfChannels: 2,
            sampleRate: 48000,
          },
        }
      : {}),
    fastStart: "in-memory",
  });

  let encodeError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  const codecCandidates = ["avc1.640028", "avc1.4d002a", "avc1.42001f"];
  let chosenCodec = "avc1.42001f";
  for (const codec of codecCandidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: 6_000_000,
        framerate: fps,
      });
      if (support.supported) {
        chosenCodec = codec;
        break;
      }
    } catch {
      // try next
    }
  }

  videoEncoder.configure({
    codec: chosenCodec,
    width,
    height,
    bitrate: 6_000_000,
    framerate: fps,
  });

  const totalFrames = Math.ceil(totalDur * fps);
  const frameDurationUs = Math.round(1_000_000 / fps);

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (opts.signal?.aborted) {
        throw new Error("사용자에 의해 내보내기가 취소되었습니다.");
      }
      if (encodeError) throw encodeError;

      // Backpressure guard to prevent memory spikes on 60fps / 60s exports
      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 4));
        if (opts.signal?.aborted) {
          throw new Error("사용자에 의해 내보내기가 취소되었습니다.");
        }
      }

      const t = Math.min(totalDur - 0.001, i / fps);
      seekTo(t);

      const src = compositor.getSource();
      const frame = new VideoFrame(src, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      const keyFrame = i % (fps * 2) === 0;
      videoEncoder.encode(frame, { keyFrame });
      frame.close();

      if (i % 6 === 0) {
        const pct = 12 + Math.round((i / totalFrames) * 74);
        opts.onProgress?.({
          phase: "encoding",
          percent: pct,
          message: `프레임 인코딩 중 (${i + 1} / ${totalFrames})`,
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await videoEncoder.flush();
    videoEncoder.close();
  } catch (err) {
    try {
      if (videoEncoder.state !== "closed") videoEncoder.close();
    } catch {
      // ignore
    }
    throw err;
  }

  if (audioSupported && audioBuffer) {
    if (opts.signal?.aborted) {
      throw new Error("사용자에 의해 내보내기가 취소되었습니다.");
    }
    opts.onProgress?.({ phase: "muxing", percent: 90, message: "AAC 오디오 트랙 인코딩 중..." });
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure({
      codec: "mp4a.40.2",
      numberOfChannels: 2,
      sampleRate: 48000,
      bitrate: 128_000,
    });

    const chunkSize = 1024;
    const totalSamples = audioBuffer.length;
    const left = audioBuffer.getChannelData(0);
    const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;

    for (let offset = 0; offset < totalSamples; offset += chunkSize) {
      const frames = Math.min(chunkSize, totalSamples - offset);
      const planar = new Float32Array(frames * 2);
      planar.set(left.subarray(offset, offset + frames), 0);
      planar.set(right.subarray(offset, offset + frames), frames);

      const audioData = new AudioData({
        format: "f32-planar",
        sampleRate: 48000,
        numberOfFrames: frames,
        numberOfChannels: 2,
        timestamp: Math.round((offset / 48000) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }

    await audioEncoder.flush();
    audioEncoder.close();
    if (encodeError) throw encodeError;
  }

  opts.onProgress?.({ phase: "muxing", percent: 97, message: "MP4 컨테이너 패키징 중..." });
  muxer.finalize();

  const blob = new Blob([target.buffer], { type: "video/mp4" });
  opts.onProgress?.({ phase: "done", percent: 100, message: "MP4 내보내기 완료!" });
  return { blob, ext: "mp4" };
}

/**
 * Bundles an all-in-one Classroom Lesson Package (.zip):
 * MP4 video + SRT subtitles + Poster PNG + Classroom Lesson Guide (.md) + Chapters (.txt) + Standalone HTML.
 */
export async function exportLessonPackZip(params: {
  iframe: HTMLIFrameElement;
  storyboard: ExplainerStoryboard;
  compiledHtml: string;
  voiceClips: Record<string, BeatAudioClip>;
  baseName: string;
  fps?: number;
  includeAudio?: boolean;
  signal?: AbortSignal;
  onProgress?: (p: BrowserExportProgress) => void;
}): Promise<Blob> {
  const { blob: videoBlob, ext } = await exportVideoInBrowser({
    iframe: params.iframe,
    storyboard: params.storyboard,
    voiceClips: params.voiceClips,
    fps: params.fps || 30,
    includeAudio: params.includeAudio !== false,
    signal: params.signal,
    onProgress: (p) =>
      params.onProgress?.({
        ...p,
        percent: Math.min(86, Math.round(p.percent * 0.86)),
      }),
  });

  if (params.signal?.aborted) {
    throw new Error("사용자에 의해 패키지 생성이 취소되었습니다.");
  }

  params.onProgress?.({ phase: "muxing", percent: 90, message: "대표 썸네일·교안·자막 패키지 구성 중..." });
  const posterBlob = await captureStagePosterPng(params.iframe, Math.min(2.0, params.storyboard.totalDurationSec * 0.12));
  const srtText = generateSrtFromStoryboard(params.storyboard);
  const lessonGuideMd = buildLessonGuideMarkdown(params.storyboard);
  const worksheetHtml = buildPrintableWorksheetHtml(params.storyboard);
  const chaptersTxt = buildYoutubeChaptersText(params.storyboard);

  const [videoBytes, posterBytes] = await Promise.all([
    videoBlob.arrayBuffer().then((b) => new Uint8Array(b)),
    posterBlob.arrayBuffer().then((b) => new Uint8Array(b)),
  ]);

  let wavBytes: Uint8Array | null = null;
  if (params.includeAudio !== false) {
    const mixed = await renderMixedAudioTrack({
      storyboard: params.storyboard,
      voiceClips: params.voiceClips,
      sampleRate: 48000,
    });
    const wavBlob = audioBufferToWavBlob(mixed);
    wavBytes = new Uint8Array(await wavBlob.arrayBuffer());
  }

  params.onProgress?.({ phase: "muxing", percent: 96, message: "수업 패키지 ZIP 압축 중..." });
  const aspectTag = params.storyboard.aspect.replace(":", "x");
  const files: Record<string, Uint8Array> = {
    [`${params.baseName}-${aspectTag}.${ext}`]: videoBytes,
    [`${params.baseName}-thumbnail.png`]: posterBytes,
    [`${params.baseName}.srt`]: strToU8(srtText),
    [`${params.baseName}-lesson-guide.md`]: strToU8(lessonGuideMd),
    [`${params.baseName}-worksheet-a4.html`]: strToU8(worksheetHtml),
    [`${params.baseName}-worksheet-a4.hwpx`]: buildWorksheetHwpxBytes(params.storyboard),
    [`${params.baseName}-chapters.txt`]: strToU8(chaptersTxt),
    [`${params.baseName}-interactive.html`]: strToU8(params.compiledHtml),
  };
  if (wavBytes) {
    files[`${params.baseName}-audio.wav`] = wavBytes;
  }

  // Store-level (0) for already compressed media so zip finishes instantly
  const zipped = zipSync(files, { level: 0 });
  const zipCopy = new Uint8Array(zipped.byteLength);
  zipCopy.set(zipped);
  params.onProgress?.({ phase: "done", percent: 100, message: "수업 패키지 ZIP 생성 완료!" });
  return new Blob([zipCopy], { type: "application/zip" });
}

/**
 * Exports BOTH 16:9 (classroom projector) AND 9:16 (review Shorts) MP4 videos together
 * with A4 worksheet, SRT, thumbnail, lesson guide, and standalone self-study HTML in one ZIP!
 */
export async function exportDualAspectLessonPackZip(params: {
  iframe: HTMLIFrameElement;
  storyboard: ExplainerStoryboard;
  compiledHtml: string;
  voiceClips: Record<string, BeatAudioClip>;
  baseName: string;
  fps?: number;
  includeAudio?: boolean;
  signal?: AbortSignal;
  onProgress?: (p: BrowserExportProgress) => void;
}): Promise<Blob> {
  const win = params.iframe.contentWindow as (Window & {
    STAGE?: { setAspect?: (a: "16:9" | "9:16") => void; aspect?: "16:9" | "9:16" };
  }) | null;
  const origAspect = win?.STAGE?.aspect || params.storyboard.aspect;

  const setStageAspect = async (aspect: "16:9" | "9:16") => {
    win?.STAGE?.setAspect?.(aspect);
    await new Promise((r) => setTimeout(r, 120));
  };

  try {
    await setStageAspect("16:9");
    const vid16 = await exportVideoInBrowser({
      iframe: params.iframe,
      storyboard: { ...params.storyboard, aspect: "16:9" },
      voiceClips: params.voiceClips,
      fps: params.fps || 30,
      includeAudio: params.includeAudio !== false,
      signal: params.signal,
      onProgress: (p) =>
        params.onProgress?.({
          ...p,
          percent: Math.round(p.percent * 0.44),
          message: `[16:9 가로] ${p.message}`,
        }),
    });

    const posterBlob = await captureStagePosterPng(params.iframe, Math.min(2.0, params.storyboard.totalDurationSec * 0.12));

    await setStageAspect("9:16");
    const vid9 = await exportVideoInBrowser({
      iframe: params.iframe,
      storyboard: { ...params.storyboard, aspect: "9:16" },
      voiceClips: params.voiceClips,
      fps: params.fps || 30,
      includeAudio: params.includeAudio !== false,
      signal: params.signal,
      onProgress: (p) =>
        params.onProgress?.({
          ...p,
          percent: 44 + Math.round(p.percent * 0.44),
          message: `[9:16 세로] ${p.message}`,
        }),
    });

    params.onProgress?.({ phase: "muxing", percent: 92, message: "듀얼 비율 수업 패키지 ZIP 압축 중..." });
    const [b16, b9, bPoster] = await Promise.all([
      vid16.blob.arrayBuffer().then((b) => new Uint8Array(b)),
      vid9.blob.arrayBuffer().then((b) => new Uint8Array(b)),
      posterBlob.arrayBuffer().then((b) => new Uint8Array(b)),
    ]);

    const files: Record<string, Uint8Array> = {
      [`${params.baseName}-16x9.${vid16.ext}`]: b16,
      [`${params.baseName}-9x16.${vid9.ext}`]: b9,
      [`${params.baseName}-thumbnail.png`]: bPoster,
      [`${params.baseName}.srt`]: strToU8(generateSrtFromStoryboard(params.storyboard)),
      [`${params.baseName}-lesson-guide.md`]: strToU8(buildLessonGuideMarkdown(params.storyboard)),
      [`${params.baseName}-worksheet-a4.html`]: strToU8(buildPrintableWorksheetHtml(params.storyboard)),
      [`${params.baseName}-worksheet-a4.hwpx`]: buildWorksheetHwpxBytes(params.storyboard),
      [`${params.baseName}-chapters.txt`]: strToU8(buildYoutubeChaptersText(params.storyboard)),
      [`${params.baseName}-interactive.html`]: strToU8(params.compiledHtml),
    };

    const zipped = zipSync(files, { level: 0 });
    const zipCopy = new Uint8Array(zipped.byteLength);
    zipCopy.set(zipped);
    params.onProgress?.({ phase: "done", percent: 100, message: "16:9 + 9:16 듀얼 수업 패키지 완성!" });
    return new Blob([zipCopy], { type: "application/zip" });
  } finally {
    await setStageAspect(origAspect);
  }
}

async function exportWithMediaRecorderFallback(
  compositor: { getSource: () => HTMLCanvasElement },
  seekTo: (t: number) => void,
  totalDur: number,
  fps: number,
  signal?: AbortSignal,
  onProgress?: (p: BrowserExportProgress) => void
): Promise<{ blob: Blob; ext: "webm" }> {
  const srcCanvas = compositor.getSource();
  const stream = srcCanvas.captureStream(fps);
  const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : "video/webm";
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
  });

  recorder.start();
  const totalFrames = Math.ceil(totalDur * fps);
  const frameMs = 1000 / fps;
  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      recorder.stop();
      throw new Error("사용자에 의해 내보내기가 취소되었습니다.");
    }
    seekTo(Math.min(totalDur - 0.001, i / fps));
    compositor.getSource();
    onProgress?.({
      phase: "encoding",
      percent: Math.round((i / totalFrames) * 95),
      message: `WebM 녹화 중 (${i + 1} / ${totalFrames})`,
    });
    await new Promise((r) => setTimeout(r, frameMs));
  }
  recorder.stop();
  const blob = await done;
  onProgress?.({ phase: "done", percent: 100, message: "WebM 내보내기 완료!" });
  return { blob, ext: "webm" };
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
