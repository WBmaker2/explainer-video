import type { StyleEntry } from "../types/styles";
import type { ExplainerStoryboard } from "./sceneSchema";
import { resolveStyleTheme } from "./paletteResolver";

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

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

/**
 * Compiles a validated ExplainerStoryboard JSON + doorlessai/explainer-video StyleEntry
 * into a standalone, deterministic, dual-aspect (16:9 & 9:16) ExplainerStage HTML document.
 *
 * All text flows through stage.drawText / stage.drawParagraph so __EXPLAINER_READCHECK__
 * automatically validates bounds and pairwise label overlap (IoU).
 */
export function compileStoryboardToHtml(opts: CompileOptions): string {
  const { storyboard, style, embedMode = true, showCaptions = true } = opts;
  const theme = resolveStyleTheme(style);
  const base = opts.runtimeBasePath.replace(/\/+$/, "");

  const chapters = storyboard.beats.map((b) => ({
    title: b.chapterTitle,
    start: b.startSec,
    end: b.endSec,
  }));

  const captions = storyboard.beats.map((b) => ({
    start: Number((b.startSec + 0.15).toFixed(2)),
    end: Number(Math.max(b.startSec + 0.8, b.endSec - 0.15).toFixed(2)),
    text: b.narration,
  }));

  const events = storyboard.beats.flatMap((b) =>
    (b.sfx || []).map((ev) => ({
      t: Number((b.startSec + ev.offsetSec).toFixed(2)),
      sfx: ev.type,
    }))
  );

  const narrationFull = storyboard.beats.map((b) => b.narration).join(" ");

  const payload = {
    storyboard,
    theme,
    styleId: style.id,
    styleTitle: style.titleEn,
    chapters,
    captions,
    events,
    narrationFull,
    showCaptions,
  };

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
import { clamp, lerp, Easing, spring, stagger, sceneWindow, createRng, withAlpha, lerpColor } from "${base}/runtime/motion.js";
import {
  drawPaperBackground,
  drawTechGrid,
  drawDotGrid,
  drawRadialGlow,
  drawVignette,
  drawCard,
  drawHighlighter,
  drawStamp,
  drawFlowEdge
} from "${base}/runtime/primitives.js";
import { drawCutTransition } from "${base}/runtime/cinema.js";

const PAYLOAD = ${safeJsonForScript(payload)};
const SB = PAYLOAD.storyboard;
const TH = PAYLOAD.theme;
const FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", Inter, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
const EMBED_MODE = ${embedMode ? "true" : "false"};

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

// When embedded inside React Studio, keep canvas HUD ultra-clean & let React own playback clock
if (EMBED_MODE && !stage.captureMode) {
  stage.minimalHud = true;
  stage.playing = false;
  const hud = document.getElementById("explainer-hud");
  if (hud) hud.style.display = "none";
}

// Pre-seeded deterministic particle & star fields (zero Math.random in render!)
const rng = createRng(20261220);
const PARTICLES = Array.from({ length: 48 }, () => ({
  x: rng(),
  y: rng(),
  r: 1.5 + rng() * 4.5,
  speed: 0.008 + rng() * 0.025,
  phase: rng() * Math.PI * 2,
  alpha: 0.14 + rng() * 0.34,
}));

const CUT_TIMES = SB.beats.slice(1).map((b) => b.startSec);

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

function drawBackdrop(ctx, st, t, beatIdx) {
  const { W, H } = st;
  if (TH.backdropKind === "paper") {
    drawPaperBackground(ctx, W, H, TH.bg, TH.ink, 101);
    drawDotGrid(ctx, W, H, { spacing: 56, radius: 1.25, color: withAlpha(TH.ink, 0.06) });
    drawRadialGlow(ctx, W * 0.82, H * 0.18, Math.max(W, H) * 0.5, TH.accent, 0.07);
    drawRadialGlow(ctx, W * 0.15, H * 0.85, Math.max(W, H) * 0.45, TH.accentSecondary, 0.06);
  } else if (TH.backdropKind === "tech") {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, TH.bg);
    grad.addColorStop(1, TH.bgAlt);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    drawTechGrid(ctx, W, H, {
      spacing: 64,
      minor: withAlpha(TH.accent, 0.05),
      major: withAlpha(TH.accent, 0.11),
      offsetX: (t * 14) % 64,
      offsetY: (t * 8) % 64,
    });
    drawRadialGlow(ctx, W * (0.25 + 0.5 * ((beatIdx % 2) === 0 ? 0.2 : 0.8)), H * 0.35, Math.max(W, H) * 0.55, TH.accent, 0.17);
    drawRadialGlow(ctx, W * 0.78, H * 0.78, Math.max(W, H) * 0.45, TH.accentSecondary, 0.12);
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
  }

  // Deterministic drifting ambient particles
  ctx.save();
  for (let i = 0; i < PARTICLES.length; i++) {
    const p = PARTICLES[i];
    const px = ((p.x + t * p.speed) % 1.05 - 0.025) * W;
    const py = ((p.y + Math.sin(t * 0.6 + p.phase) * 0.015 + 1) % 1) * H;
    ctx.fillStyle = withAlpha(i % 3 === 0 ? TH.accent : TH.ink, p.alpha * (TH.isLight ? 0.22 : 0.45));
    ctx.beginPath();
    ctx.arc(px, py, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (!TH.isLight) {
    drawVignette(ctx, W, H, 0.36, "#000000");
  }
}

function drawChromeHeader(st, t, beat, beatIdx) {
  const ctx = st.ctx;
  const { safe, W } = st;
  const progress = clamp(t / Math.max(0.1, SB.totalDurationSec), 0, 1);

  // Subtle top progress bar
  ctx.save();
  ctx.fillStyle = withAlpha(TH.ink, 0.1);
  ctx.fillRect(safe.left, safe.top - 22, safe.w, 4);
  ctx.fillStyle = TH.accent;
  ctx.fillRect(safe.left, safe.top - 22, safe.w * progress, 4);
  ctx.restore();

  // Chapter label (top-left) & Style pill (top-right)
  st.drawText(beat.chapterTitle, safe.left, safe.top + 8, {
    size: st.isPortrait ? 24 : 22,
    weight: 700,
    family: FONT,
    color: TH.accent,
    baseline: "top",
    maxWidth: safe.w * 0.62,
    role: "chapter",
  });

  st.drawText(\`\${beatIdx + 1} / \${SB.beats.length}\`, safe.right, safe.top + 8, {
    size: st.isPortrait ? 22 : 20,
    weight: 700,
    family: MONO,
    color: TH.inkMuted,
    align: "right",
    baseline: "top",
    maxWidth: 160,
    role: "counter",
  });

  // Hairline rule under header
  ctx.save();
  ctx.strokeStyle = withAlpha(TH.ink, 0.1);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(safe.left, safe.top + 48);
  ctx.lineTo(W - safe.left, safe.top + 48);
  ctx.stroke();
  ctx.restore();
}

function drawBeatHeading(st, beat, localT, alpha, topY) {
  const { safe, isPortrait } = st;
  const rise = (1 - Easing.easeOutCubic(clamp(localT / 0.55, 0, 1))) * 26;
  const hSize = isPortrait ? 60 : 62;
  const sSize = isPortrait ? 29 : 28;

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

  let nextY = topY + hSize + 18;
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
    nextY += sSize + 24;
  }
  return nextY;
}

function drawBottomCaption(st, t) {
  if (!PAYLOAD.showCaptions) return;
  const active = PAYLOAD.captions.find((c) => t >= c.start && t <= c.end);
  if (!active || !active.text) return;

  const fadeIn = clamp((t - active.start) / 0.2, 0, 1);
  const fadeOut = clamp((active.end - t) / 0.2, 0, 1);
  const alpha = Math.min(fadeIn, fadeOut);
  if (alpha < 0.02) return;

  const { ctx, W, safe, isPortrait } = st;
  const fontSize = isPortrait ? 31 : 30;
  const maxTextW = safe.w * (isPortrait ? 0.92 : 0.78);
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
  const padY = 16;
  const boxW = Math.min(safe.w, widest + padX * 2);
  const boxH = visibleLines.length * lineH + padY * 2 - (lineH - fontSize) * 0.35;
  const boxX = (W - boxW) / 2;
  const boxY = safe.bottom - boxH;

  ctx.save();
  ctx.globalAlpha = alpha;
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 16);
  ctx.fillStyle = TH.isLight ? "rgba(15, 23, 42, 0.88)" : "rgba(6, 10, 18, 0.82)";
  ctx.fill();
  ctx.strokeStyle = withAlpha(TH.accent, 0.35);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  for (let i = 0; i < visibleLines.length; i++) {
    st.drawText(visibleLines[i], W / 2, boxY + padY + i * lineH, {
      size: fontSize,
      weight: 600,
      family: FONT,
      color: "#FFFFFF",
      align: "center",
      baseline: "top",
      alpha,
      maxWidth: boxW - padX * 1.4,
      role: "caption",
    });
  }
}

/* ==================== 9 VISUAL ARCHETYPES ==================== */

function renderParadoxHook(st, beat, localT, dur, alpha) {
  const { ctx, W, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 150 : 128) : 32;
  const zoneTop = safe.top + 74;
  const zoneBot = safe.bottom - captionGuard;
  const cx = W / 2;
  const cy = lerp(zoneTop, zoneBot, 0.44);

  const pop = spring(Math.max(0, localT - 0.08), { stiffness: 170, damping: 16 });
  const metric = beat.data?.metricPrimary || "?!";
  const badge = beat.data?.badgeText || beat.chapterTitle;

  // Kinetic concentric rings behind monumental metric
  ctx.save();
  ctx.globalAlpha = alpha;
  const baseR = isPortrait ? 210 : 220;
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
  ctx.restore();

  // Top badge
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

  // Monumental metric centerpiece
  const mSize = isPortrait ? 156 : 178;
  st.drawText(metric, cx, cy - 30, {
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

  // Headline + subline cleanly positioned below the ring
  const textBaseY = cy + (isPortrait ? 128 : 112);
  const hAlpha = alpha * Easing.easeOutCubic(clamp((localT - 0.28) / 0.5, 0, 1));
  st.drawText(beat.headline, cx, textBaseY, {
    size: isPortrait ? 56 : 64,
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
    st.drawText(subText, cx, textBaseY + (isPortrait ? 78 : 84), {
      size: isPortrait ? 28 : 28,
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
        { label: "Baseline", value: 25, detail: "25%" },
        { label: "Target", value: 85, detail: "85%", highlight: true },
      ];
  const items = rawItems.slice(0, 4);
  const maxVal = Math.max(...items.map((it) => Number(it.value) || 10), 1);

  if (!isPortrait) {
    // 16:9 Architectural vertical monolith bars
    const gap = 42;
    const barW = Math.min(260, (safe.w - gap * (items.length - 1)) / items.length);
    const totalW = barW * items.length + gap * (items.length - 1);
    const startX = safe.left + (safe.w - totalW) / 2;
    const baseY = contentBot - 68;
    const maxBarH = Math.max(120, areaH - 135);

    // Ground plane line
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
      const col = it.highlight ? TH.accent : idx % 2 === 0 ? TH.accentSecondary : mixHexFallback(TH.inkMuted, TH.accentSecondary);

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
    // 9:16 Native horizontal comparison bars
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

function mixHexFallback(a, b) {
  return lerpColor(a, b, 0.4);
}

function renderConceptFlow(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 26;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(220, contentBot - contentTop);

  const items = (beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "Input", detail: "Raw signal" },
        { label: "Transform", detail: "Core mechanism", highlight: true },
        { label: "Output", detail: "Final state" },
      ]
  ).slice(0, 4);

  const count = items.length;

  if (!isPortrait) {
    const gap = 54;
    const cardW = (safe.w - gap * (count - 1)) / count;
    const cardH = Math.min(280, areaH * 0.78);
    const cy = contentTop + (areaH - cardH) / 2;

    for (let i = 0; i < count - 1; i++) {
      const edgeP = Easing.easeOutCubic(clamp((localT - 0.35 - i * 0.35) / 0.55, 0, 1));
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
      const p = Easing.easeOutBack(clamp((localT - 0.15 - idx * 0.28) / 0.65, 0, 1));
      const x = safe.left + idx * (cardW + gap);
      const yOff = (1 - p) * 28;

      ctx.save();
      ctx.globalAlpha = alpha * clamp(p, 0, 1);
      drawCard(ctx, x, cy + yOff, cardW, cardH, {
        radius: 22,
        fill: it.highlight ? withAlpha(TH.accent, TH.isLight ? 0.15 : 0.2) : TH.surface,
        stroke: it.highlight ? TH.accent : TH.surfaceBorder,
        strokeWidth: it.highlight ? 3 : 1.5,
      });
      ctx.restore();

      st.drawText(\`0\${idx + 1}\`, x + 26, cy + yOff + 24, {
        size: 22,
        weight: 800,
        family: MONO,
        color: it.highlight ? TH.accent : TH.inkMuted,
        baseline: "top",
        alpha: alpha * clamp(p, 0, 1),
        maxWidth: 64,
        role: "step-num",
      });

      st.drawText(it.label, x + 26, cy + yOff + 66, {
        size: 32,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * clamp(p, 0, 1),
        maxWidth: cardW - 52,
        role: "node-title",
      });

      if (it.detail) {
        st.drawParagraph(it.detail, x + 26, cy + yOff + 124, cardW - 52, 34, {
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
    // 9:16 Vertical stacked flow nodes
    const gap = 46;
    const cardH = Math.min(200, (areaH - gap * (count - 1)) / count);
    for (let i = 0; i < count - 1; i++) {
      const edgeP = Easing.easeOutCubic(clamp((localT - 0.35 - i * 0.32) / 0.5, 0, 1));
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
      const p = Easing.easeOutCubic(clamp((localT - 0.15 - idx * 0.25) / 0.6, 0, 1));
      const y = contentTop + idx * (cardH + gap) + (1 - p) * 20;
      ctx.save();
      ctx.globalAlpha = alpha * p;
      drawCard(ctx, safe.left, y, safe.w, cardH, {
        radius: 20,
        fill: it.highlight ? withAlpha(TH.accent, TH.isLight ? 0.14 : 0.2) : TH.surface,
        stroke: it.highlight ? TH.accent : TH.surfaceBorder,
        strokeWidth: it.highlight ? 3 : 1.5,
      });
      ctx.restore();

      st.drawText(\`0\${idx + 1} · \${it.label}\`, safe.left + 28, y + 26, {
        size: 32,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: safe.w - 56,
        role: "node-title",
      });
      if (it.detail) {
        st.drawText(it.detail, safe.left + 28, y + 76, {
          size: 24,
          weight: 500,
          family: FONT,
          color: TH.inkMuted,
          baseline: "top",
          alpha: alpha * p,
          maxWidth: safe.w - 56,
          role: "node-detail",
        });
      }
    });
  }
}

function renderSplitContrast(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 24;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const leftTitle = beat.data?.leftTitle || "Before";
  const rightTitle = beat.data?.rightTitle || "After";
  const leftPoints = (beat.data?.leftPoints || ["기존 방식"]).slice(0, 3);
  const rightPoints = (beat.data?.rightPoints || ["새로운 원리"]).slice(0, 3);

  const pLeft = Easing.easeOutCubic(clamp((localT - 0.15) / 0.55, 0, 1));
  const pRight = Easing.easeOutCubic(clamp((localT - 0.4) / 0.55, 0, 1));

  if (!isPortrait) {
    const gap = 44;
    const colW = (safe.w - gap) / 2;
    const leftX = safe.left;
    const rightX = safe.left + colW + gap;

    // Left panel (muted / old)
    ctx.save();
    ctx.globalAlpha = alpha * pLeft;
    drawCard(ctx, leftX, contentTop, colW, areaH, {
      radius: 24,
      fill: TH.surface,
      stroke: TH.surfaceBorder,
      strokeWidth: 2,
    });
    ctx.restore();

    st.drawText(leftTitle, leftX + 36, contentTop + 34, {
      size: 34,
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
      st.drawText(\`✕  \${pt}\`, leftX + 36, contentTop + 104 + idx * 66, {
        size: 27,
        weight: 600,
        family: FONT,
        color: TH.inkMuted,
        baseline: "top",
        alpha: alpha * sp,
        maxWidth: colW - 72,
        role: "split-left-item",
      });
    });

    // Right panel (accented / truth)
    ctx.save();
    ctx.globalAlpha = alpha * pRight;
    drawCard(ctx, rightX, contentTop, colW, areaH, {
      radius: 24,
      fill: withAlpha(TH.accent, TH.isLight ? 0.13 : 0.18),
      stroke: TH.accent,
      strokeWidth: 3,
    });
    ctx.restore();

    st.drawText(rightTitle, rightX + 36, contentTop + 34, {
      size: 34,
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
      st.drawText(\`✓  \${pt}\`, rightX + 36, contentTop + 104 + idx * 66, {
        size: 27,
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
    const gap = 32;
    const panelH = (areaH - gap) / 2;
    const panels = [
      { title: leftTitle, pts: leftPoints, y: contentTop, p: pLeft, accented: false, prefix: "✕  " },
      { title: rightTitle, pts: rightPoints, y: contentTop + panelH + gap, p: pRight, accented: true, prefix: "✓  " },
    ];
    panels.forEach((panel) => {
      ctx.save();
      ctx.globalAlpha = alpha * panel.p;
      drawCard(ctx, safe.left, panel.y, safe.w, panelH, {
        radius: 22,
        fill: panel.accented ? withAlpha(TH.accent, TH.isLight ? 0.13 : 0.18) : TH.surface,
        stroke: panel.accented ? TH.accent : TH.surfaceBorder,
        strokeWidth: panel.accented ? 3 : 2,
      });
      ctx.restore();

      st.drawText(panel.title, safe.left + 32, panel.y + 28, {
        size: 34,
        weight: 800,
        family: FONT,
        color: panel.accented ? TH.accent : TH.inkMuted,
        baseline: "top",
        alpha: alpha * panel.p,
        maxWidth: safe.w - 64,
        role: "split-title",
      });

      panel.pts.forEach((pt, idx) => {
        st.drawText(panel.prefix + pt, safe.left + 32, panel.y + 88 + idx * 54, {
          size: 26,
          weight: panel.accented ? 700 : 500,
          family: FONT,
          color: panel.accented ? TH.ink : TH.inkMuted,
          baseline: "top",
          alpha: alpha * panel.p,
          maxWidth: safe.w - 64,
          role: "split-item",
        });
      });
    });
  }
}

function renderDataCurve(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 24;
  const contentBot = safe.bottom - captionGuard;

  const pts = beat.data?.curvePoints?.length >= 3
    ? beat.data.curvePoints
    : [10, 14, 21, 32, 48, 72, 108, 160];
  const minV = Math.min(...pts, 0);
  const maxV = Math.max(...pts, 10);
  const span = Math.max(1, maxV - minV);

  const boxX = safe.left + 12;
  const boxY = contentTop + 10;
  const boxW = safe.w - 24;
  const boxH = Math.max(220, contentBot - boxY - 24);

  ctx.save();
  ctx.globalAlpha = alpha;
  drawCard(ctx, boxX, boxY, boxW, boxH, {
    radius: 24,
    fill: TH.surface,
    stroke: TH.surfaceBorder,
    strokeWidth: 1.5,
  });

  const padX = 56;
  const padTop = 58;
  const padBot = 54;
  const plotX = boxX + padX;
  const plotY = boxY + padTop;
  const plotW = boxW - padX * 2;
  const plotH = boxH - padTop - padBot;

  // Horizontal guide lines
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
      ? {
          x: lerp(coords[lastFull].x, coords[lastFull + 1].x, frac),
          y: lerp(coords[lastFull].y, coords[lastFull + 1].y, frac),
        }
      : coords[coords.length - 1];

    // Filled gradient area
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

    // Glowing stroke
    ctx.beginPath();
    ctx.moveTo(coords[0].x, coords[0].y);
    for (let i = 1; i <= lastFull; i++) ctx.lineTo(coords[i].x, coords[i].y);
    ctx.lineTo(head.x, head.y);
    ctx.strokeStyle = TH.accent;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();

    // Leading dot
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
      size: isPortrait ? 64 : 74,
      weight: 900,
      family: MONO,
      color: TH.accent,
      baseline: "top",
      alpha: mAlpha,
      maxWidth: plotW * 0.65,
      role: "curve-metric",
    });
    if (beat.data?.metricSecondary) {
      st.drawText(beat.data.metricSecondary, plotX + 20, plotY + (isPortrait ? 86 : 96), {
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

function renderOrbitMetaphor(st, beat, localT, dur, alpha) {
  const { ctx, W, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 18;
  const contentBot = safe.bottom - captionGuard;
  const areaH = Math.max(260, contentBot - contentTop);

  const items = (beat.data?.items?.length
    ? beat.data.items
    : [
        { label: "요소 A", detail: "핵심 상호작용" },
        { label: "요소 B", detail: "실시간 동기화", highlight: true },
        { label: "요소 C", detail: "결과 도출" },
      ]
  ).slice(0, 4);

  const coreLabel = beat.data?.metricPrimary || "CORE";

  if (!isPortrait) {
    // 16:9 Left orbital diagram + Right crisp stacked callout cards (guaranteed 0 overlap!)
    const orbitCx = safe.left + safe.w * 0.31;
    const orbitCy = contentTop + areaH * 0.5;
    const maxR = Math.min(safe.w * 0.23, areaH * 0.43);

    drawOrbitSystem(ctx, st, orbitCx, orbitCy, maxR, coreLabel, items.length, localT, alpha);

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
      ctx.save();
      ctx.globalAlpha = alpha * p;
      drawCard(ctx, listX + xShift, y, listW, cardH, {
        radius: 18,
        fill: it.highlight ? withAlpha(TH.accent, TH.isLight ? 0.14 : 0.2) : TH.surface,
        stroke: it.highlight ? TH.accent : TH.surfaceBorder,
        strokeWidth: it.highlight ? 2.5 : 1.5,
      });
      ctx.restore();

      st.drawText(it.label, listX + xShift + 24, y + 20, {
        size: 28,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: listW - 48,
        role: "orbit-label",
      });
      if (it.detail) {
        st.drawText(it.detail, listX + xShift + 24, y + 60, {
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
    // 9:16 Top orbital system + Bottom stacked cards
    const orbitCy = contentTop + areaH * 0.27;
    const maxR = Math.min(safe.w * 0.34, areaH * 0.22);
    drawOrbitSystem(ctx, st, W / 2, orbitCy, maxR, coreLabel, items.length, localT, alpha);

    const listTop = orbitCy + maxR + 48;
    const availH = Math.max(180, contentBot - listTop);
    const gap = 16;
    const cardH = Math.min(110, (availH - gap * (items.length - 1)) / items.length);

    items.forEach((it, idx) => {
      const p = Easing.easeOutCubic(clamp((localT - 0.25 - idx * 0.22) / 0.55, 0, 1));
      const y = listTop + idx * (cardH + gap);
      ctx.save();
      ctx.globalAlpha = alpha * p;
      drawCard(ctx, safe.left, y, safe.w, cardH, {
        radius: 16,
        fill: it.highlight ? withAlpha(TH.accent, TH.isLight ? 0.14 : 0.2) : TH.surface,
        stroke: it.highlight ? TH.accent : TH.surfaceBorder,
        strokeWidth: it.highlight ? 2.5 : 1.5,
      });
      ctx.restore();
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

  // Orbiting satellite nodes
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

  // Core sphere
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
    size: 30,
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

function renderTimelineChronicle(st, beat, localT, dur, alpha) {
  const { ctx, safe, isPortrait } = st;
  const captionGuard = PAYLOAD.showCaptions ? (isPortrait ? 156 : 132) : 32;
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 28;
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
        size: 30,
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
  const contentTop = drawBeatHeading(st, beat, localT, alpha, safe.top + 68) + 24;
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
      const focused = idx === activeFocus || it.highlight;
      const x = safe.left + idx * (cardW + gap);
      const lift = focused ? -10 : 0;

      ctx.save();
      ctx.globalAlpha = alpha * p;
      drawCard(ctx, x, y0 + lift, cardW, cardH, {
        radius: 22,
        fill: focused ? withAlpha(TH.accent, TH.isLight ? 0.13 : 0.19) : TH.surface,
        stroke: focused ? TH.accent : TH.surfaceBorder,
        strokeWidth: focused ? 3 : 1.5,
      });
      // Top accent bar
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
        size: 30,
        weight: 800,
        family: FONT,
        color: TH.ink,
        baseline: "top",
        alpha: alpha * p,
        maxWidth: cardW - 52,
        role: "card-title",
      });

      if (it.detail) {
        st.drawParagraph(it.detail, x + 26, y0 + lift + 164, cardW - 52, 34, {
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
      const focused = idx === activeFocus || it.highlight;
      const y = contentTop + idx * (cardH + gap);

      ctx.save();
      ctx.globalAlpha = alpha * p;
      drawCard(ctx, safe.left, y, safe.w, cardH, {
        radius: 20,
        fill: focused ? withAlpha(TH.accent, TH.isLight ? 0.13 : 0.19) : TH.surface,
        stroke: focused ? TH.accent : TH.surfaceBorder,
        strokeWidth: focused ? 3 : 1.5,
      });
      ctx.restore();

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
  const zoneTop = safe.top + 86;
  const zoneBot = safe.bottom - captionGuard;
  const cx = W / 2;
  const cy = lerp(zoneTop, zoneBot, 0.47);

  // Subtle spotlight glow
  drawRadialGlow(ctx, cx, cy, Math.max(safe.w, 600) * 0.55, TH.accent, 0.2 * alpha);

  // Animated highlighter sweep behind headline
  const hiP = Easing.easeOutQuart(clamp((localT - 0.35) / 0.65, 0, 1));
  const hiW = Math.min(safe.w * 0.84, 980);
  const hiH = isPortrait ? 78 : 88;
  ctx.save();
  ctx.globalAlpha = alpha;
  drawHighlighter(ctx, cx - hiW / 2, cy - hiH / 2 - 22, hiW, hiH, hiP, TH.highlight, TH.isLight ? 0.52 : 0.24);
  ctx.restore();

  // Badge / kicker
  if (beat.data?.badgeText) {
    st.drawChip(beat.data.badgeText, cx, cy - (isPortrait ? 140 : 145), {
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

  // Monumental takeaway headline
  const hAlpha = alpha * Easing.easeOutCubic(clamp((localT - 0.1) / 0.5, 0, 1));
  st.drawText(beat.headline, cx, cy - 22, {
    size: isPortrait ? 60 : 70,
    weight: 900,
    family: FONT,
    color: TH.ink,
    align: "center",
    baseline: "middle",
    alpha: hAlpha,
    maxWidth: safe.w * 0.92,
    role: "verdict-headline",
  });

  if (beat.subline) {
    const sAlpha = alpha * Easing.easeOutCubic(clamp((localT - 0.45) / 0.55, 0, 1));
    st.drawText(beat.subline, cx, cy + (isPortrait ? 66 : 72), {
      size: isPortrait ? 28 : 28,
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

  // Stamp slam on punchline
  const stampLabel = beat.data?.metricPrimary || "KEY TAKEAWAY";
  const stampP = clamp((localT - Math.min(1.6, dur * 0.38)) / 0.45, 0, 1);
  if (stampP > 0.01) {
    drawStamp(ctx, st, cx, cy + (isPortrait ? 195 : 176), stampLabel, stampP, {
      color: TH.accent,
      size: 30,
      angle: -0.06,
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
  const win = sceneWindow(t, beat.startSec, beat.endSec, 0.28, 0.25);

  drawBackdrop(ctx, st, t, beatIdx);

  // Motivated gentle camera dolly per beat
  const camZoom = lerp(1.0, 1.022, Easing.easeInOutCubic(localT / dur));
  st.useCamera({ zoom: camZoom, x: 0, y: 0 }, () => {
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
      case "quote-verdict":
      default:
        renderQuoteVerdict(st, beat, localT, dur, win.alpha);
        break;
    }
  });

  // Crisp static chrome & captions outside camera transform
  drawChromeHeader(st, t, beat, beatIdx);
  drawBottomCaption(st, t);
  drawCutTransition(st, t, CUT_TIMES, "flash", { window: 0.2, color: TH.isLight ? "#FFFFFF" : TH.accent });
});

// Studio postMessage bridge for frame-accurate control from parent React Studio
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
  } else if (msg.type === "readcheck") {
    const report = typeof window.__EXPLAINER_READCHECK__ === "function"
      ? window.__EXPLAINER_READCHECK__(typeof msg.time === "number" ? msg.time : stage.currentTime)
      : null;
    window.parent?.postMessage({ type: "readcheckResult", requestId: msg.requestId, report }, "*");
  }
});

// Notify parent when ready
window.parent?.postMessage({ type: "stageReady", duration: SB.totalDurationSec, aspect: stage.aspect }, "*");
</script>
</body>
</html>`;
}
