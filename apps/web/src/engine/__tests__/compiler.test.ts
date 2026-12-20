import { describe, it, expect } from "vitest";
import stylesCatalogRaw from "../../data/stylesCatalog.json";
import type { StylesCatalog } from "../../types/styles";
import {
  ExplainerStoryboardSchema,
  alignStoryboardToAudioDurations,
  normalizeStoryboardTiming,
} from "../sceneSchema";
import { SAMPLE_STORYBOARDS } from "../sampleStoryboards";
import { resolveStyleTheme } from "../paletteResolver";
import { compileStoryboardToHtml } from "../sceneCompiler";
import { generateSrtFromStoryboard } from "../geminiTts";

const CATALOG = stylesCatalogRaw as StylesCatalog;

describe("Explainer Studio Core Engine", () => {
  it("loads all 132 doorlessai/explainer-video styles", () => {
    expect(CATALOG.count).toBeGreaterThanOrEqual(130);
    expect(CATALOG.styles.length).toBe(CATALOG.count);
    const kurz = CATALOG.styles.find((s) => s.id === "kurzgesagt-cosmos");
    expect(kurz).toBeDefined();
    expect(kurz?.palette.length).toBeGreaterThanOrEqual(3);
  });

  it("validates and normalizes storyboard beat timestamps with zero gaps", () => {
    const parsed = ExplainerStoryboardSchema.parse(SAMPLE_STORYBOARDS.quantum);
    const normalized = normalizeStoryboardTiming(parsed);
    expect(normalized.beats[0].startSec).toBe(0);
    for (let i = 1; i < normalized.beats.length; i++) {
      expect(normalized.beats[i].startSec).toBe(normalized.beats[i - 1].endSec);
    }
    expect(normalized.totalDurationSec).toBe(normalized.beats[normalized.beats.length - 1].endSec);
  });

  it("re-aligns storyboard beat durations to measured TTS audio durations", () => {
    const aligned = alignStoryboardToAudioDurations(
      SAMPLE_STORYBOARDS.compound,
      {
        "beat-1": 5.2,
        "beat-2": 6.4,
      },
      0.5
    );
    expect(aligned.beats[0].endSec).toBeCloseTo(5.7, 1);
    expect(aligned.beats[1].startSec).toBeCloseTo(5.7, 1);
    expect(aligned.beats[1].endSec).toBeCloseTo(12.6, 1);
  });

  it("resolves high-contrast themes across both light editorial and dark cosmos styles", () => {
    const vox = CATALOG.styles.find((s) => s.id === "vox-halftone")!;
    const kurz = CATALOG.styles.find((s) => s.id === "kurzgesagt-cosmos")!;
    const voxTheme = resolveStyleTheme(vox);
    const kurzTheme = resolveStyleTheme(kurz);

    expect(voxTheme.isLight).toBe(true);
    expect(voxTheme.backdropKind).toBe("paper");
    expect(kurzTheme.ink).toBe("#F8FAFC");
  });

  it("compiles a deterministic ExplainerStage HTML document with runtime imports & metadata", () => {
    const style = CATALOG.styles.find((s) => s.id === "kurzgesagt-cosmos")!;
    const html = compileStoryboardToHtml({
      storyboard: SAMPLE_STORYBOARDS.quantum,
      style,
      runtimeBasePath: "/core",
      embedMode: false,
      showCaptions: true,
    });

    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain('import { ExplainerStage } from "/core/runtime/stage.js"');
    expect(html).toContain("renderParadoxHook");
    expect(html).toContain("renderOrbitMetaphor");
    expect(html).toContain("renderConceptFlow");
    expect(html).toContain("renderSplitContrast");
    expect(html).toContain("renderQuoteVerdict");
  });

  it("generates valid SubRip (.srt) captions from storyboard beats", () => {
    const srt = generateSrtFromStoryboard(SAMPLE_STORYBOARDS.quantum);
    expect(srt).toContain("00:00:00,150 -->");
    expect(srt).toContain("아인슈타인");
  });
});
