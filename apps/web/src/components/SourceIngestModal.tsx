import { useState } from "react";
import { BookOpen, Github, Upload, X, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { ingestGitHubRepo, prepareDocumentSource, type IngestedSource } from "../engine/sourceIngest";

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setDocTitle(file.name.replace(/\.(md|txt|markdown)$/i, ""));
      setDocText(text);
      setError(null);
    } catch {
      setError("텍스트/마크다운 파일을 읽는 중 오류가 발생했습니다.");
    }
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
            <h2 className="text-base font-bold text-zinc-100">수업 자료 · 문서 · GitHub 연동</h2>
            <p className="text-xs text-zinc-400">
              교과서 본문, 강의 노트, 마크다운 파일 또는 공개 GitHub 레포를 AI 연출 근거 자료로 첨부합니다.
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
            <BookOpen className="h-3.5 w-3.5" /> 교과서·강의노트·문서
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
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="자료 제목 (예: 중2 과학 4단원 광합성과 호흡)"
                  className="flex-1 rounded-xl border border-zinc-700 bg-[#090B10] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800/80 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700">
                  <Upload className="h-3.5 w-3.5" /> .txt / .md 불러오기
                  <input type="file" accept=".txt,.md,.markdown" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
              <textarea
                rows={8}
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
                  <CheckCircle2 className="h-3.5 w-3.5" /> 수업 자료 첨부하기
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
