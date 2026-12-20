/**
 * Multi-source content ingestion for Explainer Studio:
 * 1. Textbook / Lesson Notes / Markdown / Plain-text document parsing
 * 2. Public GitHub Repository ingestion (metadata, languages, tree, README)
 *    for automatic code & architecture explainer videos
 */

export interface IngestedSource {
  kind: "document" | "github";
  title: string;
  suggestedTopic: string;
  suggestedStyleId?: string;
  suggestedSubject?: string;
  summaryPreview: string;
  contextText: string;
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
