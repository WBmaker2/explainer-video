import { useRef, useState } from "react";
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
  Package,
  Image as ImageIcon,
  Copy,
  StopCircle,
  Printer,
  Layers,
} from "lucide-react";
import type { ExplainerStoryboard } from "../engine/sceneSchema";
import type { BeatAudioClip } from "../engine/geminiTts";
import { generateSrtFromStoryboard } from "../engine/geminiTts";
import { audioBufferToWavBlob, renderMixedAudioTrack } from "../engine/webAudioSynth";
import { openPrintableWorksheetWindow } from "../engine/worksheetGenerator";
import { buildWorksheetHwpxBlob } from "../engine/hwpxWorksheetGenerator";
import {
  buildLessonGuideMarkdown,
  buildYoutubeChaptersText,
  captureStagePosterPng,
  exportDualAspectLessonPackZip,
  exportLessonPackZip,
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
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [fps, setFps] = useState<30 | 60>(30);
  const [includeAudio, setIncludeAudio] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  if (!open) return null;

  const baseName = slugifyFilename(storyboard.title);

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleBrowserExport = async () => {
    const iframe = getIframe();
    if (!iframe) {
      setError("프리뷰 스테이지가 준비되지 않았습니다.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    try {
      const { blob, ext } = await exportVideoInBrowser({
        iframe,
        storyboard,
        voiceClips,
        fps,
        includeAudio,
        signal: controller.signal,
        onProgress: setProgress,
      });
      triggerFileDownload(blob, `${baseName}-${storyboard.aspect.replace(":", "x")}.${ext}`);
    } catch (err) {
      setError(`브라우저 내보내기 실패: ${(err as Error).message}`);
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handleLessonPackZip = async () => {
    const iframe = getIframe();
    if (!iframe) {
      setError("프리뷰 스테이지가 준비되지 않았습니다.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    try {
      const zipBlob = await exportLessonPackZip({
        iframe,
        storyboard,
        compiledHtml,
        voiceClips,
        baseName,
        fps,
        includeAudio,
        signal: controller.signal,
        onProgress: setProgress,
      });
      triggerFileDownload(zipBlob, `${baseName}-lesson-pack.zip`);
    } catch (err) {
      setError(`수업 패키지 생성 실패: ${(err as Error).message}`);
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handleDualAspectZip = async () => {
    const iframe = getIframe();
    if (!iframe) {
      setError("프리뷰 스테이지가 준비되지 않았습니다.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    try {
      const zipBlob = await exportDualAspectLessonPackZip({
        iframe,
        storyboard,
        compiledHtml,
        voiceClips,
        baseName,
        fps,
        includeAudio,
        signal: controller.signal,
        onProgress: setProgress,
      });
      triggerFileDownload(zipBlob, `${baseName}-dual-16x9-9x16-pack.zip`);
    } catch (err) {
      setError(`듀얼 비율 패키지 생성 실패: ${(err as Error).message}`);
    } finally {
      abortRef.current = null;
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
        setProgress({ phase: "audio", percent: 25, message: "나레이션·사이드체인 덕킹 BGM 오디오 마스터링 준비 중..." });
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

  const handleDownloadPoster = async () => {
    const iframe = getIframe();
    if (!iframe) return;
    try {
      const png = await captureStagePosterPng(iframe, Math.min(2.0, storyboard.totalDurationSec * 0.12));
      triggerFileDownload(png, `${baseName}-thumbnail.png`);
    } catch (err) {
      setError(`썸네일 저장 실패: ${(err as Error).message}`);
    }
  };

  const handleDownloadLessonGuide = () => {
    const md = buildLessonGuideMarkdown(storyboard);
    triggerFileDownload(new Blob([md], { type: "text/markdown;charset=utf-8" }), `${baseName}-lesson-guide.md`);
  };

  const handleDownloadHwpxWorksheet = () => {
    const hwpxBlob = buildWorksheetHwpxBlob(storyboard);
    triggerFileDownload(hwpxBlob, `${baseName}-worksheet-a4.hwpx`);
  };

  const handleCopyChapters = async () => {
    const text = buildYoutubeChaptersText(storyboard);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg("챕터 타임스탬프·학습목표가 클립보드에 복사되었습니다!");
      setTimeout(() => setCopiedMsg(null), 2600);
    } catch {
      setError("클립보드 복사에 실패했습니다.");
    }
  };

  const handleDownloadSrt = () => {
    const srt = generateSrtFromStoryboard(storyboard);
    triggerFileDownload(new Blob([srt], { type: "text/plain;charset=utf-8" }), `${baseName}.srt`);
  };

  const handleDownloadHtml = () => {
    triggerFileDownload(new Blob([compiledHtml], { type: "text/html;charset=utf-8" }), `${baseName}-self-study.html`);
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
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-800 bg-[#12151E] shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Download className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-100">수업 자료 패키지 · A4 학습지 · 영상 내보내기</h2>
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#0D1017] px-4 py-3">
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
                나레이션 · SFX · 덕킹 BGM 포함
              </label>
            </div>
          </div>

          {/* Primary Export Cards */}
          <div className="space-y-2">
            {/* A4 Printable Classroom Worksheet (HTML Print/PDF + Hangul HWPX) */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => openPrintableWorksheetWindow(storyboard)}
                className="flex items-center gap-2.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 px-3.5 py-3 text-left transition hover:bg-emerald-500/20 disabled:opacity-50"
              >
                <Printer className="h-5 w-5 shrink-0 text-emerald-300" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-zinc-100">A4 학습지 인쇄 / PDF</div>
                  <div className="truncate text-[10.5px] text-zinc-300/90">학생용 + 교사 정답지 2P</div>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadHwpxWorksheet}
                className="flex items-center gap-2.5 rounded-xl border border-teal-500/45 bg-teal-500/12 px-3.5 py-3 text-left transition hover:bg-teal-500/20 disabled:opacity-50"
              >
                <FileText className="h-5 w-5 shrink-0 text-teal-300" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                    한글 학습지 (.hwpx)
                    <span className="rounded bg-teal-500/25 px-1.5 py-0.5 text-[9.5px] font-bold text-teal-200">
                      아래한글
                    </span>
                  </div>
                  <div className="truncate text-[10.5px] text-zinc-300/90">표·빈칸·정답지 2P 바로 편집</div>
                </div>
              </button>
            </div>

            {/* All-in-one Lesson Pack ZIP */}
            <button
              type="button"
              disabled={busy}
              onClick={handleLessonPackZip}
              className="flex w-full items-center justify-between rounded-xl border border-indigo-500/45 bg-gradient-to-r from-indigo-500/18 to-sky-500/15 px-4 py-3 text-left transition hover:from-indigo-500/25 hover:to-sky-500/22 disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <Package className="h-5 w-5 text-indigo-300" />
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                    수업 올인원 패키지 ZIP 다운로드
                    <span className="rounded-full bg-indigo-500/25 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
                      추천
                    </span>
                  </div>
                  <div className="text-xs text-zinc-300/90">
                    MP4 + A4 학습지(HTML·HWPX) + 자습 HTML + 썸네일 PNG + SRT + 교안 MD + WAV
                  </div>
                </div>
              </div>
              {busy ? <Loader2 className="h-4 w-4 animate-spin text-indigo-300" /> : <Download className="h-4 w-4 text-indigo-300" />}
            </button>

            {/* Dual Aspect 16:9 + 9:16 Package */}
            <button
              type="button"
              disabled={busy}
              onClick={handleDualAspectZip}
              className="flex w-full items-center justify-between rounded-xl border border-violet-500/40 bg-violet-500/10 px-4 py-2.5 text-left transition hover:bg-violet-500/18 disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <Layers className="h-4 w-4 text-violet-300" />
                <div>
                  <div className="text-xs font-bold text-zinc-100">16:9 (교실) + 9:16 (복습 쇼츠) 듀얼 비율 일괄 ZIP</div>
                  <div className="text-[11px] text-zinc-400">가로·세로 MP4 2종 + 학습지 + 자습 HTML 한 번에 생성</div>
                </div>
              </div>
              <Download className="h-4 w-4 text-violet-300" />
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleBrowserExport}
              className="flex w-full items-center justify-between rounded-xl border border-sky-500/40 bg-sky-500/12 px-4 py-2.5 text-left transition hover:bg-sky-500/20 disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <Film className="h-4 w-4 text-sky-400" />
                <div>
                  <div className="text-xs font-bold text-zinc-100">현재 비율 MP4만 즉시 내보내기 (WebCodecs)</div>
                  <div className="text-[11px] text-zinc-400">WebGL+2D 합성 · H.264 + AAC 결정적 프레임 캡처</div>
                </div>
              </div>
              <Download className="h-4 w-4 text-sky-400" />
            </button>

            <button
              type="button"
              disabled={busy || !bridgeConnected}
              onClick={handleServerRender}
              className={`flex w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left transition ${
                bridgeConnected
                  ? "border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/20"
                  : "cursor-not-allowed border-zinc-800 bg-[#0D1017] opacity-60"
              }`}
            >
              <div className="flex items-center gap-3">
                <Server className={`h-4 w-4 ${bridgeConnected ? "text-emerald-400" : "text-zinc-500"}`} />
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-zinc-100">
                    로컬 Playwright + FFmpeg 1080p MP4 렌더
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        bridgeConnected ? "bg-emerald-500/20 text-emerald-300" : "bg-zinc-800 text-zinc-500"
                      }`}
                    >
                      {bridgeConnected ? "연결됨" : "오프라인"}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400">Readcheck QA + FFmpeg CRF 18 + -14 LUFS</div>
                </div>
              </div>
            </button>
          </div>

          {/* Secondary Asset Downloads */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadPoster}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0D1017] py-2 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              <ImageIcon className="h-3.5 w-3.5 text-pink-400" /> 썸네일 PNG
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadLessonGuide}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0D1017] py-2 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              <FileText className="h-3.5 w-3.5 text-sky-400" /> 수업 교안 MD
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleCopyChapters}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0D1017] py-2 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              <Copy className="h-3.5 w-3.5 text-indigo-400" /> 챕터 복사
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadSrt}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0D1017] py-2 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              <FileText className="h-3.5 w-3.5 text-amber-400" /> SRT 자막
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadWav}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0D1017] py-2 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              <Music className="h-3.5 w-3.5 text-emerald-400" /> WAV 오디오
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadHtml}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0D1017] py-2 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
            >
              <FileCode2 className="h-3.5 w-3.5 text-violet-400" /> 학생 자습 HTML
            </button>
          </div>

          {copiedMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" /> {copiedMsg}
            </div>
          )}

          {/* Progress / Status + Abort */}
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
                <div className="flex items-center gap-2">
                  <span className="font-mono-code font-bold text-sky-400">{progress.percent}%</span>
                  {busy && abortRef.current && (
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25"
                    >
                      <StopCircle className="h-3 w-3" /> 취소
                    </button>
                  )}
                </div>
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
