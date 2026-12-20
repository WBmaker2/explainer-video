#!/usr/bin/env node
/**
 * Syncs the 132 style presets from vendor/explainer-video/styles/*
 * into apps/web/src/data/stylesCatalog.json and copies static runtime
 * assets (ExplainerStage + Three.js) into apps/web/public/explainer/.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const VENDOR = path.join(ROOT, "vendor", "explainer-video");
const STYLES_DIR = path.join(VENDOR, "styles");
const OUT_CATALOG = path.join(ROOT, "apps", "web", "src", "data", "stylesCatalog.json");
const OUT_RUNTIME = path.join(ROOT, "apps", "web", "public", "explainer");

const STATION_KO = {
  "01-product-launch": "제품 & 앱 쇼케이스",
  "02-viral-shorts": "바이럴 쇼츠 & 카운트다운",
  "03-ai-tech": "AI 워크플로 & 테크 리뷰",
  "04-documentary": "다큐멘터리 & 스토리텔링",
  "05-finance-maps": "금융 · 경제 · 지정학 지도",
  "06-science-3d": "과학 원리 & 3D 구조 분해",
  "07-courses-books": "강의 · 도서 · 교육 콘텐츠",
  "08-creative-brand": "크리에이티브 & 브랜드 에세이",
};

const FEATURED_SLUGS = [
  "kurzgesagt-cosmos",
  "vox-halftone",
  "llm-transformer-3d",
  "teded-editorial-cutout",
  "bento-keynote",
  "lemmino-noir-dossier",
  "oversimplified-history-stage",
  "wealth-scale-skyscraper",
  "algorithm-manim-canvas",
  "infographics-flat-motion",
  "saas-spatial-tour",
  "cgpgrey-stick-logic",
];

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function main() {
  if (!fs.existsSync(STYLES_DIR)) {
    console.error("Missing vendor/explainer-video/styles. Clone doorlessai/explainer-video first.");
    process.exit(1);
  }

  const dirs = fs
    .readdirSync(STYLES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const styles = [];
  for (const slug of dirs) {
    const jsonPath = path.join(STYLES_DIR, slug, "style.json");
    if (!fs.existsSync(jsonPath)) continue;
    const raw = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
    const styleMdPath = path.join(STYLES_DIR, slug, "STYLE.md");
    let styleNotes = "";
    if (fs.existsSync(styleMdPath)) {
      const md = fs.readFileSync(styleMdPath, "utf-8");
      styleNotes = md.split("\n").slice(0, 14).join("\n").slice(0, 700);
    }

    styles.push({
      id: raw.id || slug,
      station: raw.station || "06-science-3d",
      stationTitleEn: raw.stationTitleEn || raw.station || "General",
      stationTitleKo: STATION_KO[raw.station] || raw.stationTitleEn || "일반",
      order: typeof raw.order === "number" ? raw.order : 999,
      titleEn: raw.titleEn || slug,
      taglineEn: raw.taglineEn || "",
      palette: Array.isArray(raw.palette) && raw.palette.length >= 3
        ? raw.palette
        : ["#0B0F17", "#161E2E", "#38BDF8", "#F8FAFC", "#F59E0B"],
      bgm: raw.bgm || "editorial_pulse",
      bestForEn: Array.isArray(raw.bestForEn) ? raw.bestForEn : [],
      duration: raw.duration || 20,
      tech: Array.isArray(raw.tech) ? raw.tech : [],
      benchmarkChannel: raw.benchmarkChannel
        ? {
            name: raw.benchmarkChannel.name,
            handle: raw.benchmarkChannel.handle,
            subscribersDisplay: raw.benchmarkChannel.subscribersDisplay,
          }
        : null,
      featured: FEATURED_SLUGS.includes(raw.id || slug),
      featuredRank: FEATURED_SLUGS.includes(raw.id || slug)
        ? FEATURED_SLUGS.indexOf(raw.id || slug)
        : 999,
      cardUrl: `https://doorlessai.github.io/explainer-video/cards/${raw.id || slug}.webp`,
      styleNotes,
    });
  }

  styles.sort((a, b) => a.order - b.order);

  fs.mkdirSync(path.dirname(OUT_CATALOG), { recursive: true });
  fs.writeFileSync(OUT_CATALOG, JSON.stringify({ count: styles.length, styles }, null, 2));

  // Copy static ExplainerStage runtime + Three.js
  const runtimeSrc = path.join(VENDOR, "docs", "runtime");
  const vendorSrc = path.join(VENDOR, "docs", "vendor");
  fs.mkdirSync(OUT_RUNTIME, { recursive: true });
  copyDir(runtimeSrc, path.join(OUT_RUNTIME, "runtime"));
  copyDir(vendorSrc, path.join(OUT_RUNTIME, "vendor"));

  console.log(`Synced ${styles.length} styles -> ${path.relative(ROOT, OUT_CATALOG)}`);
  console.log(`Copied static ExplainerStage runtime + Three.js -> ${path.relative(ROOT, OUT_RUNTIME)}`);
}

main();
