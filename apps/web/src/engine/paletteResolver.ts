import type { StyleEntry } from "../types/styles";

export type VisualSkin =
  | "editorial-paper"
  | "sketch-whiteboard"
  | "liquid-glass"
  | "noir-dossier"
  | "cyber-terminal"
  | "cosmos-3d";

export type TransitionMode = "paper" | "flash" | "shutter" | "glitch" | "iris";

export interface ResolvedTheme {
  isLight: boolean;
  bg: string;
  bgAlt: string;
  surface: string;
  surfaceBorder: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentSecondary: string;
  highlight: string;
  backdropKind: "paper" | "cosmos" | "tech" | "cinema";
  skin: VisualSkin;
  transitionMode: TransitionMode;
  skinLabelKo: string;
}

export const SKIN_LABELS_KO: Record<VisualSkin, string> = {
  "editorial-paper": "에디토리얼 페이퍼·하프톤",
  "sketch-whiteboard": "화이트보드·손그림 스케치",
  "liquid-glass": "리퀴드 글래스·키노트",
  "noir-dossier": "다큐 누아르·도시에",
  "cyber-terminal": "테크 그리드·터미널",
  "cosmos-3d": "코스모스·시네마틱 3D",
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [15, 23, 42];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function saturation(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

function contrastRatio(hexA: string, hexB: string): number {
  const la = relLuminance(hexA);
  const lb = relLuminance(hexB);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/**
 * Resolves any of the 132 doorlessai/explainer-video style palettes into
 * a WCAG-legible, high-contrast theme + tactile VisualSkin for deterministic Canvas rendering.
 */
export function resolveStyleTheme(style: StyleEntry, accentOverride?: string): ResolvedTheme {
  const raw = (style.palette || []).filter((c) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c));
  const palette = raw.length >= 3 ? raw : ["#0B0F17", "#162033", "#38BDF8", "#F8FAFC", "#F59E0B"];

  const sortedByLum = [...palette].sort((a, b) => relLuminance(a) - relLuminance(b));
  const darkest = sortedByLum[0];
  const lightest = sortedByLum[sortedByLum.length - 1];

  const idLower = style.id.toLowerCase();
  const explicitlyDark =
    /cosmos|space|noir|dark|cyber|llm|blackhole|cinema|kurzgesagt|3d|radar|terminal|cli|glitch|neon|astrum|nasa|manim|algorithm|liquid-glass|spatial/.test(
      idLower
    );
  const prefersLight =
    !explicitlyDark &&
    (/vox|paper|parchment|whiteboard|doodle|receipt|book|quote|cutout|sketch|editorial|oversimplified|macbook|bento|minimal-ink|stick|cgpgrey|schooloflife|teded/.test(
      idLower
    ) || relLuminance(palette[0]) > 0.78);

  const isLight = prefersLight && relLuminance(lightest) > 0.52;

  const bg = isLight
    ? relLuminance(lightest) > 0.8
      ? lightest
      : mixHex(lightest, "#FAF7F0", 0.6)
    : relLuminance(darkest) < 0.07
      ? darkest
      : mixHex(darkest, "#090D16", 0.68);

  const bgAlt = isLight ? mixHex(bg, "#E2DDD2", 0.35) : mixHex(bg, "#1E293B", 0.28);

  const ink = isLight ? "#14161A" : "#F8FAFC";
  const inkMuted = isLight ? "#4B5563" : "#A6B4CC";

  const vivid = [...palette].sort(
    (a, b) => saturation(b) * 0.7 + contrastRatio(b, bg) * 0.1 - (saturation(a) * 0.7 + contrastRatio(a, bg) * 0.1)
  );

  let accent =
    accentOverride && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(accentOverride)
      ? accentOverride
      : vivid.find((c) => contrastRatio(c, bg) >= 2.7 && saturation(c) >= 0.28) || (isLight ? "#E11D48" : "#38BDF8");

  if (contrastRatio(accent, bg) < 2.6) {
    accent = isLight ? mixHex(accent, "#111827", 0.35) : mixHex(accent, "#FFFFFF", 0.3);
  }

  let accentSecondary =
    vivid.find((c) => c !== accent && contrastRatio(c, bg) >= 2.3 && saturation(c) >= 0.22) ||
    (isLight ? "#2563EB" : "#F59E0B");
  if (contrastRatio(accentSecondary, bg) < 2.3) {
    accentSecondary = isLight ? "#0F766E" : "#A78BFA";
  }

  const highlight =
    vivid.find((c) => c !== accent && c !== accentSecondary && relLuminance(c) > 0.45) ||
    (isLight ? "#FDE047" : "#FFD349");

  let backdropKind: ResolvedTheme["backdropKind"] = "cosmos";
  if (isLight) {
    backdropKind = "paper";
  } else if (
    /ai|tech|cli|code|cyber|system|saas|command|matrix|llm|algorithm/.test(idLower) ||
    style.station === "03-ai-tech"
  ) {
    backdropKind = "tech";
  } else if (
    /noir|docu|crime|empire|history|finance|billion|wealth|corkboard/.test(idLower) ||
    style.station === "04-documentary"
  ) {
    backdropKind = "cinema";
  }

  // Resolve one of 6 distinct tactile visual skins
  let skin: VisualSkin = "cosmos-3d";
  let transitionMode: TransitionMode = "flash";

  if (/whiteboard|doodle|sketch|stick|cgpgrey|minimal-ink|oversimplified|load-sketch/.test(idLower)) {
    skin = "sketch-whiteboard";
    transitionMode = "paper";
  } else if (/vox|halftone|paper|parchment|cutout|teded|collage|receipt|editorial|swiss/.test(idLower)) {
    skin = "editorial-paper";
    transitionMode = "paper";
  } else if (/liquid-glass|bento|keynote|saas|iphone|macbook|spatial|product-hunt|pricing|wrapped/.test(idLower)) {
    skin = "liquid-glass";
    transitionMode = "shutter";
  } else if (/cli|terminal|code|cyber|glitch|system|algorithm|manim|api-cost|agent-swarm|tool-stack/.test(idLower)) {
    skin = "cyber-terminal";
    transitionMode = "glitch";
  } else if (/noir|docu|crime|corkboard|dossier|fern|lemmino|empire|history|battle|war|heist|billion|wealth/.test(idLower)) {
    skin = "noir-dossier";
    transitionMode = "iris";
  } else if (isLight) {
    skin = "editorial-paper";
    transitionMode = "paper";
  } else if (style.station === "01-product-launch") {
    skin = "liquid-glass";
    transitionMode = "shutter";
  } else if (style.station === "03-ai-tech") {
    skin = "cyber-terminal";
    transitionMode = "glitch";
  } else if (style.station === "04-documentary") {
    skin = "noir-dossier";
    transitionMode = "iris";
  } else {
    skin = "cosmos-3d";
    transitionMode = "flash";
  }

  return {
    isLight,
    bg,
    bgAlt,
    surface: isLight ? "rgba(255,255,255,0.86)" : "rgba(255,255,255,0.06)",
    surfaceBorder: isLight ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.14)",
    ink,
    inkMuted,
    accent,
    accentSecondary,
    highlight,
    backdropKind,
    skin,
    transitionMode,
    skinLabelKo: SKIN_LABELS_KO[skin],
  };
}
