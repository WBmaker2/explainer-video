import type { ExplainerStoryboard } from "./sceneSchema";

export const SAMPLE_STORYBOARDS: Record<string, ExplainerStoryboard> = {
  quantum: {
    title: "양자 얽힘: 우주 반대편이 동시에 바뀌는 이유",
    lang: "ko",
    styleId: "kurzgesagt-cosmos",
    aspect: "16:9",
    totalDurationSec: 26,
    bgm: "editorial_pulse",
    beats: [
      {
        id: "beat-1",
        startSec: 0,
        endSec: 4.5,
        chapterTitle: "01 · 빛보다 빠른 연결?",
        archetype: "paradox-hook",
        headline: "100억 광년, 지연 시간 0초",
        subline: "아인슈타인도 '유령 같은 원격 작용'이라 부른 양자 얽힘",
        narration: "우주 반대편에 떨어진 두 입자가 빛보다 빠르게 서로의 상태를 안다면 믿으시겠나요?",
        sfx: [
          { offsetSec: 0.25, type: "sub_drop" },
          { offsetSec: 1.9, type: "chime" },
        ],
        data: {
          metricPrimary: "0.000s",
          metricSecondary: "거리와 무관한 즉각적 상관관계",
          badgeText: "QUANTUM PARADOX",
        },
      },
      {
        id: "beat-2",
        startSec: 4.5,
        endSec: 9.5,
        chapterTitle: "02 · 중첩에서 얽힘으로",
        archetype: "orbit-metaphor",
        headline: "하나의 파동으로 묶인 쌍둥이",
        subline: "관측 전까지 두 입자는 독립된 개체가 아닌 하나의 확률 구름입니다",
        narration: "특수 결정을 통과한 두 광자는 분리되어도 하나의 양자 상태를 공유하는 얽힘 쌍이 됩니다.",
        sfx: [
          { offsetSec: 0.2, type: "whoosh" },
          { offsetSec: 2.1, type: "pop" },
        ],
        data: {
          metricPrimary: "|Ψ⟩",
          items: [
            { label: "광자 A (스핀 미정)", detail: "50% ↑ / 50% ↓", highlight: true },
            { label: "광자 B (스핀 미정)", detail: "항상 반대 상태", highlight: true },
            { label: "공유 파동함수", detail: "거리와 무관하게 유지" },
          ],
        },
      },
      {
        id: "beat-3",
        startSec: 9.5,
        endSec: 15.0,
        chapterTitle: "03 · 관측의 순간",
        archetype: "concept-flow",
        headline: "A를 보는 순간, B가 결정된다",
        subline: "측정 전 숨겨진 답이 있던 게 아니라, 관측이 현실을 확정합니다",
        narration: "지구에서 입자 A의 스핀을 위쪽으로 관측하는 바로 그 순간, 안드로메다의 입자 B는 아래쪽으로 확정됩니다.",
        sfx: [
          { offsetSec: 0.3, type: "whoosh" },
          { offsetSec: 2.4, type: "radar_ping" },
          { offsetSec: 3.8, type: "stamp" },
        ],
        data: {
          items: [
            { label: "얽힘 생성", detail: "공유 상태 생성" },
            { label: "초장거리 분리", detail: "빛도 수년 걸리는 거리" },
            { label: "A 측정 (↑)", detail: "확률 붕괴 발생", highlight: true },
            { label: "B 즉시 확정 (↓)", detail: "100% 반상관 결과", highlight: true },
          ],
        },
      },
      {
        id: "beat-4",
        startSec: 15.0,
        endSec: 20.5,
        chapterTitle: "04 · 초광속 통신은 불가능?",
        archetype: "split-contrast",
        headline: "상관관계 ≠ 정보 전달",
        subline: "결과가 무작위라 상대방과 비교하기 전엔 메시지를 읽을 수 없습니다",
        narration: "하지만 아인슈타인의 광속 제한은 깨지지 않습니다. 측정 결과가 완전한 무작위여서 고전 통신 없이는 정보를 보낼 수 없기 때문입니다.",
        sfx: [
          { offsetSec: 0.25, type: "whoosh" },
          { offsetSec: 2.2, type: "marker" },
        ],
        data: {
          leftTitle: "우리가 착각하는 것",
          rightTitle: "실제 양자 물리",
          leftPoints: ["A를 조작해 B로 신호 전송", "빛보다 빠른 인터넷 가능", "숨겨진 고전적 암호표 존재"],
          rightPoints: ["측정 결과는 순수 무작위", "고전 채널 대조로만 확인", "도청 불가능한 양자 암호 핵심"],
        },
      },
      {
        id: "beat-5",
        startSec: 20.5,
        endSec: 26.0,
        chapterTitle: "05 · 미래 기술의 엔진",
        archetype: "quote-verdict",
        headline: "양자 컴퓨터와 절대 보안의 열쇠",
        subline: "얽힘은 우주의 오류가 아니라, 차세대 연산을 여는 물리 법칙입니다",
        narration: "오늘날 양자 얽힘은 양자 컴퓨터의 병렬 연산과 해킹 불가능한 양자 인터넷을 만드는 핵심 엔진으로 쓰이고 있습니다.",
        sfx: [
          { offsetSec: 0.2, type: "riser" },
          { offsetSec: 2.3, type: "stamp" },
        ],
        data: {
          badgeText: "2022 노벨 물리학상 입증",
          metricPrimary: "QUANTUM ERA",
        },
      },
    ],
  },
  compound: {
    title: "복리의 마법: 왜 마지막 10년이 전부일까?",
    lang: "ko",
    styleId: "wealth-scale-skyscraper",
    aspect: "16:9",
    totalDurationSec: 22,
    bgm: "finance_drive",
    beats: [
      {
        id: "beat-1",
        startSec: 0,
        endSec: 4.2,
        chapterTitle: "01 · 충격적인 비율",
        archetype: "paradox-hook",
        headline: "버핏 자산의 99%는 50세 이후",
        subline: "뛰어난 수익률보다 강력했던 단 하나의 무기는 '시간'이었습니다",
        narration: "워런 버핏의 천문학적인 자산 중 무려 99퍼센트가 쉰 살 이후에 만들어졌다는 사실, 알고 계셨나요?",
        sfx: [
          { offsetSec: 0.2, type: "sub_drop" },
          { offsetSec: 1.8, type: "stamp" },
        ],
        data: {
          metricPrimary: "99%",
          metricSecondary: "50세 이후 형성된 누적 복리 효과",
          badgeText: "COMPOUNDING",
        },
      },
      {
        id: "beat-2",
        startSec: 4.2,
        endSec: 9.8,
        chapterTitle: "02 · 단리 vs 복리 곡선",
        archetype: "data-curve",
        headline: "임계점을 넘는 순간 폭발한다",
        subline: "초반 10년은 지루할 만큼 완만하지만, 20년 뒤 기울기가 수직 상승합니다",
        narration: "연 10퍼센트 복리는 처음 10년 동안은 눈에 띄지 않지만, 이자가 이자를 낳기 시작하면 그래프는 절벽처럼 치솟습니다.",
        sfx: [
          { offsetSec: 0.25, type: "whoosh" },
          { offsetSec: 2.8, type: "marker" },
        ],
        data: {
          metricPrimary: "17.4x",
          metricSecondary: "30년 누적 성장 배수 (연 10%)",
          curvePoints: [10, 11, 13, 16, 20, 26, 35, 48, 67, 96, 135, 174],
        },
      },
      {
        id: "beat-3",
        startSec: 9.8,
        endSec: 16.0,
        chapterTitle: "03 · 시작 시점의 스케일 차이",
        archetype: "scale-comparison",
        headline: "10년 일찍 시작하면 결과는 2.6배",
        subline: "같은 금액을 투자해도 복리가 굴러가는 기간이 격차를 결정합니다",
        narration: "매달 같은 돈을 넣더라도 스물다섯에 시작한 사람과 서른다섯에 시작한 사람의 은퇴 자산은 두 배 반 넘게 벌어집니다.",
        sfx: [
          { offsetSec: 0.3, type: "whoosh" },
          { offsetSec: 1.6, type: "pop" },
          { offsetSec: 3.1, type: "pop" },
        ],
        data: {
          items: [
            { label: "45세 시작 (20년)", value: 23, detail: "2.3억 원" },
            { label: "35세 시작 (30년)", value: 68, detail: "6.8억 원" },
            { label: "25세 시작 (40년)", value: 189, detail: "18.9억 원", highlight: true },
          ],
        },
      },
      {
        id: "beat-4",
        startSec: 16.0,
        endSec: 22.0,
        chapterTitle: "04 · 단 하나의 원칙",
        archetype: "quote-verdict",
        headline: "복리의 첫 번째 규칙: 절대 끊지 마라",
        subline: "가장 큰 수익은 타이밍을 맞추는 것이 아니라 시장에 머무는 시간에서 나옵니다",
        narration: "복리의 진짜 비밀은 대박 종목이 아닙니다. 눈덩이가 굴러갈 충분한 언덕, 바로 시간을 주는 것입니다.",
        sfx: [
          { offsetSec: 0.2, type: "riser" },
          { offsetSec: 2.4, type: "stamp" },
        ],
        data: {
          badgeText: "TIME IN THE MARKET",
          metricPrimary: "STAY COMPOUNDING",
        },
      },
    ],
  },
};

export const EXAMPLE_PROMPTS_KO = [
  {
    label: "트랜스포머 어텐션",
    topic: "LLM의 트랜스포머 어텐션(Attention) 메커니즘이 문맥을 이해하는 원리",
    styleId: "llm-transformer-3d",
  },
  {
    label: "양자 얽힘",
    topic: "양자 얽힘은 왜 빛보다 빠르게 연결되는 것처럼 보일까?",
    styleId: "kurzgesagt-cosmos",
  },
  {
    label: "복리의 마법",
    topic: "복리 효과가 초반엔 지루하다가 마지막 10년에 폭발하는 수학적 이유",
    styleId: "wealth-scale-skyscraper",
  },
  {
    label: "HTTP/3 QUIC",
    topic: "HTTP/3가 TCP를 버리고 UDP 기반 QUIC을 선택한 이유와 속도 개선 원리",
    styleId: "system-arch-iso",
  },
  {
    label: "도파민 보상 회로",
    topic: "쇼츠와 숏폼 알고리즘이 뇌의 도파민 보상 회로를 자극하는 방식",
    styleId: "dopamine-brain-spike",
  },
  {
    label: "해저 케이블",
    topic: "전 세계 인터넷 트래픽의 99%가 위성이 아니라 해저 광케이블로 흐르는 이유",
    styleId: "vox-halftone",
  },
];
