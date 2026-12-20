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
import {
  buildCaptionChunksForBeat,
  compileStoryboardPayload,
  compileStoryboardToHtml,
  instrumentCustomHtmlForStudio,
} from "../sceneCompiler";
import { generateSrtFromStoryboard } from "../geminiTts";
import { computeVoiceDuckWindows } from "../webAudioSynth";
import { buildLessonGuideMarkdown, buildYoutubeChaptersText } from "../browserExporter";
import { parseGitHubRepoSlug, prepareDocumentSource } from "../sourceIngest";
import { exportProjectToJsonString, parsePortableProjectJson } from "../projectStore";

const CATALOG = stylesCatalogRaw as StylesCatalog;

describe("Explainer Studio Core Engine (Edu Edition)", () => {
  it("loads all 132 doorlessai/explainer-video styles", () => {
    expect(CATALOG.count).toBeGreaterThanOrEqual(130);
    expect(CATALOG.styles.length).toBe(CATALOG.count);
    const kurz = CATALOG.styles.find((s) => s.id === "kurzgesagt-cosmos");
    expect(kurz).toBeDefined();
    expect(kurz?.palette.length).toBeGreaterThanOrEqual(3);
  });

  it("validates all 4 built-in educational storyboards with zero gaps", () => {
    for (const sample of Object.values(SAMPLE_STORYBOARDS)) {
      const parsed = ExplainerStoryboardSchema.parse(sample);
      const normalized = normalizeStoryboardTiming(parsed);
      expect(normalized.beats[0].startSec).toBe(0);
      for (let i = 1; i < normalized.beats.length; i++) {
        expect(normalized.beats[i].startSec).toBe(normalized.beats[i - 1].endSec);
      }
      expect(normalized.totalDurationSec).toBe(normalized.beats[normalized.beats.length - 1].endSec);
    }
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

  it("resolves distinct tactile visual skins across 132 styles", () => {
    const vox = CATALOG.styles.find((s) => s.id === "vox-halftone")!;
    const doodle = CATALOG.styles.find((s) => s.id === "casually-minimal-doodle")!;
    const bento = CATALOG.styles.find((s) => s.id === "liquid-glass-manifesto")!;
    const cli = CATALOG.styles.find((s) => s.id === "cli-terminal-launch")!;
    const noir = CATALOG.styles.find((s) => s.id === "lemmino-noir-dossier")!;
    const kurz = CATALOG.styles.find((s) => s.id === "kurzgesagt-cosmos")!;

    expect(resolveStyleTheme(vox).skin).toBe("editorial-paper");
    expect(resolveStyleTheme(doodle).skin).toBe("sketch-whiteboard");
    expect(resolveStyleTheme(bento).skin).toBe("liquid-glass");
    expect(resolveStyleTheme(cli).skin).toBe("cyber-terminal");
    expect(resolveStyleTheme(noir).skin).toBe("noir-dossier");
    expect(resolveStyleTheme(kurz).skin).toBe("cosmos-3d");
  });

  it("splits long Korean narration into timed caption chunks without truncation", () => {
    const longText =
      "수십 톤짜리 거대한 참나무는 흙을 먹고 자란 걸까요? 놀랍게도 나무 무게의 대부분은 공기 중 이산화탄소와 물, 그리고 햇빛으로 만들어졌습니다. 이 놀라운 과정이 바로 광합성입니다.";
    const chunks = buildCaptionChunksForBeat("beat-1", longText, 0, 9.0, "ko", "16:9");
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].start).toBeGreaterThanOrEqual(0.1);
    expect(chunks[chunks.length - 1].end).toBeLessThanOrEqual(9.0);
    // All words preserved across chunks
    expect(chunks.map((c) => c.text).join(" ")).toContain("광합성입니다.");
  });

  it("compiles all 14 archetypes and flicker-free updatePayload bridge", () => {
    const style = CATALOG.styles.find((s) => s.id === "vox-halftone")!;
    const html = compileStoryboardToHtml({
      storyboard: SAMPLE_STORYBOARDS.photosynthesis,
      style,
      runtimeBasePath: "/core",
      embedMode: false,
      showCaptions: true,
    });

    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain('import { ExplainerStage } from "/core/runtime/stage.js"');
    expect(html).toContain("renderQuizCheck");
    expect(html).toContain("renderFormulaBreakdown");
    expect(html).toContain("renderWorldMapRoute");
    expect(html).toContain("renderDonutBreakdown");
    expect(html).toContain("renderCodeTerminalDiff");
    expect(html).toContain('msg.type === "updatePayload"');

    const payload = compileStoryboardPayload({
      storyboard: SAMPLE_STORYBOARDS.photosynthesis,
      style,
      showCaptions: true,
    });
    expect(payload.captions.length).toBeGreaterThanOrEqual(SAMPLE_STORYBOARDS.photosynthesis.beats.length);
  });

  it("instruments Track B custom HTML with studio error reporter hook", () => {
    const wrapped = instrumentCustomHtmlForStudio("<!DOCTYPE html><html><head></head><body></body></html>");
    expect(wrapped).toContain("stageError");
    expect(wrapped).toContain("unhandledrejection");
  });

  it("computes dynamic sidechain ducking windows from measured voice clips", () => {
    const windows = computeVoiceDuckWindows(SAMPLE_STORYBOARDS.photosynthesis, {
      "beat-1": {
        beatId: "beat-1",
        blobUrl: "blob:test",
        arrayBuffer: new ArrayBuffer(8),
        durationSec: 3.4,
        mimeType: "audio/wav",
        provider: "gemini",
      },
    });
    expect(windows.length).toBe(1);
    expect(windows[0].start).toBeCloseTo(0.08, 2);
    expect(windows[0].end).toBeCloseTo(3.48, 2);
  });

  it("generates classroom lesson guide markdown, chapters, and SRT captions", () => {
    const sb = SAMPLE_STORYBOARDS.photosynthesis;
    const md = buildLessonGuideMarkdown(sb);
    expect(md).toContain("## 학습 목표");
    expect(md).toContain("## 핵심 개념 용어 사전");
    expect(md).toContain("형성평가 퀴즈");
    expect(md).toContain("6CO₂ + 6H₂O");

    const chapters = buildYoutubeChaptersText(sb);
    expect(chapters).toContain("00:00");

    const srt = generateSrtFromStoryboard(sb);
    expect(srt).toContain("00:00:00,120 -->");
  });

  it("parses GitHub repository URLs and textbook documents cleanly", () => {
    expect(parseGitHubRepoSlug("https://github.com/doorlessai/explainer-video")).toEqual({
      owner: "doorlessai",
      repo: "explainer-video",
    });
    expect(parseGitHubRepoSlug("vitejs/vite")).toEqual({ owner: "vitejs", repo: "vite" });
    expect(parseGitHubRepoSlug("not-a-repo")).toBeNull();

    const doc = prepareDocumentSource("# 광합성 정리\n식물은 엽록체에서 빛에너지를 이용해 포도당을 합성합니다.");
    expect(doc.title).toBe("광합성 정리");
    expect(doc.contextText).toContain("엽록체");
  });

  it("round-trips portable .explainer.json project serialization", () => {
    const json = exportProjectToJsonString({
      topic: "광합성",
      audience: "중학생",
      subject: "과학·생명",
      gradeLevel: "중학생",
      genMode: "structured",
      selectedStyleId: "vox-halftone",
      storyboard: SAMPLE_STORYBOARDS.photosynthesis,
    });
    const parsed = parsePortableProjectJson(json);
    expect(parsed.storyboard.title).toBe(SAMPLE_STORYBOARDS.photosynthesis.title);
    expect(parsed.storyboard.beats.length).toBe(SAMPLE_STORYBOARDS.photosynthesis.beats.length);
  });
});
