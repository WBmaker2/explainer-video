import { Muxer, ArrayBufferTarget } from "mp4-muxer";
import type { ExplainerStoryboard } from "./sceneSchema";
import type { BeatAudioClip } from "./geminiTts";
import { renderMixedAudioTrack } from "./webAudioSynth";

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
  onProgress?: (p: BrowserExportProgress) => void;
}

function getStageInternals(iframe: HTMLIFrameElement): {
  canvas: HTMLCanvasElement;
  seekTo: (t: number) => void;
  duration: number;
} {
  const win = iframe.contentWindow as (Window & {
    seekTo?: (t: number) => void;
    DUR?: number;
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
  return {
    canvas,
    seekTo: win.seekTo.bind(win),
    duration: win.DUR || 15,
  };
}

/**
 * Deterministic frame-by-frame browser MP4 export using WebCodecs VideoEncoder + mp4-muxer.
 * Falls back to MediaRecorder WebM when WebCodecs H.264 is unavailable.
 */
export async function exportVideoInBrowser(
  opts: BrowserExportOptions
): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
  const fps = opts.fps || 30;
  const { canvas, seekTo, duration } = getStageInternals(opts.iframe);
  const totalDur = Math.max(2, opts.storyboard.totalDurationSec || duration);
  const width = canvas.width % 2 === 0 ? canvas.width : canvas.width - 1;
  const height = canvas.height % 2 === 0 ? canvas.height : canvas.height - 1;

  const canUseWebCodecs = typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";

  if (!canUseWebCodecs) {
    return exportWithMediaRecorderFallback(canvas, seekTo, totalDur, fps, opts.onProgress);
  }

  opts.onProgress?.({ phase: "preparing", percent: 2, message: "WebCodecs H.264 인코더 초기화 중..." });

  // Prepare mixed audio track if AudioEncoder is supported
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
        opts.onProgress?.({ phase: "audio", percent: 8, message: "나레이션·효과음·BGM 오디오 믹싱 중..." });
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

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      throw err;
    },
  });

  // Pick H.264 codec profile compatible with resolution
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

  // Offscreen copy canvas if original canvas has odd dimension
  const copyCanvas =
    width !== canvas.width || height !== canvas.height
      ? Object.assign(document.createElement("canvas"), { width, height })
      : null;
  const copyCtx = copyCanvas ? copyCanvas.getContext("2d") : null;

  for (let i = 0; i < totalFrames; i++) {
    const t = Math.min(totalDur - 0.001, i / fps);
    seekTo(t);

    const src = copyCanvas && copyCtx ? (copyCtx.drawImage(canvas, 0, 0, width, height), copyCanvas) : canvas;
    const frame = new VideoFrame(src, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    const keyFrame = i % (fps * 2) === 0;
    videoEncoder.encode(frame, { keyFrame });
    frame.close();

    // Yield occasionally so browser UI stays responsive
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

  if (audioSupported && audioBuffer) {
    opts.onProgress?.({ phase: "muxing", percent: 90, message: "AAC 오디오 트랙 인코딩 중..." });
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        throw err;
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
  }

  opts.onProgress?.({ phase: "muxing", percent: 97, message: "MP4 컨테이너 패키징 중..." });
  muxer.finalize();

  const blob = new Blob([target.buffer], { type: "video/mp4" });
  opts.onProgress?.({ phase: "done", percent: 100, message: "MP4 내보내기 완료!" });
  return { blob, ext: "mp4" };
}

async function exportWithMediaRecorderFallback(
  canvas: HTMLCanvasElement,
  seekTo: (t: number) => void,
  totalDur: number,
  fps: number,
  onProgress?: (p: BrowserExportProgress) => void
): Promise<{ blob: Blob; ext: "webm" }> {
  const stream = canvas.captureStream(fps);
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
    seekTo(Math.min(totalDur - 0.001, i / fps));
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
