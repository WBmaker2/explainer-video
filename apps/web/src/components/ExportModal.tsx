import { useState } from "react";
import {
  Download,
  Film,
  Server,
  FileText,
  FileCode2,
  Music,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import type { ExplainerStoryboard } from "../engine/sceneSchema";
import type { BeatAudioClip } from "../engine/geminiTts";
import { generateSrtFromStoryboard } from "../engine/geminiTts";
import { audioBufferToWavBlob, renderMixedAudioTrack } from "../engine/webAudioSynth";
import {
  exportVideoInBrowser,
  triggerFileDownload,
  type BrowserExportProgress,
} from "../engine/browserExporter";

interface ExportModalProps {
  open: boolean;
  storyboard: ExplainerStoryboard;
  compiledHtml: string;
  serverHtml: string;
  voiceClips: Record<string, BeatAudioClip>;
  bridgeConnected: boolean;
  bridgeUrl: string;
  getIframe: () => HTMLIFrameElement | null;
  onClose: () => void;
}

function slugifyFilename(title: string): string {
  const clean = title
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 48);
  return clean || "explainer-video";
}

export function ExportModal({
  open,
  storyboard,
  compiledHtml,
  serverHtml,
  voiceClips,
  bridgeConnected,
  bridgeUrl,
  getIframe,
  onClose,
}: ExportModalProps) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<BrowserExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState<30 | 60>(30);
  const [includeAudio, setIncludeAudio] = useState(true);

  if (!open) return null;

  const baseName = slugifyFilename(storyboard.title);

  const handleBrowserExport = async () => {
    const iframe = getIframe();
    if (!iframe) {
      setError("프리뷰 스테이지가 준비되지 않았습니다.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { blob, ext } = await exportVideoInBrowser({
        iframe,
        storyboard,
        voiceClips,
        fps,
        includeAudio,
        onProgress: setProgress,
      });
      triggerFileDownload(blob, `${baseName}-${storyboard.aspect.replace(":", "x")}.${ext}`);
    } catch (err) {
      setError(`브라우저 내보내기 실패: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleServerRender = async () => {
    setBusy(true);
    setError(null);
    setProgress({ phase: "preparing", percent: 15, message: "로컬 Playwright + FFmpeg 렌더 서버로 전송 중..." });
    try {
      let audioWavBase64: string | undefined;
      if (includeAudio) {
        setProgress({ phase: "audio", percent: 25, message: "나레이션·효과음·BGM 오디오 마스터링 준비 중..." });
        const mixed = await renderMixedAudioTrack({ storyboard, voiceClips, sampleRate: 48000 });
        const wavBlob = audioBufferToWavBlob(mixed);
        const arrBuf = await wavBlob.arrayBuffer();
        const bytes = new Uint8Array(arrBuf);
        let bin = "";
        for (let i = 0; i < bytes.length; i += 8192) {
          bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        audioWavBase64 = btoa(bin);
      }

      setProgress({ phase: "encoding", percent: 48, message: "Playwright 프레임 캡처 & FFmpeg 1080p H.264 인코딩 중..." });
      const res = await fetch(`${bridgeUrl.replace(/\/+$/, "")}/api/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          html: serverHtml,
          aspect: storyboard.aspect,
          fps,
          duration: storyboard.totalDurationSec,
          title: baseName,
          audioWavBase64,
          bgm: storyboard.bgm,
          runReadcheck: true,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }

      setProgress({ phase: "muxing", percent: 92, message: "완성된 1080p MP4 다운로드 중..." });
      const mp4Blob = await res.blob();
      triggerFileDownload(mp4Blob, `${baseName}-1080p-${storyboard.aspect.replace(":", "x")}.mp4`);
      setProgress({ phase: "done", percent: 100, message: "로컬 1080p FFmpeg MP4 렌더 완료!" });
    } catch (err) {
      setError(`로컬 서버 렌더링 실패: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSrt = () => {
    const srt = generateSrtFromStoryboard(storyboard);
    triggerFileDownload(new Blob([srt], { type: "text/plain;charset=utf-8" }), `${baseName}.srt`);
  };

  const handleDownloadHtml = () => {
    triggerFileDownload(new Blob([compiledHtml], { type: "text/html;charset=utf-8" }), `${baseName}.html`);
  };

  const handleDownloadWav = async () => {
    setBusy(true);
    setError(null);
    try {
      setProgress({ phase: "audio", percent: 50, message: "스테레오 48kHz WAV 믹스다운 중..." });
      const mixed = await renderMixedAudioTrack({ storyboard, voiceClips, sampleRate: 48000 });
      const wavBlob = audioBufferToWavBlob(mixed);
      triggerFileDownload(wavBlob, `${baseName}-audio.wav`);
      setProgress({ phase: "done", percent: 100, message: "WAV 오디오 다운로드 완료!" });
    } catch (err) {
      setError(`오디오 믹스다운 실패: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-[#12151E] shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Download className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-100">영상 및 에셋 내보내기</h2>
              <p className="text-xs text-zinc-400">
                {storyboard.aspect} ({storyboard.aspect === "16:9" ? "1920×1080" : "1080×1920"}) · {storyboard.totalDurationSec.toFixed(1)}초
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Options */}
          <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-[#0D1017] px-4 py-3">
            <div className="flex items-center gap-4">
              <div>
                <span className="block text-[10.5px] font-semibold text-zinc-400">프레임레이트</span>
                <div className="mt-1 inline-flex rounded-lg border border-zinc-800 bg-[#090B10] p-0.5">
                  {([30, 60] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setFps(v)}
                      className={`rounded-md px-2.5 py-0.5 text-xs font-bold ${
                        fps === v ? "bg-sky-500 text-slate-950" : "text-zinc-400"
                      }`}
                    >
                      {v} fps
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 pt-3 text-xs font-medium text-zinc-300">
                <input
                  type="checkbox"
                  checked={includeAudio}
                  onChange={(e) => setIncludeAudio(e.target.checked)}
                  className="h-4 w-4 accent-sky-500"
                />
                나레이션 · SFX · BGM 오디오 포함
              </label>
            </div>
          </div>

          {/* Primary Export Cards */}
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleBrowserExport}
              className="flex w-full items-center justify-between rounded-xl border border-sky-500/40 bg-sky-500/12 px-4 py-3.5 text-left transition hover:bg-sky-500/20 disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <Film className="h-5 w-5 text-sky-400" />
                <div>
                  <div className="text-sm font-bold text-zinc-100">브라우저 즉시 MP4 내보내기 (서버 불필요)</div>
                  <div className="text-xs text-zinc-400">
                    WebCodecs H.264 + AAC 결정적 프레임 캡처 · 정적 배포 환경에서도 완벽 동작
                  </div>
                </div>
              </div>
              {busy ? <Loader2 className="h-4 w-4 animate-spin text-sky-400" /> : <Download className="h-4 w-4 text-sky-400" />}
            </button>

            <button
              type="button"
              disabled={busy || !bridgeConnected}
              onClick={handleServerRender}
              className={`flex w-full items-center justify-between rounded-xl border px-4 py-3.5 text-left transition ${
                bridgeConnected
                  ? "border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/20"
                  : "cursor-not-allowed border-zinc-800 bg-[#0D1017] opacity-60"
              }`}
            >
              <div className="flex items-center gap-3">
                <Server className={`h-5 w-5 ${bridgeConnected ? "text-emerald-400" : "text-zinc-500"}`} />
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                    로컬 Playwright + FFmpeg 1080p MP4 렌더
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        bridgeConnected ? "bg-emerald-500/20 text-emerald-300" : "bg-zinc-800 text-zinc-500"
                      }`}
                    >
                      {bridgeConnected ? "연결됨" : "오프라인"}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-400">
                    doorlessai/explainer-video 원본 엔진(Readcheck QA + FFmpeg H.264 CRF 18 + -14 LUFS)
                  </div>
                </div>
              </div>
            </button>
          </div>

          {/* Secondary Asset Downloads */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadSrt}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0D1017] py-2.5 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              <FileText className="h-3.5 w-3.5 text-amber-400" /> SRT 자막
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadWav}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0D1017] py-2.5 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              <Music className="h-3.5 w-3.5 text-emerald-400" /> WAV 오디오
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadHtml}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0D1017] py-2.5 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              <FileCode2 className="h-3.5 w-3.5 text-violet-400" /> HTML 씬
            </button>
          </div>

          {/* Progress / Status */}
          {progress && (
            <div className="rounded-xl border border-zinc-800 bg-[#0B0D12] p-3">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-zinc-200">
                  {progress.phase === "done" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                  )}
                  {progress.message}
                </span>
                <span className="font-mono-code font-bold text-sky-400">{progress.percent}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all duration-200"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
