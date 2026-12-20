import { useMemo, useState } from "react";
import { Search, Sparkles, X, Check } from "lucide-react";
import type { StyleEntry } from "../types/styles";

interface StyleGalleryModalProps {
  open: boolean;
  styles: StyleEntry[];
  selectedId: string;
  onSelect: (style: StyleEntry) => void;
  onClose: () => void;
}

export function StyleGalleryModal({
  open,
  styles,
  selectedId,
  onSelect,
  onClose,
}: StyleGalleryModalProps) {
  const [query, setQuery] = useState("");
  const [station, setStation] = useState<string>("featured");

  const stations = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of styles) {
      if (!map.has(s.station)) map.set(s.station, s.stationTitleKo);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [styles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return styles
      .filter((s) => {
        if (q) {
          const hay = [
            s.id,
            s.titleEn,
            s.taglineEn,
            s.stationTitleKo,
            s.benchmarkChannel?.name || "",
            s.benchmarkChannel?.handle || "",
            ...(s.bestForEn || []),
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        }
        if (station === "featured") return s.featured;
        if (station === "all") return true;
        return s.station === station;
      })
      .sort((a, b) => (station === "featured" ? a.featuredRank - b.featuredRank : a.order - b.order));
  }, [styles, query, station]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="flex h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#10131C] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-sky-400" />
              <h2 className="text-base font-bold text-zinc-100">
                영상 스타일 카탈로그 ({styles.length}종 · doorlessai/explainer-video)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Kurzgesagt, Vox, 3Blue1Brown, TED-Ed, Apple Keynote 등 인기 채널의 팔레트와 무드를 선택하세요.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="스타일·유튜브 채널 검색 (예: vox, 3blue1brown)..."
                className="w-64 rounded-xl border border-zinc-700 bg-[#0B0D12] py-1.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
              />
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
        </div>

        {/* Category Pills */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-zinc-800/80 bg-[#0D1017] px-5 py-2.5">
          {[
            { id: "featured", label: "★ 대표 추천 (12)" },
            { id: "all", label: `전체 (${styles.length})` },
            ...stations.map(([id, label]) => ({ id, label })),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStation(tab.id);
                setQuery("");
              }}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                station === tab.id && !query
                  ? "bg-sky-500 text-slate-950"
                  : "border border-zinc-800 bg-[#141824] text-zinc-300 hover:border-zinc-700"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((style) => {
              const isSelected = style.id === selectedId;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => {
                    onSelect(style);
                    onClose();
                  }}
                  className={`group flex flex-col overflow-hidden rounded-xl border text-left transition ${
                    isSelected
                      ? "border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/40"
                      : "border-zinc-800 bg-[#151926] hover:border-zinc-600"
                  }`}
                >
                  {/* Thumbnail + Palette gradient fallback */}
                  <div
                    className="relative h-32 w-full overflow-hidden"
                    style={{
                      background: `linear-gradient(135deg, ${style.palette[0] || "#0b0f17"} 0%, ${style.palette[1] || "#1e293b"} 60%, ${style.palette[2] || "#38bdf8"} 100%)`,
                    }}
                  >
                    <img
                      src={style.cardUrl}
                      alt={style.titleEn}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = "none";
                      }}
                    />
                    {isSelected && (
                      <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-sky-500 px-2 py-0.5 text-[11px] font-bold text-slate-950 shadow">
                        <Check className="h-3 w-3" /> 선택됨
                      </span>
                    )}
                    {style.benchmarkChannel && (
                      <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-zinc-200 backdrop-blur-sm">
                        {style.benchmarkChannel.handle}
                        {style.benchmarkChannel.subscribersDisplay ? ` · ${style.benchmarkChannel.subscribersDisplay}` : ""}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-zinc-100">{style.titleEn}</h3>
                    </div>
                    <p className="font-mono-code mt-0.5 text-[11px] text-zinc-500">{style.id}</p>
                    <p className="mt-1.5 line-clamp-2 flex-1 text-xs leading-relaxed text-zinc-400">
                      {style.taglineEn}
                    </p>
                    <div className="mt-3 flex items-center justify-between">
                      <div className="flex items-center gap-1">
                        {style.palette.slice(0, 6).map((c, idx) => (
                          <span
                            key={`${style.id}-${idx}`}
                            className="h-3.5 w-3.5 rounded-full border border-white/20"
                            style={{ backgroundColor: c }}
                            title={c}
                          />
                        ))}
                      </div>
                      <span className="rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                        {style.stationTitleKo}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          {filtered.length === 0 && (
            <div className="py-16 text-center text-sm text-zinc-500">
              검색 조건에 맞는 스타일이 없습니다.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
