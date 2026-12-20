import { useState } from "react";
import { FolderOpen, Plus, Trash2, Download, Upload, Copy, X, Clock } from "lucide-react";
import type { StudioProjectRecord } from "../engine/projectStore";

interface ProjectDrawerModalProps {
  open: boolean;
  projects: StudioProjectRecord[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (project: StudioProjectRecord) => void;
  onCreateNewProject: () => void;
  onDuplicateProject: (project: StudioProjectRecord) => void;
  onDeleteProject: (id: string) => void;
  onExportCurrentJson: () => void;
  onImportJsonFile: (rawText: string) => void;
}

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString("ko-KR", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function ProjectDrawerModal({
  open,
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onCreateNewProject,
  onDuplicateProject,
  onDeleteProject,
  onExportCurrentJson,
  onImportJsonFile,
}: ProjectDrawerModalProps) {
  const [importError, setImportError] = useState<string | null>(null);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      onImportJsonFile(text);
      setImportError(null);
      onClose();
    } catch (err) {
      setImportError(`JSON 프로젝트 불러오기 실패: ${(err as Error).message}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[84vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#12151E] shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <FolderOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-100">내 수업 프로젝트 보관함 (IndexedDB 자동 저장)</h2>
              <p className="text-xs text-zinc-400">
                모든 편집 내용과 생성된 TTS 음성이 브라우저에 자동 저장됩니다. JSON으로 백업/공유할 수 있습니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Actions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#0D1017] px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onCreateNewProject();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400"
          >
            <Plus className="h-3.5 w-3.5" /> 새 프로젝트
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExportCurrentJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
            >
              <Download className="h-3.5 w-3.5 text-sky-400" /> 현재 프로젝트 JSON 저장
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-700">
              <Upload className="h-3.5 w-3.5 text-emerald-400" /> JSON 불러오기
              <input type="file" accept=".json" onChange={handleFileChange} className="hidden" />
            </label>
          </div>
        </div>

        {importError && (
          <div className="border-b border-rose-500/30 bg-rose-500/10 px-5 py-2 text-xs text-rose-200">{importError}</div>
        )}

        {/* List */}
        <div className="flex-1 space-y-2 overflow-y-auto p-5">
          {projects.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              저장된 프로젝트가 아직 없습니다. 작업을 시작하면 자동으로 보관됩니다.
            </div>
          ) : (
            projects.map((proj) => {
              const isCurrent = proj.id === activeProjectId;
              const clipCount = Object.keys(proj.voiceClips || {}).length;
              return (
                <div
                  key={proj.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                    isCurrent
                      ? "border-sky-500/60 bg-sky-500/10"
                      : "border-zinc-800 bg-[#0E1118] hover:border-zinc-700"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProject(proj);
                      onClose();
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-zinc-100">{proj.title || proj.storyboard.title}</span>
                      {isCurrent && (
                        <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                          열림
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span>{proj.storyboard.beats.length}장면 · {proj.storyboard.totalDurationSec.toFixed(1)}초</span>
                      <span>·</span>
                      <span>{proj.aspect}</span>
                      <span>·</span>
                      <span className="font-mono-code text-zinc-500">{proj.selectedStyleId}</span>
                      {clipCount > 0 && <span className="text-emerald-400">● TTS {clipCount}개</span>}
                      <span className="inline-flex items-center gap-1 text-zinc-500">
                        <Clock className="h-3 w-3" /> {formatDate(proj.updatedAt)}
                      </span>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onDuplicateProject(proj)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      title="복제"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-rose-400"
                        title="삭제"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
