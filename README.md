# Explainer Studio · Edu Edition

**수업 주제나 교과서 자료·GitHub 레포만 입력하면 순수 코드 기반(`HTML5 Canvas + Three.js`) 개념 설명 영상과 수업 패키지를 자동 제작하는 AI 웹 스튜디오**

- **라이브 웹 앱**: https://wbmaker2.github.io/explainer-video/
- **렌더링 엔진 기반**: [`doorlessai/explainer-video`](https://github.com/doorlessai/explainer-video) (MIT · 132종 스타일 + `ExplainerStage`)
- **AI 모델**: `gemini-3.5-flash-lite` / `gemini-2.5-flash` (수업 연출·스토리보드·부분 재연출·다국어 번역·커스텀 HTML) + `gemini-3.8-flash-lite-tts` (병렬 3배속 한/영/일 나레이션)

## 주요 기능

- **교육·수업 특화 14종 시각 아키타입**:
  - 기본 9종(`paradox-hook`, `scale-comparison`, `concept-flow`, `split-contrast`, `data-curve`, `orbit-metaphor`, `timeline-chronicle`, `step-cards`, `quote-verdict`)
  - 교육·시각 확장 5종: **수업 형성평가 퀴즈(`quiz-check`)**, **공식·반응식 해부(`formula-breakdown`)**, **세계 지도·경로(`world-map-route`)**, **구성비 도넛 차트(`donut-breakdown`)**, **코드·알고리즘 창(`code-terminal-diff`)**
- **132종 스타일 × 6대 촉각 비주얼 스킨**: `editorial-paper`, `sketch-whiteboard`, `liquid-glass`, `noir-dossier`, `cyber-terminal`, `cosmos-3d` 자동 매핑 (`cinema-fx`, `sketch-fx`, `primitives` 연동)
- **무깜빡(Flicker-Free) 실시간 풀 편집기**: 모든 아키타입 데이터(`items`, `curvePoints`, `quizOptions`, `formulaExpression`, `mapPoints`, `codeLines`, SFX, BGM, 사용자 이미지)를 즉시 편집하고 `postMessage`로 0ms 반영
- **AI 공동 연출 & 자율 치유**:
  - 주제 기반 **AI 스타일 Top 3 추천**, **장면 1개 AI 부분 재연출**, **한/영/일 다국어 번역 & 더빙**
  - **Track B 자율 QA 치유 루프** (iframe JS 런타임 에러 + 전 장면 Readcheck 자동 수집·수정)
- **멀티 소스 자료 인제스트**: 교과서/강의노트(`.txt`/`.md`) 및 **공개 GitHub 레포지토리 URL** 자동 분석 연동
- **교실 발표 & 올인원 수업 패키지 내보내기**:
  - `IndexedDB` 자동 저장 + 다중 프로젝트 보관함 + `.explainer.json` 백업 + Undo/Redo(`Cmd/Ctrl+Z`)
  - 교실 전체화면 발표 모드, 라이브 BGM + 동적 사이드체인 덕킹(-9dB), 문장 단위 자막 청킹(잘림 0건)
  - **수업 올인원 패키지 ZIP**: WebCodecs MP4(WebGL+2D 합성) + 1080p 썸네일 PNG + SRT 자막 + 수업 교안·퀴즈(`.md`) + 챕터 + WAV + 인터랙티브 HTML
  - **로컬 1080p FFmpeg 브릿지** (`npm run dev:server`): Playwright + FFmpeg CRF 18 + `-14 LUFS` 방송용 MP4 렌더링

## 로컬 실행

```bash
# 1. 웹 스튜디오 개발 서버 (http://localhost:5173)
npm --prefix apps/web install
npm run dev

# 2. (선택) 로컬 Playwright + FFmpeg 1080p 렌더 브릿지 (http://localhost:4321)
git clone --depth 1 https://github.com/doorlessai/explainer-video.git vendor/explainer-video
npm --prefix vendor/explainer-video install
npm run dev:server
```
