# Explainer Studio

**주제나 개념만 입력하면 순수 코드 기반(`HTML5 Canvas + Three.js`) 설명 영상을 자동 제작하는 AI 웹 스튜디오**

- **라이브 웹 앱**: https://wbmaker2.github.io/explainer-video/
- **렌더링 엔진 기반**: [`doorlessai/explainer-video`](https://github.com/doorlessai/explainer-video) (MIT · 132종 스타일 + `ExplainerStage`)
- **AI 모델**: `gemini-3.5-flash-lite` (연출·스토리보드·커스텀 HTML) + `gemini-3.8-flash-lite-tts` (한국어/영어 나레이션)

## 주요 기능

- **BYOK (Bring Your Own Key)**: 브라우저 `localStorage`에만 안전하게 Gemini API Key를 저장하고 직접 호출
- **Track A (구조화 Scene-Graph 엔진)**: 9종 시각 아키타입을 132개 스타일 팔레트로 결정적 컴파일 (실시간 편집, API 재호출 \$0)
- **Track B (커스텀 코드 모드)**: `gemini-3.5-flash-lite`가 커스텀 `ExplainerStage` HTML을 직접 작성하고 Readcheck QA로 자가 수정
- **네이티브 듀얼 비율 (`16:9` & `9:16`)**: YouTube 가로형과 Shorts 세로형 실시간 전환 및 Readcheck 텍스트 겹침 자동 검사
- **하이브리드 내보내기**:
  - **브라우저 단독**: WebCodecs H.264 + AAC MP4(폴백 WebM), SRT 자막, 믹싱 WAV, 독립 HTML 씬 즉시 다운로드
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
