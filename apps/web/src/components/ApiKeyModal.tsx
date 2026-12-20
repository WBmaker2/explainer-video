import { useEffect, useState } from "react";
import { KeyRound, Eye, EyeOff, Trash2, CheckCircle2, Server, Volume2, X, ExternalLink, Cpu } from "lucide-react";
import { GEMINI_TTS_VOICES, type TtsProvider } from "../engine/geminiTts";
import { DIRECTOR_MODELS } from "../engine/geminiDirector";

export interface StudioSettings {
  apiKey: string;
  model: string;
  ttsProvider: TtsProvider;
  ttsVoice: string;
  bridgeUrl: string;
  thinkingLevel: "minimal" | "low" | "medium" | "high";
}

interface ApiKeyModalProps {
  open: boolean;
  settings: StudioSettings;
  bridgeConnected: boolean;
  onClose: () => void;
  onSave: (next: StudioSettings) => void;
  onCheckBridge: (url: string) => void;
}

export function ApiKeyModal({
  open,
  settings,
  bridgeConnected,
  onClose,
  onSave,
  onCheckBridge,
}: ApiKeyModalProps) {
  const [draft, setDraft] = useState<StudioSettings>(settings);
  const [showKey, setShowKey] = useState(false);

  // Sync draft whenever modal opens or external settings update
  useEffect(() => {
    if (open) {
      setDraft(settings);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...draft,
      apiKey: draft.apiKey.trim(),
      model: draft.model || "gemini-3.5-flash-lite",
      bridgeUrl: draft.bridgeUrl.trim() || "http://localhost:4321",
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-800 bg-[#12151E] shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-100">API Key & 스튜디오 설정 (BYOK)</h2>
              <p className="text-xs text-zinc-400">키는 브라우저 localStorage에만 저장되며 외부 서버로 전송되지 않습니다.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Gemini API Key */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Gemini API Key
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
              >
                AI Studio에서 발급
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? "text" : "password"}
                  value={draft.apiKey}
                  onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                  placeholder="AIza..."
                  className="font-mono-code w-full rounded-xl border border-zinc-700/80 bg-[#0B0D12] px-3.5 py-2.5 pr-10 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                  aria-label={showKey ? "숨기기" : "보기"}
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {draft.apiKey && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, apiKey: "" })}
                  className="rounded-xl border border-zinc-700 px-3 text-zinc-400 hover:border-red-500/50 hover:text-red-400"
                  title="키 삭제"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Model & Thinking Level */}
          <div className="rounded-xl border border-zinc-800 bg-[#0D1017] p-3.5 space-y-3">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                <Cpu className="h-3.5 w-3.5 text-sky-400" />
                연출 AI 모델
              </label>
              <select
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0D12] px-3 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
              >
                {DIRECTOR_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-300">
                추론 깊이 (thinking_level)
              </label>
              <div className="grid grid-cols-4 gap-2">
                {(["minimal", "low", "medium", "high"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setDraft({ ...draft, thinkingLevel: lvl })}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                      draft.thinkingLevel === lvl
                        ? "border-sky-500 bg-sky-500/15 text-sky-300"
                        : "border-zinc-800 bg-[#0B0D12] text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* TTS Engine */}
          <div className="rounded-xl border border-zinc-800 bg-[#0D1017] p-3.5">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
              <Volume2 className="h-3.5 w-3.5 text-sky-400" />
              나레이션 음성(TTS) 엔진
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "gemini", label: "Gemini TTS (추천)", sub: "동시 3배속 생성" },
                { id: "browser", label: "무료 브라우저 음성", sub: "비용 ₩0" },
                { id: "none", label: "자막만 (무음)", sub: "교실 직접 설명용" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, ttsProvider: opt.id as TtsProvider })}
                  className={`rounded-lg border p-2.5 text-left transition ${
                    draft.ttsProvider === opt.id
                      ? "border-sky-500 bg-sky-500/12 text-zinc-100"
                      : "border-zinc-800 bg-[#0B0D12] text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className="mt-0.5 text-[11px] text-zinc-500">{opt.sub}</div>
                </button>
              ))}
            </div>

            {draft.ttsProvider === "gemini" && (
              <div className="mt-3">
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  Gemini 3.8 Flash-Lite TTS 목소리
                </label>
                <select
                  value={draft.ttsVoice}
                  onChange={(e) => setDraft({ ...draft, ttsVoice: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-[#0B0D12] px-3 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                >
                  {GEMINI_TTS_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Local Render Bridge */}
          <div className="rounded-xl border border-zinc-800 bg-[#0D1017] p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                <Server className="h-3.5 w-3.5 text-emerald-400" />
                로컬 고화질 렌더 브릿지 (선택)
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  bridgeConnected ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                }`}
              >
                <CheckCircle2 className="h-3 w-3" />
                {bridgeConnected ? "연결됨 (FFmpeg MP4)" : "오프라인 (브라우저 단독)"}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={draft.bridgeUrl}
                onChange={(e) => setDraft({ ...draft, bridgeUrl: e.target.value })}
                className="font-mono-code flex-1 rounded-lg border border-zinc-700 bg-[#0B0D12] px-3 py-1.5 text-xs text-zinc-200 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onCheckBridge(draft.bridgeUrl)}
                className="rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
              >
                연결 확인
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500">
              터미널에서 <code className="font-mono-code text-zinc-300">npm run dev:server</code>를 실행하면 Playwright + FFmpeg 1080p 렌더링 및 Readcheck QA를 사용할 수 있습니다.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
            >
              취소
            </button>
            <button
              type="submit"
              className="rounded-xl bg-sky-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-sky-400"
            >
              저장
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
