import { strFromU8, unzipSync } from "fflate";

/**
 * Multi-source content ingestion for Explainer Studio:
 * 1. Textbook / Lesson Notes / Markdown / Plain-text document parsing
 * 2. Zero-extra-dependency browser-local HWPX (Hangul), PPTX (PowerPoint), DOCX (Word) XML extraction via fflate
 * 3. Public GitHub Repository ingestion (metadata, languages, tree, README)
 */

export interface IngestedSource {
  kind: "document" | "github" | "office";
  title: string;
  suggestedTopic: string;
  suggestedStyleId?: string;
  suggestedSubject?: string;
  summaryPreview: string;
  contextText: string;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function extractXmlTagTexts(xml: string, tagRegex: RegExp): string {
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(xml)) !== null) {
    const t = decodeXmlEntities(match[1]).trim();
    if (t) out.push(t);
  }
  return out.join(" ");
}

/**
 * Extracts readable lesson text directly in the browser from Korean Hangul (.hwpx),
 * PowerPoint (.pptx), or Word (.docx) ZIP/XML containers with zero server calls.
 */
export function extractTextFromOfficeOrHwpxBytes(bytes: Uint8Array, filename: string): string {
  const ext = filename.toLowerCase().split(".").pop() || "";
  const files = unzipSync(bytes);
  const names = Object.keys(files).sort();

  if (ext === "hwpx") {
    const sections = names.filter((n) => /^Contents\/section\d+\.xml$/i.test(n));
    const chunks = sections.map((secName) => {
      const xml = strFromU8(files[secName]);
      // Extract <hp:t>...</hp:t> or <*:t>...</*:t> text runs while preserving paragraph breaks
      const paragraphs = xml.split(/<\/(?:[a-z0-9_-]+:)?p>/i);
      return paragraphs
        .map((p) => extractXmlTagTexts(p, /<(?:[a-z0-9_-]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-z0-9_-]+:)?t>/gi))
        .filter(Boolean)
        .join("\n");
    });
    return chunks.filter(Boolean).join("\n\n").trim();
  }

  if (ext === "pptx") {
    const slides = names
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
      .sort((a, b) => {
        const na = parseInt(a.match(/slide(\d+)/i)?.[1] || "0", 10);
        const nb = parseInt(b.match(/slide(\d+)/i)?.[1] || "0", 10);
        return na - nb;
      });
    const chunks = slides.map((slideName, idx) => {
      const xml = strFromU8(files[slideName]);
      const text = extractXmlTagTexts(xml, /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/gi);
      return text ? `[슬라이드 ${idx + 1}] ${text}` : "";
    });
    return chunks.filter(Boolean).join("\n").trim();
  }

  if (ext === "docx") {
    const docEntry = files["word/document.xml"];
    if (!docEntry) throw new Error("DOCX 문서 내 word/document.xml을 찾을 수 없습니다.");
    const xml = strFromU8(docEntry);
    const paragraphs = xml.split(/<\/w:p>/i);
    return paragraphs
      .map((p) => extractXmlTagTexts(p, /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/gi))
      .filter(Boolean)
      .join("\n")
      .trim();
  }

  throw new Error(`지원하지 않는 문서 형식입니다: .${ext} (지원: .hwpx, .pptx, .docx, .md, .txt)`);
}

/**
 * Ingests an uploaded classroom file (.hwpx, .pptx, .docx, .md, .txt) into an IngestedSource.
 */
export async function ingestUploadedClassroomFile(file: File): Promise<IngestedSource> {
  const lower = file.name.toLowerCase();
  const baseTitle = file.name.replace(/\.(hwpx|pptx|docx|md|markdown|txt)$/i, "");

  if (lower.endsWith(".hwpx") || lower.endsWith(".pptx") || lower.endsWith(".docx")) {
    const buf = await file.arrayBuffer();
    const extracted = extractTextFromOfficeOrHwpxBytes(new Uint8Array(buf), file.name);
    if (extracted.length < 10) {
      throw new Error("문서에서 텍스트를 추출하지 못했습니다. 이미지로만 구성된 파일인지 확인해 주세요.");
    }
    const extLabel = lower.split(".").pop()?.toUpperCase() || "DOC";
    return {
      kind: "office",
      title: `${baseTitle} (${extLabel})`,
      suggestedTopic: `${baseTitle} 핵심 개념과 원리 쉽게 이해하기`,
      summaryPreview: `${extLabel} 로컬 추출 완료 · ${extracted.length.toLocaleString()}자 · ${extracted.split(/\n+/).length}개 문단/슬라이드`,
      contextText: extracted.slice(0, 7500),
    };
  }

  const text = await file.text();
  return prepareDocumentSource(text, baseTitle);
}

export function parseGitHubRepoSlug(input: string): { owner: string; repo: string } | null {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2].replace(/\.git$/i, "") };
  }
  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2].replace(/\.git$/i, "") };
  }
  return null;
}

/**
 * Fetches public GitHub repository metadata, language breakdown, top-level files,
 * and README excerpt directly in the browser (no backend required).
 */
export async function ingestGitHubRepo(urlOrSlug: string): Promise<IngestedSource> {
  const slug = parseGitHubRepoSlug(urlOrSlug);
  if (!slug) {
    throw new Error("올바른 GitHub 주소 또는 owner/repo 형식을 입력해 주세요. (예: https://github.com/facebook/react)");
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
  };

  const repoRes = await fetch(`https://api.github.com/repos/${slug.owner}/${slug.repo}`, { headers });
  if (!repoRes.ok) {
    throw new Error(`GitHub 레포지토리 조회 실패 (HTTP ${repoRes.status}). 공개 레포지토리인지 확인해 주세요.`);
  }
  const repo = (await repoRes.json()) as {
    full_name: string;
    name: string;
    description: string | null;
    stargazers_count: number;
    forks_count: number;
    language: string | null;
    topics?: string[];
    default_branch: string;
  };

  const [langsRes, contentsRes, readmeRes] = await Promise.all([
    fetch(`https://api.github.com/repos/${slug.owner}/${slug.repo}/languages`, { headers }).catch(() => null),
    fetch(`https://api.github.com/repos/${slug.owner}/${slug.repo}/contents`, { headers }).catch(() => null),
    fetch(`https://api.github.com/repos/${slug.owner}/${slug.repo}/readme`, { headers }).catch(() => null),
  ]);

  let langSummary = repo.language || "Unknown";
  if (langsRes?.ok) {
    const langs = (await langsRes.json()) as Record<string, number>;
    const totalBytes = Object.values(langs).reduce((a, b) => a + b, 0) || 1;
    langSummary = Object.entries(langs)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k, v]) => `${k} (${Math.round((v / totalBytes) * 100)}%)`)
      .join(", ");
  }

  let fileList = "";
  if (contentsRes?.ok) {
    const entries = (await contentsRes.json()) as Array<{ name: string; type: string }>;
    if (Array.isArray(entries)) {
      fileList = entries
        .slice(0, 20)
        .map((e) => `${e.type === "dir" ? "[DIR]" : "[FILE]"} ${e.name}`)
        .join("\n");
    }
  }

  let readmeText = "";
  if (readmeRes?.ok) {
    const rm = (await readmeRes.json()) as { content?: string };
    if (rm.content) {
      try {
        const binary = atob(rm.content.replace(/\s+/g, ""));
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        readmeText = new TextDecoder("utf-8").decode(bytes).slice(0, 4800);
      } catch {
        readmeText = "";
      }
    }
  }

  const contextText = [
    `GitHub Repository: ${repo.full_name}`,
    `Description: ${repo.description || "(설명 없음)"}`,
    `Stars: ${repo.stargazers_count.toLocaleString()} | Forks: ${repo.forks_count.toLocaleString()}`,
    `Languages: ${langSummary}`,
    repo.topics?.length ? `Topics: ${repo.topics.join(", ")}` : "",
    fileList ? `\nTop-level Project Structure:\n${fileList}` : "",
    readmeText ? `\nREADME Excerpt:\n${readmeText}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    kind: "github",
    title: repo.full_name,
    suggestedTopic: `${repo.name} 프로젝트의 핵심 원리와 아키텍처 (${repo.description || "오픈소스 분석"})`,
    suggestedStyleId: "cinema-code-diff",
    suggestedSubject: "정보·AI·코딩",
    summaryPreview: `★ ${repo.stargazers_count.toLocaleString()} · ${langSummary} · README ${readmeText.length.toLocaleString()}자 수집 완료`,
    contextText,
  };
}

/**
 * Cleans pasted textbook excerpts, lecture notes, or uploaded .md/.txt files
 * into structured context for Gemini educational storyboarding.
 */
export function prepareDocumentSource(rawText: string, sourceTitle = "수업 참고 자료"): IngestedSource {
  const cleaned = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (cleaned.length < 20) {
    throw new Error("분석할 교과서·강의노트 텍스트를 20자 이상 입력해 주세요.");
  }

  const firstHeading = cleaned
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .find((l) => l.length >= 4 && l.length <= 70);

  const title = sourceTitle !== "수업 참고 자료" ? sourceTitle : firstHeading || "수업 개념 자료";

  return {
    kind: "document",
    title,
    suggestedTopic: `${title} 핵심 개념과 원리 쉽게 이해하기`,
    summaryPreview: `총 ${cleaned.length.toLocaleString()}자 · ${cleaned.split(/\n+/).length}개 문단 분석 준비 완료`,
    contextText: cleaned.slice(0, 7500),
  };
}
