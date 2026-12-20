import { strToU8, zipSync } from "fflate";
import type { ExplainerStoryboard } from "./sceneSchema";

/**
 * Pure client-side KS X 6101 (OWPML) HWPX Classroom Worksheet Generator.
 * Produces a 2-page A4 Hangul (.hwpx) document compatible with Hancom Office (아래한글) & Hancom Docs:
 * - Page 1: Student Worksheet (Title/Name header table, learning objectives, formula box, cloze key terms table, scene notes table, formative quiz)
 * - Page 2: Teacher Answer Key & Timestamped Narration Script (with explicit pageBreakBefore)
 */

const BODY_WIDTH = 48000; // A4 (59528) - 20mm left/right margins (11340)

function escXml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildFontfacesXml(): string {
  const langs = ["HANGUL", "LATIN", "HANJA", "JAPANESE", "OTHER", "SYMBOL", "USER"];
  const items = langs
    .map(
      (lang) => `      <hh:fontface lang="${lang}" fontCnt="2">
        <hh:font id="0" face="함초롬돋움" type="TTF" isEmbedded="0">
          <hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/>
        </hh:font>
        <hh:font id="1" face="맑은 고딕" type="TTF" isEmbedded="0">
          <hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/>
        </hh:font>
      </hh:fontface>`
    )
    .join("\n");
  return `    <hh:fontfaces itemCnt="${langs.length}">\n${items}\n    </hh:fontfaces>`;
}

function buildCharPr(
  id: number,
  height: number,
  textColor: string,
  opts: { bold?: boolean; fontRef?: number } = {}
): string {
  const f = opts.fontRef ?? 0;
  const boldAttr = opts.bold ? ' bold="1"' : "";
  const boldTag = opts.bold ? "<hh:bold/>" : "";
  return `      <hh:charPr id="${id}" height="${height}" textColor="${textColor}" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"${boldAttr}>
        <hh:fontRef hangul="${f}" latin="${f}" hanja="${f}" japanese="${f}" other="${f}" symbol="${f}" user="${f}"/>
        <hh:ratio hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>
        <hh:spacing hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>
        <hh:relSz hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>
        <hh:offset hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>${boldTag}
      </hh:charPr>`;
}

function buildParaPr(
  id: number,
  opts: {
    align?: "LEFT" | "CENTER" | "RIGHT" | "JUSTIFY";
    left?: number;
    prev?: number;
    next?: number;
    lineSpacing?: number;
    pageBreakBefore?: boolean;
  } = {}
): string {
  const align = opts.align || "LEFT";
  const left = opts.left ?? 0;
  const prev = opts.prev ?? 0;
  const next = opts.next ?? 0;
  const ls = opts.lineSpacing ?? 155;
  const pb = opts.pageBreakBefore ? "1" : "0";
  return `      <hh:paraPr id="${id}" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="0" suppressLineNumbers="0" checked="0" textDir="AUTO">
        <hh:align horizontal="${align}" vertical="BASELINE"/>
        <hh:heading type="NONE" idRef="0" level="0"/>
        <hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="BREAK_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="${pb}" lineWrap="BREAK"/>
        <hh:autoSpacing eAsianEng="0" eAsianNum="0"/>
        <hh:margin><hc:intent value="0" unit="HWPUNIT"/><hc:left value="${left}" unit="HWPUNIT"/><hc:right value="0" unit="HWPUNIT"/><hc:prev value="${prev}" unit="HWPUNIT"/><hc:next value="${next}" unit="HWPUNIT"/></hh:margin>
        <hh:lineSpacing type="PERCENT" value="${ls}"/>
        <hh:border borderFillIDRef="1" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/>
      </hh:paraPr>`;
}

function buildHeaderXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<hh:head xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" version="1.4" secCnt="1">
  <hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/>
  <hh:refList>
${buildFontfacesXml()}
    <hh:borderFills itemCnt="4">
      <hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">
        <hh:slash type="NONE" Crooked="0" isCounter="0"/>
        <hh:backSlash type="NONE" Crooked="0" isCounter="0"/>
        <hh:leftBorder type="NONE" width="0.1 mm" color="#000000"/>
        <hh:rightBorder type="NONE" width="0.1 mm" color="#000000"/>
        <hh:topBorder type="NONE" width="0.1 mm" color="#000000"/>
        <hh:bottomBorder type="NONE" width="0.1 mm" color="#000000"/>
      </hh:borderFill>
      <hh:borderFill id="2" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">
        <hh:slash type="NONE" Crooked="0" isCounter="0"/>
        <hh:backSlash type="NONE" Crooked="0" isCounter="0"/>
        <hh:leftBorder type="SOLID" width="0.12 mm" color="#334155"/>
        <hh:rightBorder type="SOLID" width="0.12 mm" color="#334155"/>
        <hh:topBorder type="SOLID" width="0.12 mm" color="#334155"/>
        <hh:bottomBorder type="SOLID" width="0.12 mm" color="#334155"/>
      </hh:borderFill>
      <hh:borderFill id="3" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">
        <hh:slash type="NONE" Crooked="0" isCounter="0"/>
        <hh:backSlash type="NONE" Crooked="0" isCounter="0"/>
        <hh:leftBorder type="SOLID" width="0.12 mm" color="#334155"/>
        <hh:rightBorder type="SOLID" width="0.12 mm" color="#334155"/>
        <hh:topBorder type="SOLID" width="0.12 mm" color="#334155"/>
        <hh:bottomBorder type="SOLID" width="0.12 mm" color="#334155"/>
        <hc:fillBrush><hc:winBrush faceColor="#EAF3FC" hatchColor="#FFFFFF" alpha="0"/></hc:fillBrush>
      </hh:borderFill>
      <hh:borderFill id="4" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">
        <hh:slash type="NONE" Crooked="0" isCounter="0"/>
        <hh:backSlash type="NONE" Crooked="0" isCounter="0"/>
        <hh:leftBorder type="SOLID" width="0.12 mm" color="#15803D"/>
        <hh:rightBorder type="SOLID" width="0.12 mm" color="#15803D"/>
        <hh:topBorder type="SOLID" width="0.12 mm" color="#15803D"/>
        <hh:bottomBorder type="SOLID" width="0.12 mm" color="#15803D"/>
        <hc:fillBrush><hc:winBrush faceColor="#ECFDF5" hatchColor="#FFFFFF" alpha="0"/></hc:fillBrush>
      </hh:borderFill>
    </hh:borderFills>
    <hh:charProperties itemCnt="7">
${buildCharPr(0, 1000, "#0F172A")}
${buildCharPr(1, 1000, "#0F172A", { bold: true })}
${buildCharPr(2, 1650, "#0F172A", { bold: true, fontRef: 1 })}
${buildCharPr(3, 1150, "#0369A1", { bold: true, fontRef: 1 })}
${buildCharPr(4, 900, "#475569")}
${buildCharPr(5, 1200, "#0369A1", { bold: true, fontRef: 1 })}
${buildCharPr(6, 1000, "#15803D", { bold: true })}
    </hh:charProperties>
    <hh:tabProperties itemCnt="1">
      <hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/>
    </hh:tabProperties>
    <hh:numberings itemCnt="1">
      <hh:numbering id="1" start="0">
        <hh:paraHead start="1" level="1" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0"/>
        <hh:paraHead start="1" level="2" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0"/>
        <hh:paraHead start="1" level="3" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0"/>
        <hh:paraHead start="1" level="4" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0"/>
        <hh:paraHead start="1" level="5" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0"/>
        <hh:paraHead start="1" level="6" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0"/>
        <hh:paraHead start="1" level="7" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0"/>
      </hh:numbering>
    </hh:numberings>
    <hh:bullets itemCnt="0"/>
    <hh:paraProperties itemCnt="7">
${buildParaPr(0, { align: "LEFT", prev: 60, next: 80, lineSpacing: 155 })}
${buildParaPr(1, { align: "CENTER", prev: 100, next: 180, lineSpacing: 145 })}
${buildParaPr(2, { align: "LEFT", prev: 380, next: 140, lineSpacing: 150 })}
${buildParaPr(3, { align: "LEFT", left: 260, prev: 40, next: 60, lineSpacing: 155 })}
${buildParaPr(4, { align: "CENTER", prev: 40, next: 40, lineSpacing: 145 })}
${buildParaPr(5, { align: "CENTER", prev: 0, next: 180, lineSpacing: 145, pageBreakBefore: true })}
${buildParaPr(6, { align: "RIGHT", prev: 80, next: 80, lineSpacing: 145 })}
    </hh:paraProperties>
    <hh:styles itemCnt="1">
      <hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>
    </hh:styles>
  </hh:refList>
  <hh:compatibleDocument targetProgram="HWP2018"><hh:layoutCompatibility/></hh:compatibleDocument>
</hh:head>`;
}

interface TableCellSpec {
  text: string;
  charPr?: number;
  paraPr?: number;
  borderFill?: number;
  header?: boolean;
  lines?: Array<{ text: string; charPr?: number; paraPr?: number }>;
}

function buildParaXml(text: string, paraPr = 0, charPr = 0, prefixSecPr = ""): string {
  return `  <hp:p paraPrIDRef="${paraPr}" styleIDRef="0"><hp:run charPrIDRef="${charPr}">${prefixSecPr}<hp:t>${escXml(text)}</hp:t></hp:run></hp:p>`;
}

function buildTableXml(
  tableId: number,
  colWidths: number[],
  rows: TableCellSpec[][],
  rowHeights?: number[]
): string {
  const totalWidth = colWidths.reduce((a, b) => a + b, 0);
  const heights = rows.map((_, i) => rowHeights?.[i] ?? 1900);
  const totalHeight = heights.reduce((a, b) => a + b, 0);

  const trXml = rows
    .map((row, rIdx) => {
      const rh = heights[rIdx];
      const tcXml = row
        .map((cell, cIdx) => {
          const bf = cell.borderFill ?? (cell.header ? 3 : 2);
          const cw = colWidths[cIdx] ?? Math.floor(BODY_WIDTH / row.length);
          const paras = cell.lines?.length
            ? cell.lines
                .map(
                  (ln) =>
                    `<hp:p paraPrIDRef="${ln.paraPr ?? cell.paraPr ?? 0}" styleIDRef="0"><hp:run charPrIDRef="${ln.charPr ?? cell.charPr ?? 0}"><hp:t>${escXml(ln.text)}</hp:t></hp:run></hp:p>`
                )
                .join("")
            : `<hp:p paraPrIDRef="${cell.paraPr ?? (cell.header ? 4 : 0)}" styleIDRef="0"><hp:run charPrIDRef="${cell.charPr ?? (cell.header ? 1 : 0)}"><hp:t>${escXml(cell.text)}</hp:t></hp:run></hp:p>`;
          return `<hp:tc name="" header="${cell.header ? 1 : 0}" hasMargin="0" protect="0" editable="1" dirty="0" borderFillIDRef="${bf}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${paras}</hp:subList><hp:cellAddr colAddr="${cIdx}" rowAddr="${rIdx}"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${cw}" height="${rh}"/><hp:cellMargin left="240" right="240" top="150" bottom="150"/></hp:tc>`;
        })
        .join("");
      return `<hp:tr>${tcXml}</hp:tr>`;
    })
    .join("");

  return `  <hp:p paraPrIDRef="0" styleIDRef="0"><hp:run charPrIDRef="0"><hp:tbl id="${tableId}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rows.length}" colCnt="${colWidths.length}" cellSpacing="0" borderFillIDRef="2" noShading="0"><hp:sz width="${totalWidth}" widthRelTo="ABSOLUTE" height="${totalHeight}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="100" bottom="240"/><hp:inMargin left="240" right="240" top="140" bottom="140"/>${trXml}</hp:tbl></hp:run></hp:p>`;
}

function buildSectionXml(storyboard: ExplainerStoryboard): { xml: string; plainPreview: string } {
  const subject = storyboard.education?.subject || "개념 탐구 수업";
  const grade = storyboard.education?.gradeLevel || "학생용";
  const unit = storyboard.education?.unitTag ? ` · ${storyboard.education.unitTag}` : "";
  const objectives = storyboard.education?.learningObjectives?.length
    ? storyboard.education.learningObjectives
    : [`${storyboard.title}의 핵심 원리를 자신의 말로 설명할 수 있다.`];
  const keyTerms = storyboard.education?.keyTerms || [];
  const quizBeats = storyboard.beats.filter((b) => b.archetype === "quiz-check" && b.data?.quizOptions?.length);
  const formulaBeats = storyboard.beats.filter((b) => b.archetype === "formula-breakdown" && b.data?.formulaExpression);
  const letters = ["A", "B", "C", "D"];

  const secPr = `<hp:secPr textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY"><hp:margin header="2835" footer="2835" gutter="0" left="5670" right="5670" top="5670" bottom="4800"/></hp:pagePr><hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr><hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr></hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>`;

  let nextTblId = 1001;
  const blocks: string[] = [];

  /* ==================== PAGE 1: STUDENT WORKSHEET ==================== */
  blocks.push(buildParaXml(`${subject} · ${grade}${unit}`, 4, 3, secPr));
  blocks.push(buildParaXml(storyboard.title, 1, 2));

  // Student info header table
  blocks.push(
    buildTableXml(
      nextTblId++,
      [8000, 14000, 8000, 18000],
      [
        [
          { text: "학년 / 반", header: true },
          { text: "        학년        반", paraPr: 4 },
          { text: "이  름", header: true },
          { text: "", paraPr: 4 },
        ],
      ],
      [1900]
    )
  );

  // Learning objectives
  blocks.push(buildParaXml("■ 오늘의 학습 목표", 2, 3));
  objectives.forEach((obj) => {
    blocks.push(buildParaXml(`☐  ${obj}`, 3, 0));
  });

  // Core formulas if any
  if (formulaBeats.length > 0) {
    blocks.push(buildParaXml("■ 핵심 공식 · 개념 식", 2, 3));
    blocks.push(
      buildTableXml(
        nextTblId++,
        [BODY_WIDTH],
        formulaBeats.map((fb) => [
          {
            text: fb.data?.formulaExpression || "",
            charPr: 5,
            paraPr: 4,
            borderFill: 3,
          },
        ]),
        formulaBeats.map(() => 2200)
      )
    );
  }

  // Key terms cloze table (Student fills in the blank term!)
  if (keyTerms.length > 0) {
    blocks.push(buildParaXml("■ 핵심 개념 용어 빈칸 채우기", 2, 3));
    const termRows: TableCellSpec[][] = [
      [
        { text: "번호", header: true },
        { text: "핵심 용어 (직접 쓰기)", header: true },
        { text: "개념 설명", header: true },
      ],
      ...keyTerms.map((kt, idx) => [
        { text: String(idx + 1), paraPr: 4, charPr: 1 },
        { text: "(                                )", paraPr: 4, charPr: 4 },
        { text: kt.definition, paraPr: 0, charPr: 0 },
      ]),
    ];
    blocks.push(
      buildTableXml(
        nextTblId++,
        [4500, 14500, 29000],
        termRows,
        [1850, ...keyTerms.map(() => 2200)]
      )
    );
  }

  // Scene summary note table
  blocks.push(buildParaXml("■ 영상 시청 핵심 정리 노트", 2, 3));
  const noteRows: TableCellSpec[][] = [
    [
      { text: "장면", header: true },
      { text: "핵심 개념", header: true },
      { text: "내가 정리한 핵심 내용", header: true },
    ],
    ...storyboard.beats.map((b, idx) => [
      { text: `#${idx + 1}`, paraPr: 4, charPr: 1 },
      {
        text: b.headline,
        lines: [
          { text: b.chapterTitle, charPr: 4, paraPr: 0 },
          { text: b.headline, charPr: 1, paraPr: 0 },
        ],
      },
      { text: b.subline ? `힌트: ${b.subline}` : "", charPr: 4, paraPr: 0 },
    ]),
  ];
  blocks.push(
    buildTableXml(
      nextTblId++,
      [4500, 17500, 26000],
      noteRows,
      [1850, ...storyboard.beats.map(() => 2600)]
    )
  );

  // Formative Quiz (Student questions)
  if (quizBeats.length > 0) {
    blocks.push(buildParaXml("■ 형성평가 확인 퀴즈", 2, 3));
    quizBeats.forEach((qb, qi) => {
      blocks.push(buildParaXml(`Q${qi + 1}. ${qb.headline}`, 0, 1));
      const opts = qb.data?.quizOptions || [];
      opts.forEach((opt, oi) => {
        blocks.push(buildParaXml(`(${letters[oi]}) ${opt}`, 3, 0));
      });
    });
  }

  blocks.push(
    buildParaXml(storyboard.brandKit?.watermarkText || "Explainer Studio · Edu Edition", 6, 4)
  );

  /* ==================== PAGE 2: TEACHER ANSWER KEY ==================== */
  blocks.push(buildParaXml(`${storyboard.title} (교사용 정답 및 수업 가이드)`, 5, 2));
  blocks.push(
    buildParaXml(
      `교과: ${subject} · 대상: ${grade} · 총 영상 길이: ${storyboard.totalDurationSec.toFixed(1)}초`,
      4,
      4
    )
  );

  if (keyTerms.length > 0) {
    blocks.push(buildParaXml("■ 핵심 용어 정답표", 2, 3));
    const ansTermRows: TableCellSpec[][] = [
      [
        { text: "번호", header: true },
        { text: "정답 용어", header: true },
        { text: "개념 설명", header: true },
      ],
      ...keyTerms.map((kt, idx) => [
        { text: String(idx + 1), paraPr: 4, charPr: 1 },
        { text: kt.term, paraPr: 4, charPr: 6, borderFill: 4 },
        { text: kt.definition, paraPr: 0, charPr: 0 },
      ]),
    ];
    blocks.push(
      buildTableXml(
        nextTblId++,
        [4500, 14500, 29000],
        ansTermRows,
        [1850, ...keyTerms.map(() => 2000)]
      )
    );
  }

  if (quizBeats.length > 0) {
    blocks.push(buildParaXml("■ 형성평가 퀴즈 정답 및 해설", 2, 3));
    const quizAnsRows: TableCellSpec[][] = [
      [
        { text: "문항", header: true },
        { text: "정답", header: true },
        { text: "교사용 해설", header: true },
      ],
      ...quizBeats.map((qb, qi) => {
        const ansIdx = qb.data?.quizAnswerIndex ?? 0;
        const ansOpt = qb.data?.quizOptions?.[ansIdx] || "";
        return [
          { text: `Q${qi + 1}. ${qb.headline}`, charPr: 1 },
          { text: `(${letters[ansIdx]}) ${ansOpt}`, paraPr: 4, charPr: 6, borderFill: 4 },
          { text: qb.data?.quizExplanation || "", charPr: 0 },
        ];
      }),
    ];
    blocks.push(
      buildTableXml(
        nextTblId++,
        [15000, 11000, 22000],
        quizAnsRows,
        [1850, ...quizBeats.map(() => 2300)]
      )
    );
  }

  blocks.push(buildParaXml("■ 장면별 타임스탬프 및 나레이션 대본", 2, 3));
  const scriptRows: TableCellSpec[][] = [
    [
      { text: "시간", header: true },
      { text: "장면", header: true },
      { text: "나레이션 대본", header: true },
    ],
    ...storyboard.beats.map((b) => [
      { text: `${b.startSec.toFixed(1)}s~${b.endSec.toFixed(1)}s`, paraPr: 4, charPr: 4 },
      { text: b.chapterTitle, charPr: 1 },
      { text: b.narration, charPr: 0 },
    ]),
  ];
  blocks.push(
    buildTableXml(
      nextTblId++,
      [7500, 11500, 29000],
      scriptRows,
      [1850, ...storyboard.beats.map(() => 2400)]
    )
  );

  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">
${blocks.join("\n")}
</hs:sec>`;

  const plainPreview = [
    storyboard.title,
    ...objectives.map((o) => `☐ ${o}`),
    ...storyboard.beats.map((b) => `${b.chapterTitle}: ${b.headline}`),
  ].join("\n");

  return { xml, plainPreview };
}

/**
 * Generates a standard KS X 6101 HWPX file as Uint8Array directly in the browser.
 * Note: `mimetype` is stored uncompressed (level 0) as required by OCF/HWPX specification.
 */
export function buildWorksheetHwpxBytes(storyboard: ExplainerStoryboard): Uint8Array {
  const versionXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="0" buildNumber="1" os="1" xmlVersion="1.4" application="ExplainerStudio" appVersion="2.0"/>`;

  const containerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf">
  <ocf:rootfiles>
    <ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/>
  </ocf:rootfiles>
</ocf:container>`;

  const contentHpf = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head">
  <opf:metadata>
    <opf:meta name="generator" content="Explainer Studio Edu Edition"/>
    <opf:meta name="title" content="${escXml(storyboard.title)}"/>
  </opf:metadata>
  <opf:manifest>
    <opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>
    <opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/>
  </opf:manifest>
  <opf:spine>
    <opf:itemref idref="header" linear="no"/>
    <opf:itemref idref="section0" linear="yes"/>
  </opf:spine>
</opf:package>`;

  const headerXml = buildHeaderXml();
  const { xml: sectionXml, plainPreview } = buildSectionXml(storyboard);

  return zipSync({
    mimetype: [strToU8("application/hwp+zip"), { level: 0 }],
    "version.xml": strToU8(versionXml),
    "META-INF/container.xml": strToU8(containerXml),
    "Contents/content.hpf": strToU8(contentHpf),
    "Contents/header.xml": strToU8(headerXml),
    "Contents/section0.xml": strToU8(sectionXml),
    "Preview/PrvText.txt": strToU8(plainPreview),
  });
}

/**
 * Generates a downloadable Blob for the A4 Classroom Worksheet (.hwpx).
 */
export function buildWorksheetHwpxBlob(storyboard: ExplainerStoryboard): Blob {
  const bytes = buildWorksheetHwpxBytes(storyboard);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: "application/hwp+zip" });
}
