import type { ExplainerStoryboard } from "./sceneSchema";

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Builds an A4 print-ready Classroom Worksheet HTML document:
 * - Page 1: Student Worksheet (header info box, learning objectives checklist, cloze key terms, scene summary notes, formative quiz)
 * - Page 2: Teacher Answer Key & Explanations (separated with page-break-before)
 */
export function buildPrintableWorksheetHtml(storyboard: ExplainerStoryboard): string {
  const subject = storyboard.education?.subject || "개념 탐구 수업";
  const grade = storyboard.education?.gradeLevel || "학생용";
  const unit = storyboard.education?.unitTag ? ` · ${storyboard.education.unitTag}` : "";
  const objectives = storyboard.education?.learningObjectives || [
    `${storyboard.title}의 핵심 원리를 자신의 말로 설명할 수 있다.`,
  ];
  const keyTerms = storyboard.education?.keyTerms || [];
  const quizBeats = storyboard.beats.filter((b) => b.archetype === "quiz-check" && b.data?.quizOptions?.length);
  const formulaBeats = storyboard.beats.filter((b) => b.archetype === "formula-breakdown" && b.data?.formulaExpression);
  const letters = ["A", "B", "C", "D"];

  const studentTermsRows = keyTerms
    .map(
      (kt, idx) => `
      <tr>
        <td class="num">${idx + 1}</td>
        <td class="blank-cell"><span class="blank-box">&nbsp;</span></td>
        <td>${escHtml(kt.definition)}</td>
      </tr>`
    )
    .join("");

  const teacherTermsRows = keyTerms
    .map(
      (kt, idx) => `
      <tr>
        <td class="num">${idx + 1}</td>
        <td class="ans-term">${escHtml(kt.term)}</td>
        <td>${escHtml(kt.definition)}</td>
      </tr>`
    )
    .join("");

  const beatNotesHtml = storyboard.beats
    .map(
      (b, idx) => `
      <div class="beat-row">
        <div class="beat-head">
          <span class="badge">장면 ${idx + 1}</span>
          <strong>${escHtml(b.chapterTitle)}</strong> — ${escHtml(b.headline)}
        </div>
        ${b.subline ? `<div class="beat-sub">${escHtml(b.subline)}</div>` : ""}
        <div class="note-lines"></div>
      </div>`
    )
    .join("");

  const studentQuizHtml = quizBeats
    .map(
      (qb, qi) => `
      <div class="quiz-box">
        <div class="quiz-q">Q${qi + 1}. ${escHtml(qb.headline)}</div>
        <div class="quiz-opts">
          ${(qb.data?.quizOptions || [])
            .map((opt, oi) => `<div class="quiz-opt">(${letters[oi]}) ${escHtml(opt)}</div>`)
            .join("")}
        </div>
      </div>`
    )
    .join("");

  const teacherQuizHtml = quizBeats
    .map((qb, qi) => {
      const ansIdx = qb.data?.quizAnswerIndex ?? 0;
      const ansText = qb.data?.quizOptions?.[ansIdx] || "";
      return `
      <div class="quiz-box answer-box">
        <div class="quiz-q">Q${qi + 1}. ${escHtml(qb.headline)}</div>
        <div class="ans-line"><strong>정답:</strong> (${letters[ansIdx]}) ${escHtml(ansText)}</div>
        ${qb.data?.quizExplanation ? `<div class="exp-line"><strong>해설:</strong> ${escHtml(qb.data.quizExplanation)}</div>` : ""}
      </div>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="${storyboard.lang}">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(storyboard.title)} — 교실 학습지</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
  <style>
    @page { size: A4 portrait; margin: 14mm 15mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      background: #f1f5f9;
      color: #0f172a;
      font-family: "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 13px;
      line-height: 1.55;
    }
    .toolbar {
      max-width: 210mm;
      margin: 0 auto 14px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #0f172a;
      color: #f8fafc;
      padding: 10px 16px;
      border-radius: 10px;
    }
    .toolbar button {
      background: #38bdf8;
      color: #0f172a;
      border: none;
      border-radius: 8px;
      padding: 7px 14px;
      font-weight: 800;
      font-size: 12.5px;
      cursor: pointer;
    }
    .page {
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto 18px auto;
      background: #ffffff;
      padding: 16mm 16mm 14mm 16mm;
      box-shadow: 0 8px 30px rgba(15, 23, 42, 0.12);
      border-radius: 6px;
    }
    .page-break { page-break-before: always; break-before: page; }
    .header {
      border-bottom: 2.5px solid #0f172a;
      padding-bottom: 10px;
      margin-bottom: 14px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .kicker {
      font-size: 11px;
      font-weight: 800;
      color: #0284c7;
      letter-spacing: 0.03em;
      margin-bottom: 4px;
    }
    h1 { margin: 0; font-size: 20px; font-weight: 900; line-height: 1.25; }
    .student-meta {
      display: flex;
      gap: 10px;
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
    }
    .student-meta span {
      border-bottom: 1.5px solid #334155;
      padding: 0 18px 2px 4px;
    }
    h2 {
      margin: 14px 0 8px 0;
      font-size: 13.5px;
      font-weight: 800;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 6px;
      border-left: 4px solid #0284c7;
      padding-left: 8px;
    }
    .obj-list {
      margin: 0;
      padding: 8px 12px;
      list-style: none;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
    }
    .obj-list li { margin: 4px 0; }
    .formula-banner {
      margin: 10px 0;
      padding: 10px 14px;
      border: 1.5px dashed #0284c7;
      background: #f0f9ff;
      border-radius: 8px;
      text-align: center;
      font-family: ui-monospace, Menlo, monospace;
      font-size: 16px;
      font-weight: 800;
      color: #0369a1;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6px;
      font-size: 12.5px;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 7px 9px;
      text-align: left;
    }
    th { background: #f1f5f9; font-weight: 800; }
    .num { width: 32px; text-align: center; font-weight: 700; color: #64748b; }
    .blank-cell { width: 155px; }
    .blank-box {
      display: inline-block;
      width: 100%;
      border-bottom: 1.5px dashed #475569;
      height: 18px;
    }
    .ans-term { width: 155px; font-weight: 800; color: #0369a1; }
    .beat-row {
      border: 1px solid #e2e8f0;
      border-radius: 7px;
      padding: 8px 10px;
      margin-bottom: 7px;
    }
    .beat-head { font-size: 12.5px; }
    .badge {
      display: inline-block;
      background: #e0f2fe;
      color: #0369a1;
      font-weight: 800;
      font-size: 10.5px;
      padding: 1px 6px;
      border-radius: 4px;
      margin-right: 5px;
    }
    .beat-sub { font-size: 11.5px; color: #475569; margin-top: 2px; }
    .note-lines {
      margin-top: 8px;
      height: 18px;
      border-bottom: 1px dotted #94a3b8;
    }
    .quiz-box {
      border: 1.5px solid #cbd5e1;
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 8px;
    }
    .quiz-q { font-weight: 800; margin-bottom: 6px; }
    .quiz-opts { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .quiz-opt { padding: 4px 8px; background: #f8fafc; border-radius: 5px; border: 1px solid #e2e8f0; }
    .answer-box { background: #f0fdf4; border-color: #86efac; }
    .ans-line { color: #15803d; margin-bottom: 3px; }
    .exp-line { color: #334155; font-size: 12px; }
    .footer-mark {
      margin-top: 14px;
      text-align: right;
      font-size: 10.5px;
      color: #64748b;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .page { box-shadow: none; margin: 0; border-radius: 0; width: auto; min-height: auto; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span><strong>Explainer Studio A4 교실 학습지</strong> · 1페이지 학생 활동지 + 2페이지 교사용 정답지</span>
    <button onclick="window.print()">🖨️ 인쇄 / PDF 저장</button>
  </div>

  <!-- PAGE 1: STUDENT WORKSHEET -->
  <section class="page">
    <div class="header">
      <div>
        <div class="kicker">${escHtml(subject)} · ${escHtml(grade)}${escHtml(unit)}</div>
        <h1>${escHtml(storyboard.title)}</h1>
      </div>
      <div class="student-meta">
        학년/반 <span></span> 이름 <span></span>
      </div>
    </div>

    <h2>오늘의 학습 목표</h2>
    <ul class="obj-list">
      ${objectives.map((o) => `<li>☐ &nbsp;${escHtml(o)}</li>`).join("")}
    </ul>

    ${
      formulaBeats.length > 0
        ? `<h2>핵심 공식 · 개념 식</h2>${formulaBeats
            .map((fb) => `<div class="formula-banner">${escHtml(fb.data?.formulaExpression || "")}</div>`)
            .join("")}`
        : ""
    }

    ${
      keyTerms.length > 0
        ? `<h2>핵심 용어 빈칸 채우기</h2>
        <table>
          <thead><tr><th class="num">#</th><th>핵심 용어 (직접 쓰기)</th><th>개념 설명</th></tr></thead>
          <tbody>${studentTermsRows}</tbody>
        </table>`
        : ""
    }

    <h2>영상 시청 핵심 정리 노트</h2>
    ${beatNotesHtml}

    ${quizBeats.length > 0 ? `<h2>형성평가 확인 퀴즈</h2>${studentQuizHtml}` : ""}

    <div class="footer-mark">${escHtml(storyboard.brandKit?.watermarkText || "Explainer Studio · Edu Edition")}</div>
  </section>

  <!-- PAGE 2: TEACHER ANSWER KEY -->
  <section class="page page-break">
    <div class="header">
      <div>
        <div class="kicker">교사용 정답 및 수업 가이드 · ${escHtml(subject)}</div>
        <h1>${escHtml(storyboard.title)} (정답지)</h1>
      </div>
      <div class="student-meta">영상 길이: ${storyboard.totalDurationSec.toFixed(1)}초</div>
    </div>

    ${
      keyTerms.length > 0
        ? `<h2>핵심 용어 정답</h2>
        <table>
          <thead><tr><th class="num">#</th><th>정답 용어</th><th>개념 설명</th></tr></thead>
          <tbody>${teacherTermsRows}</tbody>
        </table>`
        : ""
    }

    ${quizBeats.length > 0 ? `<h2>형성평가 퀴즈 정답 및 해설</h2>${teacherQuizHtml}` : ""}

    <h2>장면별 교사 해설 대본 (타임스탬프)</h2>
    <table>
      <thead><tr><th style="width:72px;">시간</th><th style="width:155px;">장면</th><th>나레이션 대본</th></tr></thead>
      <tbody>
        ${storyboard.beats
          .map(
            (b) =>
              `<tr><td>${b.startSec.toFixed(1)}s~${b.endSec.toFixed(1)}s</td><td><strong>${escHtml(b.chapterTitle)}</strong></td><td>${escHtml(b.narration)}</td></tr>`
          )
          .join("")}
      </tbody>
    </table>
  </section>
</body>
</html>`;
}

export function openPrintableWorksheetWindow(storyboard: ExplainerStoryboard): void {
  const html = buildPrintableWorksheetHtml(storyboard);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (!win) {
    // Fallback download if pop-up blocked
    const a = document.createElement("a");
    a.href = url;
    a.download = `${storyboard.title.slice(0, 32)}-worksheet-a4.html`;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
