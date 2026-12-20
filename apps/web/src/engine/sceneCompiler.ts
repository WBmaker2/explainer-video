import type { StyleEntry } from "../types/styles";
import type { CaptionStyle, ExplainerStoryboard } from "./sceneSchema";
import { resolveStyleTheme, type ResolvedTheme } from "./paletteResolver";

export interface CompileOptions {
  storyboard: ExplainerStoryboard;
  style: StyleEntry;
  /** Base URL path to ExplainerStage runtime folder (e.g. "./explainer" or "/core" for local server). */
  runtimeBasePath: string;
  /** Whether to hide the built-in bottom player HUD (true when embedded inside React Studio). */
  embedMode?: boolean;
  /** Whether to show burned-in bottom captions on canvas. */
  showCaptions?: boolean;
}

export interface CaptionChunk {
  start: number;
  end: number;
  text: string;
  beatId: string;
}

export interface CompiledStagePayload {
  storyboard: ExplainerStoryboard;
  theme: ResolvedTheme;
  styleId: string;
  styleTitle: string;
  chapters: Array<{ title: string; start: number; end: number }>;
  captions: CaptionChunk[];
  events: Array<{ t: number; sfx: string }>;
  narrationFull: string;
  showCaptions: boolean;
  captionStyle: CaptionStyle;
  captionHighlight: boolean;
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

/**
 * Splits a single beat's narration into timed subtitle chunks that fit comfortably
 * within 2 visual lines so long narrations are never truncated off-screen.
 */
export function buildCaptionChunksForBeat(
  beatId: string,
  narration: string,
  beatStartSec: number,
  beatEndSec: number,
  lang: "ko" | "en" | "ja" = "ko",
  aspect: "16:9" | "9:16" = "16:9"
): CaptionChunk[] {
  const text = narration.replace(/\s+/g, " ").trim();
  const start = Number((beatStartSec + 0.12).toFixed(2));
  const end = Number(Math.max(start + 0.65, beatEndSec - 0.12).toFixed(2));
  if (!text) return [];

  const maxChars =
    lang === "en" ? (aspect === "9:16" ? 56 : 86) : aspect === "9:16" ? 32 : 52;

  if (text.length <= maxChars) {
    return [{ beatId, start, end, text }];
  }

  // First split by sentence endings
  const rawSentences = text
    .split(/(?<=[.!?。！？])\s+|(?<=[。！？])/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Further split any overly long sentence at commas or word boundaries
  const segments: string[] = [];
  for (const sent of rawSentences) {
    if (sent.length <= maxChars) {
      segments.push(sent);
      continue;
    }
    const clauses = sent.split(/(?<=[,，、·;:])\s*/).filter(Boolean);
    let buf = "";
    for (const clause of clauses) {
      const candidate = buf ? `${buf} ${clause}`.trim() : clause.trim();
      if (candidate.length <= maxChars) {
        buf = candidate;
      } else {
        if (buf) segments.push(buf);
        if (clause.length <= maxChars) {
          buf = clause.trim();
        } else {
          // Word-level chunking fallback
          const words = clause.trim().split(/\s+/);
          let wbuf = "";
          for (const w of words) {
            const wc = wbuf ? `${wbuf} ${w}` : w;
            if (wc.length <= maxChars) {
              wbuf = wc;
            } else {
              if (wbuf) segments.push(wbuf);
              wbuf = w;
            }
          }
          buf = wbuf;
        }
      }
    }
    if (buf) segments.push(buf);
  }

  // Merge adjacent very short segments if they fit together nicely
  const merged: string[] = [];
  for (const seg of segments) {
    const prev = merged[merged.length - 1];
    if (prev && prev.length + seg.length + 1 <= maxChars && prev.length < maxChars * 0.45) {
      merged[merged.length - 1] = `${prev} ${seg}`.trim();
    } else {
      merged.push(seg);
    }
  }

  const finalSegs = merged.length ? merged : [text];
  const totalWeight = finalSegs.reduce((acc, s) => acc + Math.max(4, s.length), 0) || 1;
  const span = end - start;
  let cursor = start;

  return finalSegs.map((seg, i) => {
    const weight = Math.max(4, seg.length);
    const segDur = span * (weight / totalWeight);
    const segStart = Number(cursor.toFixed(2));
    const segEnd = i === finalSegs.length - 1 ? end : Number((cursor + segDur - 0.03).toFixed(2));
    cursor += segDur;
    return {
      beatId,
      start: segStart,
      end: Math.max(segStart + 0.3, segEnd),
      text: seg,
    };
  });
}

/**
 * Builds the lightweight deterministic payload consumed by both full HTML compilation
 * and flicker-free live postMessage hot updates.
 */
export function compileStoryboardPayload(opts: {
  storyboard: ExplainerStoryboard;
  style: StyleEntry;
  showCaptions?: boolean;
}): CompiledStagePayload {
  const { storyboard, style, showCaptions = true } = opts;
  const theme = resolveStyleTheme(style, storyboard.brandKit?.accentOverride);

  const chapters = storyboard.beats.map((b) => ({
    title: b.chapterTitle,
    start: b.startSec,
    end: b.endSec,
  }));

  const captions = storyboard.beats.flatMap((b) =>
    buildCaptionChunksForBeat(b.id, b.narration, b.startSec, b.endSec, storyboard.lang, storyboard.aspect)
  );

  const events = storyboard.beats.flatMap((b) =>
    (b.sfx || []).map((ev) => ({
      t: Number((b.startSec + ev.offsetSec).toFixed(2)),
      sfx: ev.type,
    }))
  );

  const narrationFull = storyboard.beats.map((b) => b.narration).join(" ");

  return {
    storyboard,
    theme,
    styleId: style.id,
    styleTitle: style.titleEn,
    chapters,
    captions,
    events,
    narrationFull,
    showCaptions,
    captionStyle: storyboard.captionStyle || "modern_box",
    captionHighlight: storyboard.captionHighlight !== false,
  };
}

/**
 * Compiles a validated ExplainerStoryboard JSON + doorlessai/explainer-video StyleEntry
 * into a standalone, deterministic, dual-aspect (16:9 & 9:16) ExplainerStage HTML document.
 *
 * Features:
 * - 6 distinct tactile visual skins powered by cinema-fx, sketch-fx, primitives & cinema
 * - 14 visual archetypes including education-focused quiz-check, formula-breakdown, world-map-route, donut-breakdown & code-terminal-diff
 * - Zero-truncation timed caption chunking
 * - Flicker-free postMessage payload hot-reload
 * - Brand/classroom watermark & custom image overlay support
 */
export function compileStoryboardToHtml(opts: CompileOptions): string {
  const { storyboard, style, embedMode = true, showCaptions = true } = opts;
  const payload = compileStoryboardPayload({ storyboard, style, showCaptions });
  const theme = payload.theme;
  const base = opts.runtimeBasePath.replace(/\/+$/, "");

  return `<!DOCTYPE html>
<html lang="${storyboard.lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${storyboard.title.replace(/</g, "&lt;")}</title>
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: ${theme.bg};
      font-family: "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", Inter, sans-serif;
    }
  </style>
</head>
<body>
<script type="module">
import { ExplainerStage } from "${base}/runtime/stage.js";
import { clamp, lerp, Easing, spring, sceneWindow, createRng, withAlpha, lerpColor } from "${base}/runtime/motion.js";
import {
  drawPaperBackground,
  drawTechGrid,
  drawDotGrid,
  drawRadialGlow,
  drawVignette,
  drawScanlines,
  drawCard,
  drawRippedPaperCard,
  drawWindowChrome,
  drawHighlighter,
  drawStamp,
  drawDonutChart,
  drawWorldMap,
  lonLatToXY,
  drawRouteArc,
  drawMapPin,
  drawFlowEdge
} from "${base}/runtime/primitives.js";
import { drawCutTransition } from "${base}/runtime/cinema.js";
import {
  drawSpotlightBackdrop,
  drawBokehDust,
  drawLiquidGlassCard
} from "${base}/runtime/cinema-fx.js";
import {
  drawSketchCircle,
  drawMarkerStroke,
  drawSketchCharacter,
  drawWatercolorWash,
  drawHalftoneDots
} from "${base}/runtime/sketch-fx.js";

let PAYLOAD = ${safeJsonForScript(payload)};
let SB = PAYLOAD.storyboard;
let TH = PAYLOAD.theme;
let CUT_TIMES = SB.beats.slice(1).map((b) => b.startSec);

const FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", Inter, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
const EMBED_MODE = ${embedMode ? "true" : "false"};

// Cache for optional user-uploaded beat images
const IMAGE_CACHE = new Map();
function getLoadedImage(dataUrl) {
  if (!dataUrl) return null;
  let entry = IMAGE_CACHE.get(dataUrl);
  if (!entry) {
    const img = new Image();
    entry = { img, loaded: false };
    img.onload = () => {
      entry.loaded = true;
      if (stage && !stage.playing) stage.seekTo(stage.currentTime);
    };
    img.src = dataUrl;
    IMAGE_CACHE.set(dataUrl, entry);
  }
  return entry.loaded ? entry.img : null;
}

const stage = new ExplainerStage({
  id: SB.styleId + "-generated",
  title: SB.title,
  aspect: SB.aspect,
  duration: SB.totalDurationSec,
  fps: 30,
  bg: TH.bg,
  bgm: SB.bgm,
  narration: PAYLOAD.narrationFull,
  chapters: PAYLOAD.chapters,
  captions: PAYLOAD.captions,
  events: PAYLOAD.events,
  capture: false,
});

if (EMBED_MODE && !stage.captureMode) {
  stage.minimalHud = true;
  stage.playing = false;
  const hud = document.getElementById("explainer-hud");
  if (hud) hud.style.display = "none";
}

const rng = createRng(20261220);
const PARTICLES = Array.from({ length: 42 }, () => ({
  x: rng(),
  y: rng(),
  r: 1.5 + rng() * 4.2,
  speed: 0.008 + rng() * 0.022,
  phase: rng() * Math.PI * 2,
  alpha: 0.14 + rng() * 0.34,
}));

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/* ==================== 6-SKIN TACTILE CARD & BACKDROP SYSTEM ==================== */

function drawSkinCard(ctx, x, y, w, h, opts = {}) {
  const { highlighted = false, alpha = 1, radius = 20, seed = 19, sheenTime = null } = opts;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha, 0, 1);

  if (TH.skin === "liquid-glass") {
    drawLiquidGlassCard(ctx, x, y, w, h, {
      radius,
      tintTop: highlighted ? withAlpha(TH.accent, 0.22) : "rgba(18, 26, 46, 0.86)",
      tintBottom: highlighted ? withAlpha(TH.accentSecondary, 0.16) : "rgba(9, 13, 25, 0.92)",
      accent: highlighted ? TH.accent : TH.accentSecondary,
      borderAlpha: highlighted ? 0.85 : 0.36,
      glow: highlighted,
      sheenTime,
      alpha: 1,
    });
  } else if (TH.skin === "editorial-paper") {
    drawRippedPaperCard(ctx, x, y, w, h, {
      fill: highlighted ? withAlpha(TH.accent, 0.12) : "#FFFDF9",
      stroke: highlighted ? TH.accent : "rgba(20, 22, 26, 0.16)",
      seed,
      jag: 4.5,
      alpha: 1,
    });
    if (highlighted) {
      ctx.fillStyle = TH.accent;
      ctx.fillRect(x, y, 6, h - 4);
    }
  } else if (TH.skin === "sketch-whiteboard") {
    drawCard(ctx, x, y, w, h, {
      radius: 14,
      fill: highlighted ? withAlpha(TH.highlight, TH.isLight ? 0.25 : 0.16) : TH.surface,
      stroke: "transparent",
      strokeWidth: 0,
      shadowBlur: TH.isLight ? 14 : 20,
      shadowY: 6,
    });
    const borderPts = [
      [x + 4, y + 4],
      [x + w - 4, y + 3],
      [x + w - 3, y + h - 4],
      [x + 4, y + h - 3],
      [x + 4, y + 4],
    ];
    drawMarkerStroke(ctx, borderPts, 1, {
      color: highlighted ? TH.accent : withAlpha(TH.ink, 0.45),
      width: highlighted ? 3.5 : 2.2,
      wobble: 1.3,
      seed,
    });
  } else if (TH.skin === "cyber-terminal") {
    drawCard(ctx, x, y, w, h, {
      radius: 14,
      fill: highlighted ? withAlpha(TH.accent, 0.18) : "rgba(10, 16, 28, 0.88)",
      stroke: highlighted ? TH.accent : withAlpha(TH.accent, 0.28),
      strokeWidth: highlighted ? 2.5 : 1.4,
    });
    ctx.fillStyle = highlighted ? TH.accent : TH.accentSecondary;
    ctx.fillRect(x + 1, y + 14, 4, Math.max(16, h - 28));
  } else if (TH.skin === "noir-dossier") {
    drawCard(ctx, x, y, w, h, {
      radius: 16,
      fill: highlighted ? withAlpha(TH.accent, 0.16) : "rgba(16, 18, 24, 0.86)",
      stroke: highlighted ? TH.accent : "rgba(255,255,255,0.13)",
      strokeWidth: highlighted ? 2.5 : 1.3,
    });
    // Corner registration ticks
    ctx.strokeStyle = withAlpha(highlighted ? TH.accent : TH.ink, 0.35);
    ctx.lineWidth = 2;
    const len = 12;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 8 + len); ctx.lineTo(x + 8, y + 8); ctx.lineTo(x + 8 + len, y + 8);
    ctx.moveTo(x + w - 8 - len, y + h - 8); ctx.lineTo(x + w - 8, y + h - 8); ctx.lineTo(x + w - 8, y + h - 8 - len);
    ctx.stroke();
  } else {
    drawCard(ctx, x, y, w, h, {
      radius,
      fill: highlighted ? withAlpha(TH.accent, TH.isLight ? 0.15 : 0.2) : TH.surface,
      stroke: highlighted ? TH.accent : TH.surfaceBorder,
      strokeWidth: highlighted ? 3 : 1.5,
    });
  }
  ctx.restore();
}

function drawBackdrop(ctx, st, t, beatIdx) {
  const { W, H } = st;
  if (TH.skin === "editorial-paper") {
    drawPaperBackground(ctx, W, H, TH.bg, TH.ink, 101);
    drawHalftoneDots(ctx, W * 0.62, 0, W * 0.38, H * 0.42, {
      spacing: 18,
      radius: 2.6,
      color: withAlpha(TH.accent, 0.08),
      angle: 0.22,
    });
    drawDotGrid(ctx, W, H, { spacing: 56, radius: 1.15, color: withAlpha(TH.ink, 0.055) });
    drawRadialGlow(ctx, W * 0.16, H * 0.82, Math.max(W, H) * 0.45, TH.accentSecondary, 0.06);
  } else if (TH.skin === "sketch-whiteboard") {
    drawPaperBackground(ctx, W, H, TH.bg, TH.ink, 307);
    drawDotGrid(ctx, W, H, { spacing: 44, radius: 1.35, color: withAlpha(TH.ink, 0.08) });
    drawWatercolorWash(ctx, W * 0.84, H * 0.22, W * 0.24, H * 0.2, TH.accent, { alpha: 0.07, seed: 41 + beatIdx });
    drawWatercolorWash(ctx, W * 0.14, H * 0.78, W * 0.22, H * 0.18, TH.accentSecondary, { alpha: 0.06, seed: 83 + beatIdx });
  } else if (TH.skin === "liquid-glass") {
    drawSpotlightBackdrop(ctx, W, H, t, {
      bgTop: TH.bg,
      bgBottom: TH.bgAlt,
      primaryGlow: TH.accent,
      secondaryGlow: TH.accentSecondary,
      glowAlpha: 0.22,
      coneAlpha: 0.08,
      gridAlpha: 0.035,
    });
    drawBokehDust(ctx, W, H, t, { count: 28, color: TH.accent, accent: TH.highlight, alpha: 0.32 });
  } else if (TH.skin === "cyber-terminal") {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, TH.bg);
    grad.addColorStop(1, TH.bgAlt);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    drawTechGrid(ctx, W, H, {
      spacing: 60,
      minor: withAlpha(TH.accent, 0.05),
      major: withAlpha(TH.accent, 0.12),
      offsetX: (t * 16) % 60,
      offsetY: (t * 10) % 60,
    });
    drawRadialGlow(ctx, W * (beatIdx % 2 === 0 ? 0.24 : 0.76), H * 0.34, Math.max(W, H) * 0.5, TH.accent, 0.16);
    drawScanlines(ctx, W, H, 0.045, 4);
  } else if (TH.skin === "noir-dossier") {
    drawSpotlightBackdrop(ctx, W, H, t, {
      bgTop: TH.bg,
      bgBottom: TH.bgAlt,
      primaryGlow: TH.accent,
      secondaryGlow: TH.accentSecondary,
      glowAlpha: 0.14,
      coneAlpha: 0.11,
      gridAlpha: 0.02,
    });
    drawBokehDust(ctx, W, H, t, { count: 22, color: TH.inkMuted, accent: TH.accent, alpha: 0.22, seed: 511 });
  } else {
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.32, 40, W * 0.5, H * 0.5, Math.max(W, H) * 0.82);
    grad.addColorStop(0, TH.bgAlt);
    grad.addColorStop(1, TH.bg);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    const orbitX = W * 0.5 + Math.cos(t * 0.22 + beatIdx) * W * 0.22;
    const orbitY = H * 0.42 + Math.sin(t * 0.18 + beatIdx) * H * 0.14;
    drawRadialGlow(ctx, orbitX, orbitY, Math.max(W, H) * 0.46, TH.accent, 0.18);
    drawRadialGlow(ctx, W - orbitX * 0.85, H * 0.72, Math.max(W, H) * 0.42, TH.accentSecondary, 0.13);
    ctx.save();
    for (let i = 0; i < PARTICLES.length; i++) {
      const p = PARTICLES[i];
      const px = ((p.x + t * p.speed) % 1.05 - 0.025) * W;
      const py = ((p.y + Math.sin(t * 0.6 + p.phase) * 0.015 + 1) % 1) * H;
      ctx.fillStyle = withAlpha(i % 3 === 0 ? TH.accent : TH.ink, p.alpha * 0.45);
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (!TH.isLight) {
    drawVignette(ctx, W, H, 0.34, "#000000");
  }
}

function drawChromeHeader(st, t, beat, beatIdx) {
  const ctx = st.ctx;
  const { safe, W } = st;
  const progress = clamp(t / Math.max(0.1, SB.totalDurationSec), 0, 1);

  ctx.save();
  ctx.fillStyle = withAlpha(TH.ink, 0.1);
  ctx.fillRect(safe.left, safe.top - 22, safe.w, 4);
  ctx.fillStyle = TH.accent;
  ctx.fillRect(safe.left, safe.top - 22, safe.w * progress, 4);
  ctx.restore();

  st.drawText(beat.chapterTitle, safe.left, safe.top + 8, {
    size: st.isPortrait ? 24 : 22,
    weight: 700,
    family: FONT,
    color: TH.accent,
    baseline: "top",
    maxWidth: safe.w * 0.62,
    role: "chapter",
  });

  const rightLabel = SB.education?.subject
    ? \`\${SB.education.subject} · \${beatIdx + 1}/\${SB.beats.length}\`
    : \`\${beatIdx + 1} / \${SB.beats.length}\`;

  st.drawText(rightLabel, safe.right, safe.top + 8, {
    size: st.isPortrait ? 20 : 19,
    weight: 700,
    family: MONO,
    color: TH.inkMuted,
    align: "right",
    baseline: "top",
    maxWidth: safe.w * 0.36,
    role: "counter",
  });

  ctx.save();
  ctx.strokeStyle = withAlpha(TH.ink, 0.1);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(safe.left, safe.top + 48);
  ctx.lineTo(W - safe.left, safe.top + 48);
  ctx.stroke();
  ctx.restore();
}

function drawWatermark(st) {
  const text = SB.brandKit?.watermarkText?.trim();
  if (!text) return;
  const pos = SB.brandKit?.watermarkPos || "bottom-right";
  const { safe } = st;
  const y = pos === "top-right" ? safe.top - 52 : st.H - 36;
  const x = pos === "bottom-left" ? safe.left : safe.right;
  const align = pos === "bottom-left" ? "left" : "right";

  st.drawText(text, x, y, {
    size: 16,
    weight: 700,
    family: MONO,
    color: withAlpha(TH.inkMuted, 0.65),
    align,
    baseline: "middle",
    maxWidth: 360,
    decorative: true,
    role: "watermark",
  });
}

function drawBeatHeading(st, beat, localT, alpha, topY) {
  const { safe, isPortrait } = st;
  const rise = (1 - Easing.easeOutCubic(clamp(localT / 0.55, 0, 1))) * 24;
  const hSize = isPortrait ? 56 : 58;
  const sSize = isPortrait ? 27 : 26;

  st.drawText(beat.headline, safe.left, topY + rise, {
    size: hSize,
    weight: 800,
    family: FONT,
    color: TH.ink,
    baseline: "top",
    alpha,
    maxWidth: safe.w,
    role: "headline",
  });

  let nextY = topY + hSize + 16;
  if (beat.subline) {
    const subAlpha = alpha * Easing.easeOutCubic(clamp((localT - 0.14) / 0.5, 0, 1));
    st.drawText(beat.subline, safe.left, nextY + rise * 0.6, {
      size: sSize,
      weight: 500,
      family: FONT,
      color: TH.inkMuted,
      baseline: "top",
      alpha: subAlpha,
      maxWidth: safe.w,
      role: "subline",
    });
    nextY += sSize + 20;
  }
  return nextY;
}

function drawOptionalBeatImage(ctx, st, beat, x, y, w, h, alpha) {
  if (!beat.data?.imageDataUrl) return false;
  const img = getLoadedImage(beat.data.imageDataUrl);
  if (!img) return false;

  ctx.save();
  ctx.globalAlpha *= alpha;
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.clip();
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let dw = w, dh = h, dx = x, dy = y;
  if (imgRatio > boxRatio) {
    dw = h * imgRatio;
    dx = x - (dw - w) / 2;
  } else {
    dh = w / imgRatio;
    dy = y - (dh - h) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha *= alpha;
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.strokeStyle = withAlpha(TH.accent, 0.55);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
  return true;
}

function drawBottomCaption(st, t) {
  if (!PAYLOAD.showCaptions) return;
  const active = PAYLOAD.captions.find((c) => t >= c.start && t <= c.end);
  if (!active || !active.text) return;

  const fadeIn = clamp((t - active.start) / 0.16, 0, 1);
  const fadeOut = clamp((active.end - t) / 0.16, 0, 1);
  const alpha = Math.min(fadeIn, fadeOut);
  if (alpha < 0.02) return;

  const { ctx, W, safe, isPortrait } = st;
  const stylePreset = PAYLOAD.captionStyle || "modern_box";
  const fontSize = isPortrait ? 31 : 30;
  const maxTextW = safe.w * (isPortrait ? 0.92 : 0.8);
  const words = active.text.trim().split(/\\s+/);

  ctx.save();
  ctx.font = \`600 \${fontSize}px \${FONT}\`;
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width <= maxTextW) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  const visibleLines = lines.slice(0, 2);
  const widest = Math.max(...visibleLines.map((l) => ctx.measureText(l).width), 220);
  ctx.restore();

  const lineH = fontSize * 1.38;
  const padX = 28;
  const padY = 15;
  const boxW = Math.min(safe.w, widest + padX * 2);
  const boxH = visibleLines.length * lineH + padY * 2 - (lineH - fontSize) * 0.35;
  const boxX = (W - boxW) / 2;
  const boxY = safe.bottom - boxH;

  const chunkProgress = clamp((t - active.start) / Math.max(0.25, active.end - active.start), 0, 1);

  const drawHighlightedLine = (lineStr, yPos, textColor, weight, shadowOpts = {}) => {
    st.drawText(lineStr, W / 2, yPos, {
      size: fontSize,
      weight,
      family: FONT,
      color: textColor,
      align: "center",
      baseline: "top",
      alpha,
      maxWidth: boxW - padX * 1.4,
      role: "caption",
      ...shadowOpts,
    });
  };

  const drawReadingBar = () => {
    if (PAYLOAD.captionHighlight === false || visibleLines.length === 0) return;
    ctx.save();
    ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = withAlpha(TH.accent, 0.25);
    ctx.fillRect(boxX + 12, boxY + boxH - 4, boxW - 24, 3);
    ctx.fillStyle = stylePreset === "cinema_yellow" ? "#FDE047" : TH.accent;
    ctx.fillRect(boxX + 12, boxY + boxH - 4, (boxW - 24) * chunkProgress, 3);
    ctx.restore();
  };

  if (stylePreset === "cinema_yellow") {
    ctx.save();
    ctx.globalAlpha = alpha;
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fillStyle = "rgba(4, 6, 12, 0.78)";
    ctx.fill();
    ctx.restore();
    drawReadingBar();
    for (let i = 0; i < visibleLines.length; i++) {
      drawHighlightedLine(visibleLines[i], boxY + padY + i * lineH, "#FDE047", 800, {
        shadowBlur: 10,
        shadowColor: "rgba(0,0,0,0.85)",
      });
    }
  } else if (stylePreset === "edu_minimal") {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = TH.isLight ? "rgba(255, 255, 255, 0.92)" : "rgba(9, 13, 22, 0.88)";
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 10);
    ctx.fill();
    ctx.fillStyle = TH.accent;
    ctx.fillRect(boxX, boxY, 6, boxH);
    ctx.restore();
    drawReadingBar();
    for (let i = 0; i < visibleLines.length; i++) {
      drawHighlightedLine(visibleLines[i], boxY + padY + i * lineH, TH.isLight ? "#0F172A" : "#F8FAFC", 700);
    }
  } else {
    ctx.save();
    ctx.globalAlpha = alpha;
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 16);
    ctx.fillStyle = TH.isLight ? "rgba(15, 23, 42, 0.88)" : "rgba(6, 10, 18, 0.82)";
    ctx.fill();
    ctx.strokeStyle = withAlpha(TH.accent, 0.35);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    drawReadingBar();
    for (let i = 0; i < visibleLines.length; i++) {
      drawHighlightedLine(visibleLines[i], boxY + padY + i * lineH, "#FFFFFF", 600);
    }
  }
}

/* ==================== 14 VISUAL ARCHETYPES ==================== */

function renderParadoxHook(st, beat, localT, dur, alpha) {
  const { ctx, W, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const zoneTop = safe.top + 74;
  const zoneBot = safe.bottom - captionGuard;
  const cx = W / 2;
  const cy = lerp(zoneTop, zoneBot, 0.43);

  const pop = spring(Math.max(0, localT - 0.08), { stiffness: 170, damping: 16 });
  const metric = beat.data?.metricPrimary || "?!";
  const badge = beat.data?.badgeText || beat.chapterTitle;

  ctx.save();
  ctx.globalAlpha = alpha;
  const baseR = isPortrait ? 205 : 215;
  if (TH.skin === "sketch-whiteboard") {
    drawSketchCircle(ctx, cx, cy - 20, baseR * 0.85, baseR * 0.72, clamp(localT / 0.85, 0, 1), {
      color: TH.accent,
      width: 5,
      seed: 19,
    });
  } else {
    for (let i = 0; i < 3; i++) {
      const ringP = Easing.easeOutQuart(clamp((localT - i * 0.14) / 0.85, 0, 1));
      const r = baseR * (0.72 + i * 0.28) * ringP + Math.sin(localT * 2.2 + i) * 6;
      ctx.strokeStyle = withAlpha(i === 0 ? TH.accent : TH.accentSecondary, (0.34 - i * 0.09) * ringP);
      ctx.lineWidth = i === 0 ? 4 : 2;
      ctx.setLineDash(i === 1 ? [14, 10] : []);
      ctx.beginPath();
      ctx.arc(cx, cy - 20, Math.max(10, r), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    drawRadialGlow(ctx, cx, cy - 20, baseR * 1.45, TH.accent, 0.24 * clamp(pop, 0, 1));
  }
  ctx.restore();

  const badgeAlpha = alpha * Easing.easeOutCubic(clamp(localT / 0.4, 0, 1));
  st.drawChip(badge, cx, zoneTop + 26, {
    align: "center",
    size: 20,
    weight: 700,
    bg: withAlpha(TH.accent, 0.16),
    border: withAlpha(TH.accent, 0.55),
    color: TH.accent,
    alpha: badgeAlpha,
    family: MONO,
  });

  const mSize = isPortrait ? 150 : 172;
  st.drawText(metric, cx, cy - 28, {
    size: mSize * lerp(0.75, 1, clamp(pop, 0, 1.06)),
    weight: 900,
    family: FONT,
    color: TH.accent,
    align: "center",
    baseline: "middle",
    alpha,
    maxWidth: safe.w * 0.9,
    shadowBlur: TH.isLight ? 0 : 32,
    shadowColor: withAlpha(TH.accent, 0.45),
    role: "metric",
  });

  const textBaseY = cy + (isPortrait ? 124 : 110);
  const hAlpha = alpha * Easing.easeOutCubic(clamp((localT - 0.28) / 0.5, 0, 1));
  st.drawText(beat.headline, cx, textBaseY, {
    size: isPortrait ? 54 : 62,
    weight: 800,
    family: FONT,
    color: TH.ink,
    align: "center",
    baseline: "top",
    alpha: hAlpha,
    maxWidth: safe.w * 0.94,
    role: "headline",
  });

  const subText = beat.subline || beat.data?.metricSecondary || "";
  if (subText) {
    const sAlpha = alpha * Easing.easeOutCubic(clamp((localT - 0.52) / 0.5, 0, 1));
    st.drawText(subText, cx, textBaseY + (isPortrait ? 76 : 82), {
      size: 27,
      weight: 500,
      family: FONT,
      color: TH.inkMuted,
      align: "center",
      baseline: "top",
      alpha: sAlpha,
      maxWidth: safe.w * 0.88,
      role: "subline",
    });
  }
}

function renderScaleComparison(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 22;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(240, contentBot - contentTop);

  const rawItems = beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "기준값", value: 25, detail: "25%" },
        { label: "비교 대상", value: 85, detail: "85%", highlight: true },
      ];
  const items = rawItems.slice(0, 4);
  const maxVal = Math.max(...items.map((it) => Number(it.value) || 10), 1);

  if (!isPortrait) {
    const gap = 42;
    const barW = Math.min(260, (safe.w - gap * (items.length - 1)) / items.length);
    const totalW = barW * items.length + gap * (items.length - 1);
    const startX = safe.left + (safe.w - totalW) / 2;
    const baseY = contentBot - 68;
    const maxBarH = Math.max(120, areaH - 135);

    ctx.save();
    ctx.globalAlpha = alpha * 0.35;
    ctx.strokeStyle = TH.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(safe.left, baseY);
    ctx.lineTo(safe.right, baseY);
    ctx.stroke();
    ctx.restore();

    items.forEach((it, idx) => {
      const p = Easing.easeOutQuart(clamp((localT - 0.25 - idx * 0.22) / 0.85, 0, 1));
      const val = Number(it.value) || (idx + 1) * 30;
      const h = Math.max(28, (val / maxVal) * maxBarH * p);
      const x = startX + idx * (barW + gap);
      const y = baseY - h;
      const col = it.highlight ? TH.accent : idx % 2 === 0 ? TH.accentSecondary : lerpColor(TH.inkMuted, TH.accentSecondary, 0.4);

      ctx.save();
      ctx.globalAlpha = alpha;
      const grad = ctx.createLinearGradient(x, y, x, baseY);
      grad.addColorStop(0, col);
      grad.addColorStop(1, withAlpha(col, 0.35));
      roundRectPath(ctx, x, y, barW, h, 14);
      ctx.fillStyle = grad;
      ctx.fill();
      if (it.highlight) {
        ctx.strokeStyle = TH.highlight;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();

      const detailText = it.detail || String(Math.round(val * p));
      st.drawText(detailText, x + barW / 2, y - 16, {
        size: it.highlight ? 36 : 30,
        weight: 800,
        family: MONO,
        color: it.highlight ? TH.accent : TH.ink,
        align: "center",
        baseline: "bottom",
        alpha: alpha * p,
        maxWidth: barW + 24,
        role: "bar-value",
      });

      st.drawText(it.label, x + barW / 2, baseY + 18, {
        size: 24,
        weight: 700,
        family: FONT,
        color: it.highlight ? TH.ink : TH.inkMuted,
        align: "center",
        baseline: "top",
        alpha: alpha * clamp((localT - 0.15) / 0.4, 0, 1),
        maxWidth: barW + 24,
        role: "bar-label",
      });
    });
  } else {
    const rowH = Math.min(180, areaH / items.length);
    items.forEach((it, idx) => {
      const p = Easing.easeOutQuart(clamp((localT - 0.25 - idx * 0.22) / 0.85, 0, 1));
      const val = Number(it.value) || (idx + 1) * 30;
      const y = contentTop + idx * rowH + 10;
      const barH = Math.min(54, rowH * 0.38);
      const barW = Math.max(48, (val / maxVal) * safe.w * 0.72 * p);
      const col = it.highlight ? TH.accent : TH.accentSecondary;

      st.drawText(it.label, safe.left, y, {
        size: 28,
        weight: 700,
        family: FONT,
        color: it.highlight ? TH.ink : TH.inkMuted,
        baseline: "top",
        alpha,
        maxWidth: safe.w * 0.7,
        role: "bar-label",
      });

      const barY = y + 42;
      ctx.save();
      ctx.globalAlpha = alpha;
      roundRectPath(ctx, safe.left, barY, safe.w, barH, 12);
      ctx.fillStyle = withAlpha(TH.ink, 0.08);
      ctx.fill();
      roundRectPath(ctx, safe.left, barY, barW, barH, 12);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.restore();

      st.drawText(it.detail || String(Math.round(val * p)), safe.right, y, {
        size: 30,
        weight: 800,
        family: MONO,
        color: it.highlight ? TH.accent : TH.ink,
        align: "right",
        baseline: "top",
        alpha: alpha * p,
        maxWidth: safe.w * 0.28,
        role: "bar-value",
      });
    });
  }
}

function renderConceptFlow(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 24;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(220, contentBot - contentTop);

  const items = (beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "입력", detail: "원인 요소" },
        { label: "변환", detail: "핵심 원리", highlight: true },
        { label: "결과", detail: "최종 현상" },
      ]
  ).slice(0, 4);

  const count = items.length;

  if (!isPortrait) {
    const gap = 50;
    const cardW = (safe.w - gap * (count - 1)) / count;
    const cardH = Math.min(280, areaH * 0.78);
    const cy = contentTop + (areaH - cardH) / 2;

    for (let i = 0; i < count - 1; i++) {
      const edgeP = Easing.easeOutCubic(clamp((localT - 0.35 - i * 0.32) / 0.55, 0, 1));
      const x1 = safe.left + i * (cardW + gap) + cardW + 6;
      const x2 = safe.left + (i + 1) * (cardW + gap) - 6;
      const midY = cy + cardH / 2;
      ctx.save();
      ctx.globalAlpha = alpha;
      drawFlowEdge(ctx, { x: x1, y: midY }, { x: x2, y: midY }, edgeP, {
        color: TH.accent,
        lineWidth: 4,
        packetT: (localT * 0.8 + i * 0.3) % 1,
        packetColor: TH.highlight,
        vertical: false,
      });
      ctx.restore();
    }

    items.forEach((it, idx) => {
      const p = Easing.easeOutBack(clamp((localT - 0.15 - idx * 0.26) / 0.62, 0, 1));
      const x = safe.left + idx * (cardW + gap);
      const yOff = (1 - p) * 26;

      drawSkinCard(ctx, x, cy + yOff, cardW, cardH, {
        highlighted: Boolean(it.highlight),
        alpha: alpha * clamp(p, 0, 1),
        radius: 22,
        seed: 21 + idx * 7,
        sheenTime: localT + idx * 0.4,
      });

      st.drawText(\`0\${idx + 1}\`, x + 24, cy + yOff + 22, {
        size: 22,
        weight: 800,
        family: MONO,
        color: it.highlight ? TH.accent : TH.inkMuted,
        baseline: "top",
        alpha: alpha * clamp(p, 0, 1),
        maxWidth: 64,
        role: "step-num",
      });

      st.drawText(it.label, x + 24, cy + yOff + 64, {
        size: 31,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * clamp(p, 0, 1),
        maxWidth: cardW - 48,
        role: "node-title",
      });

      if (it.detail) {
        st.drawParagraph(it.detail, x + 24, cy + yOff + 120, cardW - 48, 34, {
          size: 23,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          baseline: "top",
          alpha: alpha * clamp(p, 0, 1),
          role: "node-detail",
        });
      }
    });
  } else {
    const gap = 44;
    const cardH = Math.min(196, (areaH - gap * (count - 1)) / count);
    for (let i = 0; i < count - 1; i++) {
      const edgeP = Easing.easeOutCubic(clamp((localT - 0.35 - i * 0.3) / 0.5, 0, 1));
      const y1 = contentTop + i * (cardH + gap) + cardH + 4;
      const y2 = contentTop + (i + 1) * (cardH + gap) - 4;
      const midX = safe.left + safe.w / 2;
      ctx.save();
      ctx.globalAlpha = alpha;
      drawFlowEdge(ctx, { x: midX, y: y1 }, { x: midX, y: y2 }, edgeP, {
        color: TH.accent,
        lineWidth: 4,
        packetT: (localT * 0.8 + i * 0.3) % 1,
        packetColor: TH.highlight,
        vertical: true,
      });
      ctx.restore();
    }

    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.15 - idx * 0.24) / 0.6, 0, 1));
      const y = contentTop + idx * (cardH + gap) + (1 - p) * 20;
      drawSkinCard(ctx, safe.left, y, safe.w, cardH, {
        highlighted: Boolean(it.highlight),
        alpha: alpha * p,
        radius: 20,
        seed: 41 + idx * 9,
      });

      st.drawText(\`0\${idx + 1} · \${it.label}\`, safe.left + 26, y + 24, {
        size: 31,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: safe.w - 52,
        role: "node-title",
      });
      if (it.detail) {
        st.drawText(it.detail, safe.left + 26, y + 74, {
          size: 24,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          baseline: "top",
          alpha: alpha * p,
          maxWidth: safe.w - 52,
          role: "node-detail",
        });
      }
    });
  }
}

function renderSplitContrast(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 22;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const leftTitle = beat.data?.leftTitle || "흔한 오개념";
  const rightTitle = beat.data?.rightTitle || "실제 원리";
  const leftPoints = (beat.data?.leftPoints || ["기존 생각"]).slice(0, 3);
  const rightPoints = (beat.data?.rightPoints || ["정확한 과학·개념 원리"]).slice(0, 3);

  const pLeft = Easing.easeOutCubic(clamp((localT - 0.15) / 0.55, 0, 1));
  const pRight = Easing.easeOutCubic(clamp((localT - 0.4) / 0.55, 0, 1));

  if (!isPortrait) {
    const gap = 40;
    const colW = (safe.w - gap) / 2;
    const leftX = safe.left;
    const rightX = safe.left + colW + gap;

    drawSkinCard(ctx, leftX, contentTop, colW, areaH, { highlighted: false, alpha: alpha * pLeft, radius: 24, seed: 31 });
    st.drawText(leftTitle, leftX + 36, contentTop + 34, {
      size: 33,
      weight: 800,
      family: FONT,
      color: TH.inkMuted,
      baseline: "top",
      alpha: alpha * pLeft,
      maxWidth: colW - 72,
      role: "split-left-title",
    });

    leftPoints.forEach((pt, idx) => {
      const sp = Easing.easeOutCubic(clamp((localT - 0.35 - idx * 0.2) / 0.45, 0, 1));
      st.drawText(\`✕  \${pt}\`, leftX + 36, contentTop + 102 + idx * 66, {
        size: 26,
        weight: 600,
        family: FONT,
        color: TH.inkMuted,
        baseline: "top",
        alpha: alpha * sp,
        maxWidth: colW - 72,
        role: "split-left-item",
      });
    });

    drawSkinCard(ctx, rightX, contentTop, colW, areaH, {
      highlighted: true,
      alpha: alpha * pRight,
      radius: 24,
      seed: 37,
      sheenTime: localT,
    });
    st.drawText(rightTitle, rightX + 36, contentTop + 34, {
      size: 33,
      weight: 800,
      family: FONT,
      color: TH.accent,
      baseline: "top",
      alpha: alpha * pRight,
      maxWidth: colW - 72,
      role: "split-right-title",
    });

    rightPoints.forEach((pt, idx) => {
      const sp = Easing.easeOutCubic(clamp((localT - 0.6 - idx * 0.2) / 0.45, 0, 1));
      st.drawText(\`✓  \${pt}\`, rightX + 36, contentTop + 102 + idx * 66, {
        size: 26,
        weight: 700,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * sp,
        maxWidth: colW - 72,
        role: "split-right-item",
      });
    });
  } else {
    const gap = 30;
    const panelH = (areaH - gap) / 2;
    const panels = [
      { title: leftTitle, pts: leftPoints, y: contentTop, p: pLeft, accented: false, prefix: "✕  " },
      { title: rightTitle, pts: rightPoints, y: contentTop + panelH + gap, p: pRight, accented: true, prefix: "✓  " },
    ];
    panels.forEach((panel, pIdx) => {
      drawSkinCard(ctx, safe.left, panel.y, safe.w, panelH, {
        highlighted: panel.accented,
        alpha: alpha * panel.p,
        radius: 22,
        seed: 61 + pIdx * 7,
      });

      st.drawText(panel.title, safe.left + 30, panel.y + 26, {
        size: 32,
        weight: 800,
        family: FONT,
        color: panel.accented ? TH.accent : TH.inkMuted,
        baseline: "top",
        alpha: alpha * panel.p,
        maxWidth: safe.w - 60,
        role: "split-title",
      });

      panel.pts.forEach((pt, idx) => {
        st.drawText(panel.prefix + pt, safe.left + 30, panel.y + 84 + idx * 52, {
          size: 25,
          weight: panel.accented ? 700 : 500,
          family: FONT,
          color: panel.accented ? TH.ink : TH.inkMuted,
          baseline: "top",
          alpha: alpha * panel.p,
          maxWidth: safe.w - 60,
          role: "split-item",
        });
      });
    });
  }
}

function renderDataCurve(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 22;
  const contentBot = safe.bottom - captionGuard;

  const pts = beat.data?.curvePoints?.length >= 3 ? beat.data.curvePoints : [10, 14, 21, 32, 48, 72, 108, 160];
  const minV = Math.min(...pts, 0);
  const maxV = Math.max(...pts, 10);
  const span = Math.max(1, maxV - minV);

  const boxX = safe.left + 12;
  const boxY = contentTop + 10;
  const boxW = safe.w - 24;
  const boxH = Math.max(220, contentBot - boxY - 20);

  drawSkinCard(ctx, boxX, boxY, boxW, boxH, { highlighted: false, alpha, radius: 24, seed: 71 });

  ctx.save();
  ctx.globalAlpha = alpha;
  const padX = 56;
  const padTop = 58;
  const padBot = 54;
  const plotX = boxX + padX;
  const plotY = boxY + padTop;
  const plotW = boxW - padX * 2;
  const plotH = boxH - padTop - padBot;

  ctx.strokeStyle = withAlpha(TH.ink, 0.1);
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const gy = plotY + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();
  }

  const prog = Easing.easeOutCubic(clamp((localT - 0.2) / Math.min(2.2, dur * 0.55), 0, 1));
  const coords = pts.map((v, i) => ({
    x: plotX + (plotW * i) / (pts.length - 1),
    y: plotY + plotH - ((v - minV) / span) * plotH * 0.9,
  }));

  const maxIdxFloat = prog * (coords.length - 1);
  const lastFull = Math.floor(maxIdxFloat);
  const frac = maxIdxFloat - lastFull;

  if (coords.length >= 2 && prog > 0.01) {
    const head = lastFull < coords.length - 1
      ? { x: lerp(coords[lastFull].x, coords[lastFull + 1].x, frac), y: lerp(coords[lastFull].y, coords[lastFull + 1].y, frac) }
      : coords[coords.length - 1];

    ctx.beginPath();
    ctx.moveTo(coords[0].x, plotY + plotH);
    for (let i = 0; i <= lastFull; i++) ctx.lineTo(coords[i].x, coords[i].y);
    ctx.lineTo(head.x, head.y);
    ctx.lineTo(head.x, plotY + plotH);
    ctx.closePath();
    const areaGrad = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
    areaGrad.addColorStop(0, withAlpha(TH.accent, 0.34));
    areaGrad.addColorStop(1, withAlpha(TH.accent, 0.01));
    ctx.fillStyle = areaGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(coords[0].x, coords[0].y);
    for (let i = 1; i <= lastFull; i++) ctx.lineTo(coords[i].x, coords[i].y);
    ctx.lineTo(head.x, head.y);
    ctx.strokeStyle = TH.accent;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();

    drawRadialGlow(ctx, head.x, head.y, 42, TH.accent, 0.55);
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(head.x, head.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = TH.accent;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();

  if (beat.data?.metricPrimary) {
    const mAlpha = alpha * Easing.easeOutCubic(clamp((localT - 0.85) / 0.5, 0, 1));
    st.drawText(beat.data.metricPrimary, plotX + 20, plotY + 12, {
      size: isPortrait ? 62 : 72,
      weight: 900,
      family: MONO,
      color: TH.accent,
      baseline: "top",
      alpha: mAlpha,
      maxWidth: plotW * 0.65,
      role: "curve-metric",
    });
    if (beat.data?.metricSecondary) {
      st.drawText(beat.data.metricSecondary, plotX + 20, plotY + (isPortrait ? 84 : 94), {
        size: 24,
        weight: 600,
        family: FONT,
        color: TH.inkMuted,
        baseline: "top",
        alpha: mAlpha,
        maxWidth: plotW * 0.72,
        role: "curve-sub",
      });
    }
  }
}

function drawOrbitSystem(ctx, st, cx, cy, maxR, coreLabel, satCount, localT, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const ringRadii = [maxR * 0.56, maxR * 0.82, maxR];
  ringRadii.forEach((r, idx) => {
    ctx.strokeStyle = withAlpha(idx === 0 ? TH.accent : TH.ink, idx === 0 ? 0.45 : 0.18);
    ctx.lineWidth = idx === 0 ? 2.5 : 1.5;
    ctx.setLineDash(idx === 1 ? [8, 8] : []);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  for (let i = 0; i < satCount; i++) {
    const r = ringRadii[i % ringRadii.length];
    const angle = localT * (0.55 + i * 0.16) + (i * Math.PI * 2) / satCount;
    const sx = cx + Math.cos(angle) * r;
    const sy = cy + Math.sin(angle) * r;

    ctx.strokeStyle = withAlpha(TH.accent, 0.35);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(sx, sy);
    ctx.stroke();

    const col = i % 2 === 0 ? TH.accent : TH.accentSecondary;
    drawRadialGlow(ctx, sx, sy, 36, col, 0.5);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(sx, sy, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const coreR = Math.max(46, maxR * 0.3);
  drawRadialGlow(ctx, cx, cy, coreR * 2.2, TH.accent, 0.38);
  const grad = ctx.createRadialGradient(cx - coreR * 0.25, cy - coreR * 0.25, 6, cx, cy, coreR);
  grad.addColorStop(0, TH.highlight);
  grad.addColorStop(0.55, TH.accent);
  grad.addColorStop(1, TH.accentSecondary);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  st.drawText(coreLabel, cx, cy, {
    size: 28,
    weight: 900,
    family: MONO,
    color: "#FFFFFF",
    align: "center",
    baseline: "middle",
    alpha,
    maxWidth: coreR * 1.65,
    role: "orbit-core",
  });
}

function renderOrbitMetaphor(st, beat, localT, dur, alpha) {
  const { ctx, W, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 18;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const items = (beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "구성 요소 A", detail: "핵심 상호작용" },
        { label: "구성 요소 B", detail: "실시간 연결", highlight: true },
        { label: "구성 요소 C", detail: "결과 도출" },
      ]
  ).slice(0, 4);

  const coreLabel = beat.data?.metricPrimary || "CORE";

  if (!isPortrait) {
    const orbitCx = safe.left + safe.w * 0.31;
    const orbitCy = contentTop + areaH * 0.5;
    const maxR = Math.min(safe.w * 0.23, areaH * 0.43);

    const hasCustomImg = drawOptionalBeatImage(ctx, st, beat, safe.left + 12, contentTop + 12, safe.w * 0.48, areaH - 24, alpha);
    if (!hasCustomImg) {
      drawOrbitSystem(ctx, st, orbitCx, orbitCy, maxR, coreLabel, items.length, localT, alpha);
    }

    const listX = safe.left + safe.w * 0.56;
    const listW = safe.w * 0.44;
    const gap = 20;
    const cardH = Math.min(118, (areaH - gap * (items.length - 1)) / items.length);
    const totalH = cardH * items.length + gap * (items.length - 1);
    const startY = contentTop + (areaH - totalH) / 2;

    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.25 - idx * 0.22) / 0.55, 0, 1));
      const y = startY + idx * (cardH + gap);
      const xShift = (1 - p) * 32;
      drawSkinCard(ctx, listX + xShift, y, listW, cardH, {
        highlighted: Boolean(it.highlight),
        alpha: alpha * p,
        radius: 18,
        seed: 91 + idx * 5,
      });

      st.drawText(it.label, listX + xShift + 24, y + 18, {
        size: 27,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: listW - 48,
        role: "orbit-label",
      });
      if (it.detail) {
        st.drawText(it.detail, listX + xShift + 24, y + 58, {
          size: 22,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          baseline: "top",
          alpha: alpha * p,
          maxWidth: listW - 48,
          role: "orbit-detail",
        });
      }
    });
  } else {
    const orbitCy = contentTop + areaH * 0.27;
    const maxR = Math.min(safe.w * 0.34, areaH * 0.22);
    const hasCustomImg = drawOptionalBeatImage(ctx, st, beat, safe.left + 24, contentTop + 8, safe.w - 48, areaH * 0.44, alpha);
    if (!hasCustomImg) {
      drawOrbitSystem(ctx, st, W / 2, orbitCy, maxR, coreLabel, items.length, localT, alpha);
    }

    const listTop = hasCustomImg ? contentTop + areaH * 0.48 : orbitCy + maxR + 48;
    const availH = Math.max(180, contentBot - listTop);
    const gap = 16;
    const cardH = Math.min(110, (availH - gap * (items.length - 1)) / items.length);

    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.25 - idx * 0.22) / 0.55, 0, 1));
      const y = listTop + idx * (cardH + gap);
      drawSkinCard(ctx, safe.left, y, safe.w, cardH, {
        highlighted: Boolean(it.highlight),
        alpha: alpha * p,
        radius: 16,
        seed: 101 + idx * 5,
      });
      st.drawText(it.label, safe.left + 24, y + 18, {
        size: 27,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: safe.w - 48,
        role: "orbit-label",
      });
      if (it.detail) {
        st.drawText(it.detail, safe.left + 24, y + 56, {
          size: 21,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          baseline: "top",
          alpha: alpha * p,
          maxWidth: safe.w - 48,
          role: "orbit-detail",
        });
      }
    });
  }
}

function renderTimelineChronicle(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 26;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(240, contentBot - contentTop);

  const items = (beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "STEP 1", detail: "초기 단계" },
        { label: "STEP 2", detail: "전환점 도래", highlight: true },
        { label: "STEP 3", detail: "현재와 미래" },
      ]
  ).slice(0, 4);

  const railP = Easing.easeOutCubic(clamp((localT - 0.15) / 1.1, 0, 1));

  if (!isPortrait) {
    const railY = contentTop + areaH * 0.48;
    const startX = safe.left + 60;
    const endX = safe.right - 60;
    const spanX = endX - startX;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = withAlpha(TH.ink, 0.16);
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(startX, railY);
    ctx.lineTo(endX, railY);
    ctx.stroke();

    ctx.strokeStyle = TH.accent;
    ctx.beginPath();
    ctx.moveTo(startX, railY);
    ctx.lineTo(startX + spanX * railP, railY);
    ctx.stroke();
    ctx.restore();

    const colW = spanX / Math.max(1, items.length - 1);
    items.forEach((it, idx) => {
      const x = items.length === 1 ? (startX + endX) / 2 : startX + idx * colW;
      const p = Easing.easeOutBack(clamp((localT - 0.25 - idx * 0.28) / 0.55, 0, 1));
      const isTop = idx % 2 === 0;

      ctx.save();
      ctx.globalAlpha = alpha * clamp(p, 0, 1);
      ctx.fillStyle = it.highlight ? TH.highlight : TH.accent;
      ctx.beginPath();
      ctx.arc(x, railY, 13 * clamp(p, 0, 1), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = TH.bg;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      const labelY = isTop ? railY - 122 : railY + 34;
      const maxW = Math.min(340, safe.w / items.length + 24);
      st.drawText(it.label, x, labelY, {
        size: 29,
        weight: 800,
        family: MONO,
        color: it.highlight ? TH.accent : TH.ink,
        align: "center",
        baseline: "top",
        alpha: alpha * clamp(p, 0, 1),
        maxWidth: maxW,
        role: "tl-label",
      });
      if (it.detail) {
        st.drawText(it.detail, x, labelY + 42, {
          size: 23,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          align: "center",
          baseline: "top",
          alpha: alpha * clamp(p, 0, 1),
          maxWidth: maxW,
          role: "tl-detail",
        });
      }
    });
  } else {
    const railX = safe.left + 38;
    const startY = contentTop + 26;
    const endY = contentBot - 32;
    const spanY = Math.max(120, endY - startY);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = withAlpha(TH.ink, 0.16);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(railX, startY);
    ctx.lineTo(railX, endY);
    ctx.stroke();
    ctx.strokeStyle = TH.accent;
    ctx.beginPath();
    ctx.moveTo(railX, startY);
    ctx.lineTo(railX, startY + spanY * railP);
    ctx.stroke();
    ctx.restore();

    const stepY = spanY / Math.max(1, items.length);
    items.forEach((it, idx) => {
      const y = startY + idx * stepY + 12;
      const p = Easing.easeOutCubic(clamp((localT - 0.22 - idx * 0.25) / 0.55, 0, 1));
      ctx.save();
      ctx.globalAlpha = alpha * p;
      ctx.fillStyle = it.highlight ? TH.highlight : TH.accent;
      ctx.beginPath();
      ctx.arc(railX, y + 18, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      st.drawText(it.label, railX + 38, y, {
        size: 30,
        weight: 800,
        family: MONO,
        color: it.highlight ? TH.accent : TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: safe.w - 86,
        role: "tl-label",
      });
      if (it.detail) {
        st.drawText(it.detail, railX + 38, y + 42, {
          size: 24,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          baseline: "top",
          alpha: alpha * p,
          maxWidth: safe.w - 86,
          role: "tl-detail",
        });
      }
    });
  }
}

function renderStepCards(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 22;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(240, contentBot - contentTop);

  const items = (beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "핵심 원리 1", detail: "첫 번째 작동 요소" },
        { label: "핵심 원리 2", detail: "두 번째 상호작용", highlight: true },
        { label: "핵심 원리 3", detail: "최종 결과" },
      ]
  ).slice(0, 4);

  const activeFocus = Math.min(items.length - 1, Math.floor((localT / Math.max(1, dur)) * items.length));

  if (!isPortrait) {
    const gap = 28;
    const cardW = (safe.w - gap * (items.length - 1)) / items.length;
    const cardH = Math.min(310, areaH * 0.85);
    const y0 = contentTop + (areaH - cardH) / 2;

    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.14 - idx * 0.18) / 0.55, 0, 1));
      const focused = idx === activeFocus || Boolean(it.highlight);
      const x = safe.left + idx * (cardW + gap);
      const lift = focused ? -10 : 0;

      drawSkinCard(ctx, x, y0 + lift, cardW, cardH, {
        highlighted: focused,
        alpha: alpha * p,
        radius: 22,
        seed: 121 + idx * 11,
        sheenTime: focused ? localT : null,
      });

      ctx.save();
      ctx.globalAlpha = alpha * p;
      ctx.fillStyle = focused ? TH.accent : withAlpha(TH.ink, 0.18);
      roundRectPath(ctx, x + 24, y0 + lift + 22, 54, 6, 3);
      ctx.fill();
      ctx.restore();

      st.drawText(\`0\${idx + 1}\`, x + 26, y0 + lift + 44, {
        size: 46,
        weight: 900,
        family: MONO,
        color: focused ? TH.accent : withAlpha(TH.inkMuted, 0.65),
        baseline: "top",
        alpha: alpha * p,
        maxWidth: 100,
        role: "card-num",
      });

      st.drawText(it.label, x + 26, y0 + lift + 114, {
        size: 29,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: cardW - 52,
        role: "card-title",
      });

      if (it.detail) {
        st.drawParagraph(it.detail, x + 26, y0 + lift + 162, cardW - 52, 34, {
          size: 22,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          baseline: "top",
          alpha: alpha * p,
          role: "card-detail",
        });
      }
    });
  } else {
    const gap = 22;
    const cardH = Math.min(180, (areaH - gap * (items.length - 1)) / items.length);
    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.14 - idx * 0.18) / 0.55, 0, 1));
      const focused = idx === activeFocus || Boolean(it.highlight);
      const y = contentTop + idx * (cardH + gap);

      drawSkinCard(ctx, safe.left, y, safe.w, cardH, {
        highlighted: focused,
        alpha: alpha * p,
        radius: 20,
        seed: 141 + idx * 11,
      });

      st.drawText(\`0\${idx + 1}\`, safe.left + 28, y + cardH / 2, {
        size: 44,
        weight: 900,
        family: MONO,
        color: focused ? TH.accent : TH.inkMuted,
        baseline: "middle",
        alpha: alpha * p,
        maxWidth: 80,
        role: "card-num",
      });

      st.drawText(it.label, safe.left + 118, y + 26, {
        size: 30,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: safe.w - 146,
        role: "card-title",
      });

      if (it.detail) {
        st.drawText(it.detail, safe.left + 118, y + 74, {
          size: 23,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          baseline: "top",
          alpha: alpha * p,
          maxWidth: safe.w - 146,
          role: "card-detail",
        });
      }
    });
  }
}

function renderQuoteVerdict(st, beat, localT, dur, alpha) {
  const { ctx, W, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const zoneTop = safe.top + 84;
  const zoneBot = safe.bottom - captionGuard;
  const cx = W / 2;
  const cy = lerp(zoneTop, zoneBot, 0.45);

  drawRadialGlow(ctx, cx, cy, Math.max(safe.w, 600) * 0.55, TH.accent, 0.2 * alpha);

  const hiP = Easing.easeOutQuart(clamp((localT - 0.35) / 0.65, 0, 1));
  const hiW = Math.min(safe.w * 0.84, 980);
  const hiH = isPortrait ? 76 : 86;
  ctx.save();
  ctx.globalAlpha = alpha;
  drawHighlighter(ctx, cx - hiW / 2, cy - hiH / 2 - 22, hiW, hiH, hiP, TH.highlight, TH.isLight ? 0.52 : 0.24);
  ctx.restore();

  if (beat.data?.badgeText) {
    st.drawChip(beat.data.badgeText, cx, cy - (isPortrait ? 136 : 140), {
      align: "center",
      size: 20,
      weight: 700,
      bg: withAlpha(TH.accent, 0.16),
      border: withAlpha(TH.accent, 0.5),
      color: TH.accent,
      alpha: alpha * Easing.easeOutCubic(clamp(localT / 0.4, 0, 1)),
      family: MONO,
    });
  }

  const hAlpha = alpha * Easing.easeOutCubic(clamp((localT - 0.1) / 0.5, 0, 1));
  st.drawText(beat.headline, cx, cy - 22, {
    size: isPortrait ? 58 : 68,
    weight: 900,
    family: FONT,
    color: TH.ink,
    align: "center",
    baseline: "middle",
    alpha: hAlpha,
    maxWidth: safe.w * 0.92,
    role: "verdict-headline",
  });

  const subText = beat.subline || SB.brandKit?.outroCta || "";
  if (subText) {
    const sAlpha = alpha * Easing.easeOutCubic(clamp((localT - 0.45) / 0.55, 0, 1));
    st.drawText(subText, cx, cy + (isPortrait ? 64 : 70), {
      size: 27,
      weight: 500,
      family: FONT,
      color: TH.inkMuted,
      align: "center",
      baseline: "top",
      alpha: sAlpha,
      maxWidth: safe.w * 0.86,
      role: "verdict-subline",
    });
  }

  const stampLabel = beat.data?.metricPrimary || "핵심 정리 완료";
  const stampP = clamp((localT - Math.min(1.6, dur * 0.38)) / 0.45, 0, 1);
  if (stampP > 0.01) {
    drawStamp(ctx, st, cx, cy + (isPortrait ? 190 : 172), stampLabel, stampP, {
      color: TH.accent,
      size: 30,
      angle: -0.06,
    });
  }
}

/* ==================== NEW EDUCATION & PHASE 2 ARCHETYPES ==================== */

function renderQuizCheck(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 16;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const options = (beat.data?.quizOptions?.length
    ? beat.data.quizOptions
    : ["보기 A", "보기 B", "보기 C"]
  ).slice(0, 4);
  const answerIdx = clamp(beat.data?.quizAnswerIndex ?? 0, 0, options.length - 1);
  const revealAt = dur * 0.58;
  const revealed = localT >= revealAt;
  const countProgress = clamp(localT / Math.max(0.5, revealAt), 0, 1);

  // Countdown / Reveal status bar
  const barH = 38;
  ctx.save();
  ctx.globalAlpha = alpha;
  roundRectPath(ctx, safe.left, contentTop, safe.w, barH, 12);
  ctx.fillStyle = withAlpha(TH.ink, 0.08);
  ctx.fill();
  roundRectPath(ctx, safe.left, contentTop, safe.w * (revealed ? 1 : countProgress), barH, 12);
  ctx.fillStyle = revealed ? "#10B981" : TH.accent;
  ctx.fill();
  ctx.restore();

  const statusText = revealed
    ? "✓ 정답 공개!"
    : \`생각해 보세요 · \${Math.max(1, Math.ceil(revealAt - localT))}초 후 정답 공개\`;
  st.drawText(statusText, safe.left + 20, contentTop + barH / 2, {
    size: 20,
    weight: 800,
    family: FONT,
    color: "#FFFFFF",
    baseline: "middle",
    alpha,
    maxWidth: safe.w - 40,
    role: "quiz-timer",
  });

  const explainReserve = beat.data?.quizExplanation ? 84 : 12;
  const optTop = contentTop + barH + 22;
  const optAreaH = Math.max(180, contentBot - optTop - explainReserve);
  const labels = ["A", "B", "C", "D"];

  if (!isPortrait && options.length === 4) {
    const gap = 22;
    const cardW = (safe.w - gap) / 2;
    const cardH = Math.min(130, (optAreaH - gap) / 2);
    options.forEach((opt, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = safe.left + col * (cardW + gap);
      const y = optTop + row * (cardH + gap);
      const p = Easing.easeOutCubic(clamp((localT - 0.1 - idx * 0.12) / 0.45, 0, 1));
      const isCorrect = revealed && idx === answerIdx;
      const isDimmed = revealed && idx !== answerIdx;

      drawSkinCard(ctx, x, y, cardW, cardH, {
        highlighted: isCorrect,
        alpha: alpha * p * (isDimmed ? 0.45 : 1),
        radius: 18,
        seed: 201 + idx * 7,
      });

      st.drawText(isCorrect ? "✓" : labels[idx], x + 28, y + cardH / 2, {
        size: 32,
        weight: 900,
        family: MONO,
        color: isCorrect ? "#10B981" : TH.accent,
        baseline: "middle",
        alpha: alpha * p * (isDimmed ? 0.5 : 1),
        maxWidth: 46,
        role: "quiz-opt-key",
      });

      st.drawText(opt, x + 78, y + cardH / 2, {
        size: 27,
        weight: isCorrect ? 800 : 600,
        family: FONT,
        color: TH.ink,
        baseline: "middle",
        alpha: alpha * p * (isDimmed ? 0.5 : 1),
        maxWidth: cardW - 102,
        role: "quiz-opt-text",
      });
    });
  } else {
    const gap = 16;
    const cardH = Math.min(116, (optAreaH - gap * (options.length - 1)) / options.length);
    options.forEach((opt, idx) => {
      const y = optTop + idx * (cardH + gap);
      const p = Easing.easeOutCubic(clamp((localT - 0.1 - idx * 0.12) / 0.45, 0, 1));
      const isCorrect = revealed && idx === answerIdx;
      const isDimmed = revealed && idx !== answerIdx;

      drawSkinCard(ctx, safe.left, y, safe.w, cardH, {
        highlighted: isCorrect,
        alpha: alpha * p * (isDimmed ? 0.45 : 1),
        radius: 16,
        seed: 211 + idx * 7,
      });

      st.drawText(isCorrect ? "✓" : labels[idx], safe.left + 26, y + cardH / 2, {
        size: 30,
        weight: 900,
        family: MONO,
        color: isCorrect ? "#10B981" : TH.accent,
        baseline: "middle",
        alpha: alpha * p * (isDimmed ? 0.5 : 1),
        maxWidth: 44,
        role: "quiz-opt-key",
      });

      st.drawText(opt, safe.left + 76, y + cardH / 2, {
        size: 26,
        weight: isCorrect ? 800 : 600,
        family: FONT,
        color: TH.ink,
        baseline: "middle",
        alpha: alpha * p * (isDimmed ? 0.5 : 1),
        maxWidth: safe.w - 100,
        role: "quiz-opt-text",
      });
    });
  }

  if (revealed && beat.data?.quizExplanation) {
    const exAlpha = alpha * Easing.easeOutCubic(clamp((localT - revealAt) / 0.35, 0, 1));
    const exY = contentBot - 68;
    ctx.save();
    ctx.globalAlpha = exAlpha;
    roundRectPath(ctx, safe.left, exY, safe.w, 60, 14);
    ctx.fillStyle = withAlpha("#10B981", TH.isLight ? 0.16 : 0.22);
    ctx.fill();
    ctx.strokeStyle = "#10B981";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    st.drawText(\`해설 · \${beat.data.quizExplanation}\`, safe.left + 22, exY + 30, {
      size: 23,
      weight: 700,
      family: FONT,
      color: TH.ink,
      baseline: "middle",
      alpha: exAlpha,
      maxWidth: safe.w - 44,
      role: "quiz-explain",
    });
  }
}

function renderFormulaBreakdown(st, beat, localT, dur, alpha) {
  const { ctx, W, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 18;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const expr = beat.data?.formulaExpression || beat.data?.metricPrimary || "E = m · c²";
  const items = (beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "E", detail: "에너지 (Energy)", highlight: true },
        { label: "m", detail: "질량 (Mass)" },
        { label: "c²", detail: "빛의 속도의 제곱" },
      ]
  ).slice(0, 4);

  const formulaH = isPortrait ? 148 : 156;
  const fP = Easing.easeOutBack(clamp((localT - 0.1) / 0.55, 0, 1));
  drawSkinCard(ctx, safe.left, contentTop, safe.w, formulaH, {
    highlighted: true,
    alpha: alpha * clamp(fP, 0, 1),
    radius: 24,
    seed: 251,
    sheenTime: localT,
  });

  st.drawText(expr, W / 2, contentTop + formulaH / 2, {
    size: isPortrait ? 52 : 64,
    weight: 900,
    family: MONO,
    color: TH.accent,
    align: "center",
    baseline: "middle",
    alpha: alpha * clamp(fP, 0, 1),
    maxWidth: safe.w - 64,
    role: "formula-main",
  });

  const listTop = contentTop + formulaH + 28;
  const availH = Math.max(160, contentBot - listTop);
  const partColors = [TH.accent, TH.accentSecondary, TH.isLight ? "#D97706" : TH.highlight, "#059669"];

  if (!isPortrait) {
    const gap = 22;
    const cardW = (safe.w - gap * (items.length - 1)) / items.length;
    const cardH = Math.min(220, availH);
    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.35 - idx * 0.2) / 0.5, 0, 1));
      const x = safe.left + idx * (cardW + gap);
      const col = partColors[idx % partColors.length];
      drawSkinCard(ctx, x, listTop, cardW, cardH, {
        highlighted: Boolean(it.highlight),
        alpha: alpha * p,
        radius: 18,
        seed: 261 + idx * 7,
      });

      ctx.save();
      ctx.globalAlpha = alpha * p;
      ctx.fillStyle = col;
      roundRectPath(ctx, x + 22, listTop + 20, 48, 6, 3);
      ctx.fill();
      ctx.restore();

      st.drawText(it.label, x + 22, listTop + 42, {
        size: 36,
        weight: 900,
        family: MONO,
        color: col,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: cardW - 44,
        role: "formula-symbol",
      });

      if (it.detail) {
        st.drawParagraph(it.detail, x + 22, listTop + 98, cardW - 44, 32, {
          size: 22,
          weight: 600,
          family: FONT,
          color: TH.ink,
          baseline: "top",
          alpha: alpha * p,
          role: "formula-meaning",
        });
      }
    });
  } else {
    const gap = 16;
    const cardH = Math.min(130, (availH - gap * (items.length - 1)) / items.length);
    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.35 - idx * 0.2) / 0.5, 0, 1));
      const y = listTop + idx * (cardH + gap);
      const col = partColors[idx % partColors.length];
      drawSkinCard(ctx, safe.left, y, safe.w, cardH, {
        highlighted: Boolean(it.highlight),
        alpha: alpha * p,
        radius: 16,
        seed: 271 + idx * 7,
      });

      st.drawText(it.label, safe.left + 26, y + cardH / 2, {
        size: 34,
        weight: 900,
        family: MONO,
        color: col,
        baseline: "middle",
        alpha: alpha * p,
        maxWidth: 160,
        role: "formula-symbol",
      });

      if (it.detail) {
        st.drawText(it.detail, safe.left + 196, y + cardH / 2, {
          size: 25,
          weight: 600,
          family: FONT,
          color: TH.ink,
          baseline: "middle",
          alpha: alpha * p,
          maxWidth: safe.w - 220,
          role: "formula-meaning",
        });
      }
    });
  }
}

function renderWorldMapRoute(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 18;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const mapBox = {
    x: safe.left + 8,
    y: contentTop + 8,
    w: safe.w - 16,
    h: Math.max(220, areaH - 16),
  };

  drawSkinCard(ctx, mapBox.x, mapBox.y, mapBox.w, mapBox.h, {
    highlighted: false,
    alpha,
    radius: 22,
    seed: 311,
  });

  const innerBox = {
    x: mapBox.x + 24,
    y: mapBox.y + 24,
    w: mapBox.w - 48,
    h: mapBox.h - 48,
  };

  ctx.save();
  ctx.globalAlpha = alpha;
  drawWorldMap(ctx, innerBox, {
    fill: withAlpha(TH.accent, TH.isLight ? 0.18 : 0.16),
    stroke: withAlpha(TH.accent, 0.55),
    graticule: withAlpha(TH.ink, 0.08),
    lineWidth: 1.8,
  });

  const points = (beat.data?.mapPoints?.length >= 2
    ? beat.data.mapPoints
    : [
        { label: "서울", lon: 127.0, lat: 37.5, highlight: true },
        { label: "도쿄", lon: 139.7, lat: 35.7 },
        { label: "샌프란시스코", lon: -122.4, lat: 37.8, highlight: true },
      ]
  ).slice(0, 5);

  const xy = points.map((pt) => ({ ...pt, ...lonLatToXY(pt.lon, pt.lat, innerBox) }));

  for (let i = 0; i < xy.length - 1; i++) {
    const arcP = Easing.easeOutCubic(clamp((localT - 0.35 - i * 0.55) / 0.85, 0, 1));
    drawRouteArc(ctx, xy[i], xy[i + 1], arcP, {
      color: i % 2 === 0 ? TH.highlight : TH.accent,
      lift: 0.22,
      lineWidth: 4,
    });
  }
  ctx.restore();

  xy.forEach((pt, idx) => {
    const pinP = clamp((localT - 0.18 - idx * 0.38) / 0.45, 0, 1);
    drawMapPin(ctx, st, pt.x, pt.y, pt.label, pinP, {
      color: pt.highlight ? TH.highlight : TH.accent,
      pulsePhase: localT * 0.7 + idx * 0.25,
      labelOffsetY: idx % 2 === 0 ? -28 : 34,
    });
  });
}

function renderDonutBreakdown(st, beat, localT, dur, alpha) {
  const { ctx, W, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 20;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const items = (beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "핵심 비중 A", value: 65, detail: "65%", highlight: true },
        { label: "보조 비중 B", value: 25, detail: "25%" },
        { label: "기타 C", value: 10, detail: "10%" },
      ]
  ).slice(0, 5);

  const segColors = [TH.accent, TH.accentSecondary, TH.isLight ? "#D97706" : TH.highlight, "#059669", "#E11D48"];
  const segments = items.map((it, idx) => ({
    value: Math.max(1, Number(it.value) || 20),
    color: segColors[idx % segColors.length],
  }));
  const prog = Easing.easeOutQuart(clamp((localT - 0.15) / 1.2, 0, 1));
  const centerMetric = beat.data?.metricPrimary || "100%";

  if (!isPortrait) {
    const cx = safe.left + safe.w * 0.28;
    const cy = contentTop + areaH * 0.5;
    const radius = Math.min(safe.w * 0.17, areaH * 0.37);

    ctx.save();
    ctx.globalAlpha = alpha;
    drawDonutChart(ctx, cx, cy, radius, Math.max(30, radius * 0.3), segments, prog);
    ctx.restore();

    st.drawText(centerMetric, cx, cy, {
      size: 46,
      weight: 900,
      family: MONO,
      color: TH.ink,
      align: "center",
      baseline: "middle",
      alpha,
      maxWidth: radius * 1.4,
      role: "donut-center",
    });

    const listX = safe.left + safe.w * 0.54;
    const listW = safe.w * 0.46;
    const gap = 16;
    const cardH = Math.min(102, (areaH - gap * (items.length - 1)) / items.length);
    const totalH = cardH * items.length + gap * (items.length - 1);
    const startY = contentTop + (areaH - totalH) / 2;

    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.22 - idx * 0.18) / 0.5, 0, 1));
      const y = startY + idx * (cardH + gap);
      drawSkinCard(ctx, listX, y, listW, cardH, {
        highlighted: Boolean(it.highlight),
        alpha: alpha * p,
        radius: 16,
        seed: 351 + idx * 5,
      });

      ctx.save();
      ctx.globalAlpha = alpha * p;
      ctx.fillStyle = segColors[idx % segColors.length];
      roundRectPath(ctx, listX + 20, y + cardH / 2 - 14, 14, 28, 7);
      ctx.fill();
      ctx.restore();

      st.drawText(it.label, listX + 50, y + 18, {
        size: 26,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: listW - 150,
        role: "donut-label",
      });

      if (it.detail) {
        st.drawText(it.detail, listX + 50, y + 54, {
          size: 20,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          baseline: "top",
          alpha: alpha * p,
          maxWidth: listW - 150,
          role: "donut-detail",
        });
      }

      st.drawText(\`\${it.value ?? ""}%\`, listX + listW - 22, y + cardH / 2, {
        size: 28,
        weight: 900,
        family: MONO,
        color: segColors[idx % segColors.length],
        align: "right",
        baseline: "middle",
        alpha: alpha * p,
        maxWidth: 100,
        role: "donut-pct",
      });
    });
  } else {
    const cy = contentTop + areaH * 0.26;
    const radius = Math.min(safe.w * 0.25, areaH * 0.2);
    ctx.save();
    ctx.globalAlpha = alpha;
    drawDonutChart(ctx, W / 2, cy, radius, Math.max(26, radius * 0.3), segments, prog);
    ctx.restore();

    st.drawText(centerMetric, W / 2, cy, {
      size: 40,
      weight: 900,
      family: MONO,
      color: TH.ink,
      align: "center",
      baseline: "middle",
      alpha,
      maxWidth: radius * 1.4,
      role: "donut-center",
    });

    const listTop = cy + radius + 42;
    const availH = Math.max(160, contentBot - listTop);
    const gap = 14;
    const cardH = Math.min(92, (availH - gap * (items.length - 1)) / items.length);
    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.22 - idx * 0.16) / 0.5, 0, 1));
      const y = listTop + idx * (cardH + gap);
      drawSkinCard(ctx, safe.left, y, safe.w, cardH, {
        highlighted: Boolean(it.highlight),
        alpha: alpha * p,
        radius: 14,
        seed: 361 + idx * 5,
      });

      ctx.save();
      ctx.globalAlpha = alpha * p;
      ctx.fillStyle = segColors[idx % segColors.length];
      roundRectPath(ctx, safe.left + 18, y + cardH / 2 - 12, 12, 24, 6);
      ctx.fill();
      ctx.restore();

      st.drawText(it.label, safe.left + 44, y + cardH / 2, {
        size: 25,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "middle",
        alpha: alpha * p,
        maxWidth: safe.w - 160,
        role: "donut-label",
      });

      st.drawText(it.detail || \`\${it.value ?? ""}%\`, safe.right - 20, y + cardH / 2, {
        size: 25,
        weight: 900,
        family: MONO,
        color: segColors[idx % segColors.length],
        align: "right",
        baseline: "middle",
        alpha: alpha * p,
        maxWidth: 110,
        role: "donut-pct",
      });
    });
  }
}

function renderCodeTerminalDiff(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 20;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(240, contentBot - contentTop);

  const lines = (beat.data?.codeLines?.length
    ? beat.data.codeLines
    : [
        "function explain(concept) {",
        "  const model = simplify(concept);",
        "  return visualize(model);",
        "}",
      ]
  ).slice(0, 8);
  const hlSet = new Set(beat.data?.highlightLines || [2]);
  const title = beat.data?.codeTitle || "algorithm.ts";

  const winBox = drawWindowChrome(ctx, st, safe.left, contentTop, safe.w, areaH - 8, {
    title,
    dark: true,
    radius: 20,
    alpha,
    accent: TH.accent,
  });

  const lineStep = Math.min(54, (winBox.contentH - 16) / Math.max(1, lines.length));
  const fontSize = isPortrait ? 22 : 25;

  lines.forEach((lineText, idx) => {
    const lineNum = idx + 1;
    const lp = Easing.easeOutCubic(clamp((localT - 0.14 - idx * 0.14) / 0.35, 0, 1));
    if (lp <= 0.01) return;
    const ly = winBox.contentY + 6 + idx * lineStep;
    const isHl = hlSet.has(lineNum);

    if (isHl) {
      ctx.save();
      ctx.globalAlpha = alpha * lp;
      ctx.fillStyle = withAlpha(TH.accent, 0.2);
      roundRectPath(ctx, winBox.contentX - 8, ly - 4, winBox.contentW + 16, lineStep - 6, 8);
      ctx.fill();
      ctx.fillStyle = TH.accent;
      ctx.fillRect(winBox.contentX - 8, ly - 4, 4, lineStep - 6);
      ctx.restore();
    }

    st.drawText(String(lineNum).padStart(2, "0"), winBox.contentX + 4, ly + (lineStep - 12) / 2, {
      size: fontSize - 4,
      weight: 600,
      family: MONO,
      color: isHl ? TH.accent : "rgba(148,163,184,0.5)",
      baseline: "middle",
      alpha: alpha * lp,
      maxWidth: 42,
      role: "code-ln",
    });

    const color = lineText.trim().startsWith("+")
      ? "#34D399"
      : lineText.trim().startsWith("-")
        ? "#FB7185"
        : isHl
          ? "#F8FAFC"
          : "#CBD5E1";

    st.drawText(lineText, winBox.contentX + 56, ly + (lineStep - 12) / 2, {
      size: fontSize,
      weight: isHl ? 700 : 500,
      family: MONO,
      color,
      baseline: "middle",
      alpha: alpha * lp,
      maxWidth: winBox.contentW - 64,
      role: "code-line",
    });
  });
}

/* ==================== v2 CLASSROOM INTERACTIVE ARCHETYPES (15-18) ==================== */

function renderCharacterDialogue(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 20;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const speakerA = beat.data?.speakerA || "호기심 학생";
  const speakerB = beat.data?.speakerB || "선생님";
  const qText = beat.data?.questionText || "선생님, 왜 이런 현상이 일어나는 건가요?";
  const aText = beat.data?.answerText || "핵심 원리를 단계별로 나누어 보면 아주 쉽게 이해할 수 있어요!";

  const pA = Easing.easeOutCubic(clamp((localT - 0.1) / 0.5, 0, 1));
  const pB = Easing.easeOutCubic(clamp((localT - Math.min(1.4, dur * 0.34)) / 0.55, 0, 1));

  if (!isPortrait) {
    const gap = 36;
    const colW = (safe.w - gap) / 2;
    const leftX = safe.left;
    const rightX = safe.left + colW + gap;
    const charY = contentBot - 110;

    // Student speech bubble (left)
    const bubbleH = Math.min(220, areaH * 0.52);
    drawSkinCard(ctx, leftX, contentTop + 8, colW, bubbleH, {
      highlighted: false,
      alpha: alpha * pA,
      radius: 24,
      seed: 401,
    });
    st.drawChip(speakerA, leftX + 26, contentTop + 34, {
      size: 18,
      weight: 800,
      bg: withAlpha(TH.accentSecondary, 0.18),
      border: withAlpha(TH.accentSecondary, 0.5),
      color: TH.accentSecondary,
      alpha: alpha * pA,
      family: FONT,
    });
    st.drawParagraph(qText, leftX + 26, contentTop + 78, colW - 52, 36, {
      size: 26,
      weight: 700,
      family: FONT,
      color: TH.ink,
      baseline: "top",
      alpha: alpha * pA,
      role: "dialogue-q",
    });

    // Draw student character
    ctx.save();
    ctx.globalAlpha = alpha * pA;
    drawSketchCharacter(ctx, leftX + colW * 0.25, charY, 1.05, "confused", localT, {
      color: TH.ink,
      accent: TH.accentSecondary,
      chalk: !TH.isLight,
      progress: clamp(localT / 0.7, 0, 1),
    });
    ctx.restore();

    // Teacher speech bubble (right)
    drawSkinCard(ctx, rightX, contentTop + 8, colW, bubbleH, {
      highlighted: true,
      alpha: alpha * pB,
      radius: 24,
      seed: 409,
      sheenTime: localT,
    });
    st.drawChip(speakerB, rightX + 26, contentTop + 34, {
      size: 18,
      weight: 800,
      bg: withAlpha(TH.accent, 0.18),
      border: withAlpha(TH.accent, 0.55),
      color: TH.accent,
      alpha: alpha * pB,
      family: FONT,
    });
    st.drawParagraph(aText, rightX + 26, contentTop + 78, colW - 52, 36, {
      size: 26,
      weight: 700,
      family: FONT,
      color: TH.ink,
      baseline: "top",
      alpha: alpha * pB,
      role: "dialogue-a",
    });

    // Draw teacher character
    ctx.save();
    ctx.globalAlpha = alpha * pB;
    drawSketchCharacter(ctx, rightX + colW * 0.75, charY, 1.05, "idea", localT, {
      color: TH.ink,
      accent: TH.accent,
      chalk: !TH.isLight,
      progress: clamp((localT - 1.1) / 0.7, 0, 1),
    });
    ctx.restore();
  } else {
    const gap = 28;
    const cardH = Math.min(260, (areaH - gap) / 2);
    const blocks = [
      { speaker: speakerA, text: qText, y: contentTop, p: pA, hl: false, pose: "confused", col: TH.accentSecondary },
      { speaker: speakerB, text: aText, y: contentTop + cardH + gap, p: pB, hl: true, pose: "idea", col: TH.accent },
    ];
    blocks.forEach((blk, idx) => {
      drawSkinCard(ctx, safe.left, blk.y, safe.w, cardH, {
        highlighted: blk.hl,
        alpha: alpha * blk.p,
        radius: 22,
        seed: 421 + idx * 7,
      });
      ctx.save();
      ctx.globalAlpha = alpha * blk.p;
      drawSketchCharacter(ctx, safe.left + 84, blk.y + cardH * 0.62, 0.78, blk.pose, localT, {
        color: TH.ink,
        accent: blk.col,
        chalk: !TH.isLight,
        progress: blk.p,
      });
      ctx.restore();

      st.drawText(blk.speaker, safe.left + 166, blk.y + 26, {
        size: 24,
        weight: 800,
        family: FONT,
        color: blk.col,
        baseline: "top",
        alpha: alpha * blk.p,
        maxWidth: safe.w - 196,
        role: "dialogue-speaker",
      });
      st.drawParagraph(blk.text, safe.left + 166, blk.y + 68, safe.w - 196, 36, {
        size: 25,
        weight: 600,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * blk.p,
        role: "dialogue-body",
      });
    });
  }
}

function evalMathFn(fn, x) {
  const a = Number(fn.a ?? 1);
  const b = Number(fn.b ?? 0);
  const c = Number(fn.c ?? 0);
  switch (fn.kind) {
    case "linear":
      return a * x + b;
    case "cubic":
      return a * x * x * x + b * x + c;
    case "sine":
      return a * Math.sin(Math.max(0.1, b || 1) * x) + c;
    case "exponential":
      return a * Math.pow(Math.max(1.05, Math.abs(b) || 1.6), x) + c;
    case "inverse":
      return Math.abs(x) < 0.28 ? NaN : a / x + c;
    case "quadratic":
    default:
      return a * x * x + b * x + c;
  }
}

function renderMathFunctionGraph(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 20;
  const contentBot = safe.bottom - captionGuard;
  const boxX = safe.left + 8;
  const boxY = contentTop + 6;
  const boxW = safe.w - 16;
  const boxH = Math.max(240, contentBot - boxY - 14);

  drawSkinCard(ctx, boxX, boxY, boxW, boxH, { highlighted: false, alpha, radius: 22, seed: 461 });

  const padX = 56;
  const padY = 48;
  const plotX = boxX + padX;
  const plotY = boxY + padY;
  const plotW = boxW - padX * 2;
  const plotH = boxH - padY * 2;
  const xMin = -5, xMax = 5, yMin = -5, yMax = 5;
  const toSX = (x) => plotX + ((x - xMin) / (xMax - xMin)) * plotW;
  const toSY = (y) => plotY + plotH - ((y - yMin) / (yMax - yMin)) * plotH;

  ctx.save();
  ctx.globalAlpha = alpha;
  // Coordinate grid
  ctx.strokeStyle = withAlpha(TH.ink, 0.08);
  ctx.lineWidth = 1;
  for (let gx = -4; gx <= 4; gx++) {
    const sx = toSX(gx);
    ctx.beginPath(); ctx.moveTo(sx, plotY); ctx.lineTo(sx, plotY + plotH); ctx.stroke();
  }
  for (let gy = -4; gy <= 4; gy++) {
    const sy = toSY(gy);
    ctx.beginPath(); ctx.moveTo(plotX, sy); ctx.lineTo(plotX + plotW, sy); ctx.stroke();
  }

  // Primary X / Y Axes
  ctx.strokeStyle = withAlpha(TH.ink, 0.42);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(plotX, toSY(0)); ctx.lineTo(plotX + plotW, toSY(0));
  ctx.moveTo(toSX(0), plotY); ctx.lineTo(toSX(0), plotY + plotH);
  ctx.stroke();

  const fns = beat.data?.mathFunctions?.length
    ? beat.data.mathFunctions.slice(0, 2)
    : [
        { label: "y = 0.25x² - 1", kind: "quadratic", a: 0.25, b: 0, c: -1, highlight: true },
        { label: "y = 0.5x + 0.5", kind: "linear", a: 0.5, b: 0.5, c: 0 },
      ];

  const drawProg = Easing.easeOutCubic(clamp((localT - 0.15) / Math.min(2.0, dur * 0.52), 0, 1));
  const fnColors = [TH.accent, TH.accentSecondary];

  ctx.beginPath();
  ctx.rect(plotX, plotY, plotW, plotH);
  ctx.clip();

  fns.forEach((fn, fIdx) => {
    const steps = 120;
    const maxStep = Math.floor(steps * drawProg);
    const col = fn.highlight ? TH.accent : fnColors[fIdx % fnColors.length];
    ctx.strokeStyle = col;
    ctx.lineWidth = fn.highlight ? 5.5 : 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= maxStep; i++) {
      const x = lerp(xMin, xMax, i / steps);
      const y = evalMathFn(fn, x);
      if (!Number.isFinite(y) || y < yMin - 3 || y > yMax + 3) {
        started = false;
        continue;
      }
      const sx = toSX(x), sy = toSY(y);
      if (!started) { ctx.moveTo(sx, sy); started = true; }
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  });

  // Highlight intersection / vertex point
  if (typeof beat.data?.mathHighlightX === "number" && typeof beat.data?.mathHighlightY === "number") {
    const hp = Easing.easeOutBack(clamp((localT - 1.1) / 0.45, 0, 1));
    if (hp > 0.02) {
      const px = toSX(beat.data.mathHighlightX);
      const py = toSY(beat.data.mathHighlightY);
      drawRadialGlow(ctx, px, py, 36, TH.highlight, 0.55 * hp);
      ctx.fillStyle = TH.isLight ? "#D97706" : TH.highlight;
      ctx.beginPath();
      ctx.arc(px, py, 10 * hp, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  ctx.restore();

  // Axis & legend labels through st.drawText
  st.drawText("x", plotX + plotW - 14, toSY(0) - 24, {
    size: 20, weight: 700, family: MONO, color: TH.inkMuted, align: "right", alpha, decorative: true, role: "axis-x",
  });
  st.drawText("y", toSX(0) + 14, plotY + 6, {
    size: 20, weight: 700, family: MONO, color: TH.inkMuted, baseline: "top", alpha, decorative: true, role: "axis-y",
  });

  fns.forEach((fn, fIdx) => {
    const col = fn.highlight ? TH.accent : fnColors[fIdx % fnColors.length];
    st.drawChip(fn.label, plotX + 16, plotY + 14 + fIdx * 48, {
      size: 20,
      weight: 800,
      family: MONO,
      bg: withAlpha(col, 0.16),
      border: withAlpha(col, 0.55),
      color: col,
      alpha,
    });
  });

  if (beat.data?.mathHighlightLabel && typeof beat.data?.mathHighlightX === "number" && typeof beat.data?.mathHighlightY === "number") {
    const hp = clamp((localT - 1.2) / 0.4, 0, 1);
    const px = clamp(toSX(beat.data.mathHighlightX), plotX + 90, plotX + plotW - 90);
    const py = clamp(toSY(beat.data.mathHighlightY) - 42, plotY + 24, plotY + plotH - 40);
    st.drawChip(beat.data.mathHighlightLabel, px, py, {
      align: "center",
      size: 18,
      weight: 800,
      family: FONT,
      bg: TH.isLight ? "rgba(15,23,42,0.88)" : "rgba(9,13,24,0.9)",
      border: TH.isLight ? "#D97706" : TH.highlight,
      color: "#FFFFFF",
      alpha: alpha * hp,
    });
  }
}

function renderProcessCycle(st, beat, localT, dur, alpha) {
  const { ctx, W, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 18;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const items = (beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "1. 증발", detail: "바다·강물이 수증기로 상승", highlight: true },
        { label: "2. 응결", detail: "하늘에서 식어 구름 형성" },
        { label: "3. 강수", detail: "비와 눈으로 지표에 내림" },
        { label: "4. 유출", detail: "강을 따라 다시 바다로 순환" },
      ]
  ).slice(0, 4);

  const cx = W / 2;
  const cy = contentTop + areaH * 0.5;
  const ringR = isPortrait ? Math.min(safe.w * 0.29, areaH * 0.25) : Math.min(safe.w * 0.2, areaH * 0.36);

  // Rotating cycle ring & directional arrowheads
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = withAlpha(TH.accent, 0.35);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.stroke();

  const orbAngle = -Math.PI / 2 + (localT * 0.75) % (Math.PI * 2);
  const ox = cx + Math.cos(orbAngle) * ringR;
  const oy = cy + Math.sin(orbAngle) * ringR;
  drawRadialGlow(ctx, ox, oy, 36, TH.accent, 0.65);
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(ox, oy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const centerText = beat.data?.metricPrimary || "순환 CYCLE";
  st.drawText(centerText, cx, cy, {
    size: isPortrait ? 26 : 30,
    weight: 900,
    family: FONT,
    color: TH.accent,
    align: "center",
    baseline: "middle",
    alpha,
    maxWidth: ringR * 1.5,
    role: "cycle-center",
  });

  // 4 clean non-overlapping corner/quadrant cards around the cycle ring
  const cardW = isPortrait ? safe.w * 0.46 : Math.min(420, safe.w * 0.34);
  const cardH = isPortrait ? 124 : 120;
  const positions = [
    { x: safe.left, y: contentTop + 8 },
    { x: safe.right - cardW, y: contentTop + 8 },
    { x: safe.right - cardW, y: contentBot - cardH - 8 },
    { x: safe.left, y: contentBot - cardH - 8 },
  ];

  const activeIdx = Math.floor((localT / Math.max(1, dur)) * items.length) % items.length;
  items.forEach((it, idx) => {
    const pos = positions[idx % positions.length];
    const p = Easing.easeOutCubic(clamp((localT - 0.12 - idx * 0.2) / 0.5, 0, 1));
    const focused = idx === activeIdx || Boolean(it.highlight);

    drawSkinCard(ctx, pos.x, pos.y, cardW, cardH, {
      highlighted: focused,
      alpha: alpha * p,
      radius: 18,
      seed: 501 + idx * 7,
      sheenTime: focused ? localT : null,
    });

    st.drawText(it.label, pos.x + 22, pos.y + 18, {
      size: isPortrait ? 24 : 26,
      weight: 800,
      family: FONT,
      color: focused ? TH.accent : TH.ink,
      baseline: "top",
      alpha: alpha * p,
      maxWidth: cardW - 44,
      role: "cycle-label",
    });

    if (it.detail) {
      st.drawText(it.detail, pos.x + 22, pos.y + 58, {
        size: isPortrait ? 19 : 21,
        weight: 500,
        family: FONT,
        color: TH.inkMuted,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: cardW - 44,
        role: "cycle-detail",
      });
    }
  });
}

function renderVennCompare(st, beat, localT, dur, alpha) {
  const { ctx, W, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 20;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const leftTitle = beat.data?.leftTitle || "개념 A";
  const rightTitle = beat.data?.rightTitle || "개념 B";
  const overlapTitle = beat.data?.overlapTitle || "공통점";
  const leftPts = (beat.data?.leftPoints || ["A 고유 특징 1", "A 고유 특징 2"]).slice(0, 3);
  const rightPts = (beat.data?.rightPoints || ["B 고유 특징 1", "B 고유 특징 2"]).slice(0, 3);
  const midPts = (beat.data?.overlapPoints || ["핵심 공통 원리"]).slice(0, 2);

  const pL = Easing.easeOutCubic(clamp((localT - 0.12) / 0.55, 0, 1));
  const pR = Easing.easeOutCubic(clamp((localT - 0.35) / 0.55, 0, 1));
  const pM = Easing.easeOutCubic(clamp((localT - 0.72) / 0.5, 0, 1));

  if (!isPortrait) {
    const cy = contentTop + areaH * 0.5;
    const rad = Math.min(safe.w * 0.25, areaH * 0.46);
    const offset = rad * 0.62;
    const lx = W / 2 - offset;
    const rx = W / 2 + offset;

    ctx.save();
    ctx.globalAlpha = alpha * pL;
    ctx.fillStyle = withAlpha(TH.accentSecondary, TH.isLight ? 0.16 : 0.2);
    ctx.strokeStyle = TH.accentSecondary;
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(lx, cy, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.globalAlpha = alpha * pR;
    ctx.fillStyle = withAlpha(TH.accent, TH.isLight ? 0.16 : 0.2);
    ctx.strokeStyle = TH.accent;
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(rx, cy, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();

    const colW = rad * 0.84;
    // Left exclusive text
    st.drawText(leftTitle, lx - rad * 0.34, cy - rad * 0.44, {
      size: 28, weight: 800, family: FONT, color: TH.accentSecondary, align: "center", baseline: "top",
      alpha: alpha * pL, maxWidth: colW, role: "venn-l-title",
    });
    leftPts.forEach((pt, idx) => {
      st.drawText(\`• \${pt}\`, lx - rad * 0.34, cy - rad * 0.12 + idx * 44, {
        size: 21, weight: 600, family: FONT, color: TH.ink, align: "center", baseline: "top",
        alpha: alpha * pL, maxWidth: colW, role: "venn-l-item",
      });
    });

    // Center intersection text
    st.drawText(overlapTitle, W / 2, cy - 64, {
      size: 24, weight: 900, family: FONT, color: TH.isLight ? "#D97706" : TH.highlight, align: "center", baseline: "top",
      alpha: alpha * pM, maxWidth: rad * 0.68, role: "venn-m-title",
    });
    midPts.forEach((pt, idx) => {
      st.drawText(pt, W / 2, cy - 16 + idx * 40, {
        size: 20, weight: 700, family: FONT, color: TH.ink, align: "center", baseline: "top",
        alpha: alpha * pM, maxWidth: rad * 0.68, role: "venn-m-item",
      });
    });

    // Right exclusive text
    st.drawText(rightTitle, rx + rad * 0.34, cy - rad * 0.44, {
      size: 28, weight: 800, family: FONT, color: TH.accent, align: "center", baseline: "top",
      alpha: alpha * pR, maxWidth: colW, role: "venn-r-title",
    });
    rightPts.forEach((pt, idx) => {
      st.drawText(\`• \${pt}\`, rx + rad * 0.34, cy - rad * 0.12 + idx * 44, {
        size: 21, weight: 600, family: FONT, color: TH.ink, align: "center", baseline: "top",
        alpha: alpha * pR, maxWidth: colW, role: "venn-r-item",
      });
    });
  } else {
    // 9:16 crisp 3-band Venn card stack (A / Intersection / B) for guaranteed 0 text overlap
    const gap = 22;
    const cardH = Math.min(200, (areaH - gap * 2) / 3);
    const bands = [
      { title: leftTitle, pts: leftPts, y: contentTop, col: TH.accentSecondary, hl: false, p: pL },
      { title: \`∩ \${overlapTitle}\`, pts: midPts, y: contentTop + cardH + gap, col: TH.isLight ? "#D97706" : TH.highlight, hl: true, p: pM },
      { title: rightTitle, pts: rightPts, y: contentTop + (cardH + gap) * 2, col: TH.accent, hl: false, p: pR },
    ];
    bands.forEach((b, idx) => {
      drawSkinCard(ctx, safe.left, b.y, safe.w, cardH, {
        highlighted: b.hl,
        alpha: alpha * b.p,
        radius: 20,
        seed: 541 + idx * 9,
      });
      st.drawText(b.title, safe.left + 26, b.y + 20, {
        size: 28, weight: 800, family: FONT, color: b.col, baseline: "top", alpha: alpha * b.p, maxWidth: safe.w - 52, role: "venn-title",
      });
      b.pts.forEach((pt, pi) => {
        st.drawText(\`• \${pt}\`, safe.left + 26, b.y + 66 + pi * 38, {
          size: 22, weight: 600, family: FONT, color: TH.ink, baseline: "top", alpha: alpha * b.p, maxWidth: safe.w - 52, role: "venn-item",
        });
      });
    });
  }
}

/* ==================== MAIN DETERMINISTIC RENDER LOOP ==================== */

stage.start((t, st) => {
  const ctx = st.ctx;
  const beatIdx = Math.max(
    0,
    SB.beats.findIndex((b, idx) => t >= b.startSec && (t < b.endSec || idx === SB.beats.length - 1))
  );
  const beat = SB.beats[beatIdx] || SB.beats[0];
  const dur = Math.max(0.5, beat.endSec - beat.startSec);
  const localT = clamp(t - beat.startSec, 0, dur);
  const win = sceneWindow(t, beat.startSec, beat.endSec, 0.25, 0.22);

  drawBackdrop(ctx, st, t, beatIdx);

  // Subtle beat-aware camera motion (calibrated to keep Readcheck bounds safe)
  const segProgress = clamp(localT / Math.max(0.5, dur), 0, 1);
  let cutPunch = 0;
  for (let i = 0; i < CUT_TIMES.length; i++) {
    const dt = t - CUT_TIMES[i];
    if (dt >= -0.02 && dt < 0.24) {
      const k = 1 - clamp(Math.abs(dt) / 0.24, 0, 1);
      cutPunch = Math.max(cutPunch, k * k);
    }
  }
  const camZoom = 1.0 + 0.02 * Easing.easeOutCubic(segProgress) + 0.012 * cutPunch;
  const camX = Math.sin(t * 0.65) * 3.0;
  const camY = Math.cos(t * 0.52) * 2.0;

  st.useCamera({ zoom: camZoom, x: camX, y: camY }, () => {
    switch (beat.archetype) {
      case "paradox-hook":
        renderParadoxHook(st, beat, localT, dur, win.alpha);
        break;
      case "scale-comparison":
        renderScaleComparison(st, beat, localT, dur, win.alpha);
        break;
      case "concept-flow":
        renderConceptFlow(st, beat, localT, dur, win.alpha);
        break;
      case "split-contrast":
        renderSplitContrast(st, beat, localT, dur, win.alpha);
        break;
      case "data-curve":
        renderDataCurve(st, beat, localT, dur, win.alpha);
        break;
      case "orbit-metaphor":
        renderOrbitMetaphor(st, beat, localT, dur, win.alpha);
        break;
      case "timeline-chronicle":
        renderTimelineChronicle(st, beat, localT, dur, win.alpha);
        break;
      case "step-cards":
        renderStepCards(st, beat, localT, dur, win.alpha);
        break;
      case "quiz-check":
        renderQuizCheck(st, beat, localT, dur, win.alpha);
        break;
      case "formula-breakdown":
        renderFormulaBreakdown(st, beat, localT, dur, win.alpha);
        break;
      case "world-map-route":
        renderWorldMapRoute(st, beat, localT, dur, win.alpha);
        break;
      case "donut-breakdown":
        renderDonutBreakdown(st, beat, localT, dur, win.alpha);
        break;
      case "code-terminal-diff":
        renderCodeTerminalDiff(st, beat, localT, dur, win.alpha);
        break;
      case "character-dialogue":
        renderCharacterDialogue(st, beat, localT, dur, win.alpha);
        break;
      case "math-function-graph":
        renderMathFunctionGraph(st, beat, localT, dur, win.alpha);
        break;
      case "process-cycle":
        renderProcessCycle(st, beat, localT, dur, win.alpha);
        break;
      case "venn-compare":
        renderVennCompare(st, beat, localT, dur, win.alpha);
        break;
      case "quote-verdict":
      default:
        renderQuoteVerdict(st, beat, localT, dur, win.alpha);
        break;
    }
  });

  drawChromeHeader(st, t, beat, beatIdx);
  drawBottomCaption(st, t);
  drawWatermark(st);
  drawCutTransition(st, t, CUT_TIMES, TH.transitionMode || "flash", {
    window: 0.18,
    color: TH.isLight ? TH.bg : TH.accent,
  });
});

// Studio postMessage bridge for frame-accurate control & flicker-free hot updates
window.addEventListener("message", (ev) => {
  const msg = ev.data;
  if (!msg || typeof msg !== "object") return;
  if (msg.type === "seek" && typeof msg.time === "number") {
    stage.playing = false;
    stage.seekTo(msg.time);
  } else if (msg.type === "play") {
    stage.playing = true;
  } else if (msg.type === "pause") {
    stage.playing = false;
  } else if (msg.type === "setAspect" && (msg.aspect === "16:9" || msg.aspect === "9:16")) {
    stage.setAspect(msg.aspect);
  } else if (msg.type === "updatePayload" && msg.payload) {
    PAYLOAD = msg.payload;
    SB = PAYLOAD.storyboard;
    TH = PAYLOAD.theme;
    CUT_TIMES = SB.beats.slice(1).map((b) => b.startSec);
    stage.meta.title = SB.title;
    stage.meta.duration = SB.totalDurationSec;
    stage.meta.chapters = PAYLOAD.chapters;
    stage.meta.captions = PAYLOAD.captions;
    stage.meta.events = PAYLOAD.events;
    stage.meta.bgm = SB.bgm;
    window.DUR = SB.totalDurationSec;
    window.EV = PAYLOAD.events;
    if (SB.aspect !== stage.aspect) {
      stage.setAspect(SB.aspect);
    } else {
      stage.seekTo(clamp(stage.currentTime, 0, Math.max(0.01, SB.totalDurationSec - 0.001)));
    }
  }
});

// Runtime error reporter to parent Studio (also helpful for Track B QA)
window.addEventListener("error", (ev) => {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: "stageError", message: ev.message || String(ev.error || "Unknown error") }, "*");
  }
});

if (window.parent && window.parent !== window) {
  window.parent.postMessage({ type: "stageReady", duration: SB.totalDurationSec }, "*");
}

// Standalone Student Self-Study Overlay (only mounted in exported standalone HTML, never in capture/embed mode)
if (!EMBED_MODE && !stage.captureMode) {
  const btn = document.createElement("button");
  btn.textContent = "📚 자습 노트 · 퀴즈";
  Object.assign(btn.style, {
    position: "fixed", top: "14px", right: "14px", zIndex: "9999",
    padding: "8px 14px", borderRadius: "10px", border: "1px solid rgba(56,189,248,0.45)",
    background: "rgba(11,15,24,0.86)", color: "#E0F2FE", fontWeight: "700", fontSize: "12px",
    cursor: "pointer", backdropFilter: "blur(8px)", fontFamily: FONT,
  });
  const drawer = document.createElement("div");
  Object.assign(drawer.style, {
    position: "fixed", top: "56px", right: "14px", bottom: "70px", width: "330px", maxWidth: "88vw",
    zIndex: "9998", display: "none", overflowY: "auto", padding: "16px", borderRadius: "14px",
    border: "1px solid rgba(255,255,255,0.14)", background: "rgba(11,15,24,0.94)", color: "#F1F5F9",
    backdropFilter: "blur(12px)", fontFamily: FONT, fontSize: "12.5px", lineHeight: "1.55",
  });
  const objs = (SB.education?.learningObjectives || []).map((o) => \`<li>\${o}</li>\`).join("");
  const terms = (SB.education?.keyTerms || []).map((k) => \`<div style="margin-bottom:8px;"><strong style="color:#38BDF8;">\${k.term}</strong><div style="color:#CBD5E1;">\${k.definition}</div></div>\`).join("");
  const quizBeat = SB.beats.find((b) => b.archetype === "quiz-check" && b.data?.quizOptions?.length);
  const quizHtml = quizBeat
    ? \`<div style="margin-top:12px;padding:10px;border-radius:10px;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.35);">
        <div style="font-weight:800;color:#6EE7B7;margin-bottom:6px;">📝 자습 확인 퀴즈</div>
        <div style="font-weight:700;margin-bottom:8px;">\${quizBeat.headline}</div>
        \${quizBeat.data.quizOptions.map((opt, oi) => \`<button data-qidx="\${oi}" style="display:block;width:100%;text-align:left;margin:4px 0;padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:#0F172A;color:#F8FAFC;cursor:pointer;">\${["A","B","C","D"][oi]}. \${opt}</button>\`).join("")}
        <div id="self-quiz-fb" style="margin-top:6px;font-weight:700;"></div>
      </div>\`
    : "";
  drawer.innerHTML = \`
    <div style="font-weight:900;font-size:14px;margin-bottom:10px;color:#38BDF8;">\${SB.title}</div>
    \${objs ? \`<div style="font-weight:700;color:#6EE7B7;margin-bottom:4px;">학습 목표</div><ul style="padding-left:18px;margin:0 0 12px 0;">\${objs}</ul>\` : ""}
    \${terms ? \`<div style="font-weight:700;color:#BAE6FD;margin-bottom:6px;">핵심 용어</div>\${terms}\` : ""}
    \${quizHtml}
  \`;
  drawer.addEventListener("click", (ev) => {
    const t = ev.target;
    if (t && t.dataset && t.dataset.qidx !== undefined && quizBeat) {
      const picked = Number(t.dataset.qidx);
      const ans = quizBeat.data.quizAnswerIndex ?? 0;
      const fb = drawer.querySelector("#self-quiz-fb");
      if (fb) {
        fb.style.color = picked === ans ? "#34D399" : "#FB7185";
        fb.textContent = picked === ans ? "✓ 정답입니다! " + (quizBeat.data.quizExplanation || "") : "✕ 다시 생각해 보세요!";
      }
    }
  });
  btn.addEventListener("click", () => {
    drawer.style.display = drawer.style.display === "none" ? "block" : "none";
  });
  document.body.appendChild(btn);
  document.body.appendChild(drawer);
}
</script>
</body>
</html>`;
}

/**
 * Injects a lightweight runtime error + ready reporter into Track B custom HTML
 * so parent Studio can auto-capture JS exceptions for self-healing repair loops.
 */
export function instrumentCustomHtmlForStudio(rawHtml: string): string {
  if (!rawHtml.trim()) return rawHtml;
  const hook = `<script>
(function(){
  function post(type, payload){ try { if(window.parent && window.parent !== window) window.parent.postMessage(Object.assign({type:type}, payload||{}), "*"); } catch(e){} }
  window.addEventListener("error", function(ev){ post("stageError", { message: (ev.message || "Script error") + (ev.lineno ? " (line " + ev.lineno + ")" : "") }); });
  window.addEventListener("unhandledrejection", function(ev){ post("stageError", { message: "Unhandled Promise: " + (ev.reason && ev.reason.message ? ev.reason.message : String(ev.reason)) }); });
  window.addEventListener("load", function(){ setTimeout(function(){ post("stageReady", { duration: window.DUR || 20 }); }, 250); });
})();
</script>`;
  if (rawHtml.includes("__STUDIO_ERROR_HOOK__") || rawHtml.includes("stageError")) {
    return rawHtml;
  }
  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head[^>]*>/i, (m) => `${m}\n${hook}`);
  }
  return `${hook}\n${rawHtml}`;
}
