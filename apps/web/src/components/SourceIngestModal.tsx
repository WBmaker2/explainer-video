import { useState } from "react";
import { BookOpen, Github, Upload, X, Loader2, CheckCircle2, AlertCircle, FileSpreadsheet } from "lucide-react";
import {
  ingestGitHubRepo,
  ingestUploadedClassroomFile,
  prepareDocumentSource,
  type IngestedSource,
} from "../engine/sourceIngest";

interface SourceIngestModalProps {
  open: boolean;
  onClose: () => void;
  onApplySource: (source: IngestedSource) => void;
}

export function SourceIngestModal({ open, onClose, onApplySource }: SourceIngestModalProps) {
  const [tab, setTab] = useState<"document" | "github">("document");
  const [docTitle, setDocTitle] = useState("");
  const [docText, setDocText] = useState("");
  const [repoInput, setRepoInput] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const processFile = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const src = await ingestUploadedClassroomFile(file);
      onApplySource(src);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processFile(file);
  };

  const handleConfirmDocument = () => {
    setError(null);
    try {
      const src = prepareDocumentSource(docText, docTitle.trim() || "수업 참고 자료");
      onApplySource(src);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleConfirmGitHub = async () => {
    setError(null);
    setBusy(true);
    try {
      const src = await ingestGitHubRepo(repoInput);
      onApplySource(src);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-[#12151E] shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-zinc-100">수업 자료 · HWPX/PPTX/DOCX · GitHub 연동</h2>
            <p className="text-xs text-zinc-400">
              한글(.hwpx), 파워포인트(.pptx), 워드(.docx), 교과서 노트, 공개 GitHub 레포를 서버 전송 없이 로컬 분석합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-zinc-800/80 bg-[#0D1017] px-5 py-2.5">
          <button
            type="button"
            onClick={() => {
              setTab("document");
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              tab === "document" ? "bg-sky-500 text-slate-950" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> HWPX · PPTX · DOCX · 텍스트
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("github");
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              tab === "github" ? "bg-sky-500 text-slate-950" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Github className="h-3.5 w-3.5" /> GitHub 레포지토리 분석
          </button>
        </div>

        <div className="space-y-4 p-5">
          {tab === "document" ? (
            <>
              {/* Drag & Drop Office / HWPX Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center transition ${
                  dragging
                    ? "border-sky-400 bg-sky-500/15"
                    : "border-zinc-700 bg-[#0A0C12] hover:border-zinc-600"
                }`}
              >
                <FileSpreadsheet className="mb-1.5 h-6 w-6 text-sky-400" />
                <div className="text-xs font-bold text-zinc-200">
                  수업 파일 드래그 앤 드롭 (`.hwpx` · `.pptx` · `.docx` · `.md` · `.txt`)
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  100% 브라우저 로컬 XML 파싱 — 한글 지도안·PPT 슬라이드 텍스트 즉시 추출
                </p>
                <label className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-zinc-700">
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  파일 선택하기
                  <input
                    type="file"
                    accept=".hwpx,.pptx,.docx,.txt,.md,.markdown"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-zinc-800" />
                <span className="mx-3 shrink-0 text-[10.5px] font-semibold text-zinc-500">또는 직접 붙여넣기</span>
                <div className="flex-grow border-t border-zinc-800" />
              </div>

              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="자료 제목 (예: 중2 과학 4단원 광합성과 호흡)"
                className="w-full rounded-xl border border-zinc-700 bg-[#090B10] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
              />
              <textarea
                rows={5}
                value={docText}
                onChange={(e) => setDocText(e.target.value)}
                placeholder="교과서 단원 요약, 수업 교안, 블로그 글, 논문 초록 등을 붙여넣으면 AI가 핵심 개념·수치·오개념·퀴즈를 정확히 추출해 영상을 설계합니다."
                className="w-full resize-none rounded-xl border border-zinc-700 bg-[#090B10] p-3 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDocument}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> 텍스트 첨부하기
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  공개 GitHub 레포지토리 URL 또는 owner/repo
                </label>
                <input
                  type="text"
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  placeholder="예: https://github.com/doorlessai/explainer-video 또는 vitejs/vite"
                  className="font-mono-code w-full rounded-xl border border-zinc-700 bg-[#090B10] px-3.5 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
                />
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                  브라우저에서 GitHub API로 레포 메타데이터·언어 구성비·폴더 구조·README를 직접 수집하여 코드/아키텍처 설명 영상의 근거 자료로 연결합니다.
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={busy || !repoInput.trim()}
                  onClick={handleConfirmGitHub}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Github className="h-3.5 w-3.5" />}
                  레포 분석 후 첨부
                </button>
              </div>
            </>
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
