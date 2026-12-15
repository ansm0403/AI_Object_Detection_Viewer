# 분석 안내 — 이 저장소를 처음 읽을 때

이 저장소를 **처음 분석하는 사람과 AI**(GitHub에 연결한 웹·앱 Claude, 코드 리뷰어)를 위한 입구다.
무엇을 어떤 순서로 읽을지, 문서마다 얼마나 믿을지, 무엇이 저장소에 없는지를 한곳에 모았다.

- **기준일: 2026-12-05.** 테스트 수, 커밋, 측정값처럼 시간이 지나면 바뀌는 숫자는 여기에 적지 않고, 그 숫자가 있는 원문을 가리킨다.
- 문서 대부분은 영어 본문과 한글 요약이 짝을 이룬다. `<!-- KO ... -->` 주석은 바로 위 영어 본문의 한글 번역이다.
- 링크에서 `Edge_%23N.md`는 `Edge_#N.md` 파일이다(`#`를 링크에 그대로 쓰면 GitHub이 파일 이름을 자른다).

---

## 1. 한 문단 요약

**AI Object Detection Viewer**는 포트폴리오 프로젝트다. 자율주행 공개 데이터셋 **nuScenes-mini**의 실측 3D(LiDAR로 잰 3D 박스와
점구름, 카메라 6대의 사진)를 2D와 3D에서 함께 보고, 그 위에서 네 가지 일을 한다.

- **Review**: 3D 정답 박스를 검수하고 고친다.
- **Evaluate**: 모델 결과를 정답과 대조해 채점한다. 실려 있는 2D 카메라 탐지(YOLOv8n)의 결과와, 밖에서 올린 3D 탐지 결과 파일 둘 다 채점한다.
- **Explore**: 조건으로 프레임을 찾는다.

- **Stream** (F14): 녹화한 주행을 얇은 재생 서버가 원래 찍힌 속도로 보내고, 화면이 받는 대로 3D에 그린다(LiDAR 초당 20번, 점 전부).
  달리는 차의 실시간 데이터가 아니라 **로그 재생**이다.

한 조직의 내부 검수·평가 도구를 **1인용으로 재현**한 것이다. 로그인과 DB는 일부러 두지 않았다. 검수 · 평가 · 탐색의 데이터는
빌드 전에 Python 스크립트로 정적 JSON을 만들어 싣고, 이 셋은 서버 없이 돈다.

**백엔드는 하나뿐이다:** Stream 모드의 재생 서버 `apps/replay_server/`(Java, Spring Boot). 녹화를 다시 보낼 뿐 저장하는 것이
없다(DB, 로그인, 다중 사용자 없음). 공개 데모는 AWS(ECS Fargate, 서울)에 올린 이 서버에 연결한다(동시 3명, 하루 전송량 상한). 서버를 내려 둔 때에는 데모에서 `Stream`을 누르면 그 사정과 시연 영상이 나온다. 올린 절차와 만든 것: [docs/deploy/replay_server_fargate.md](docs/deploy/replay_server_fargate.md).

MVP는 COCO 사진의 2D bbox에서 3D를 *추정*해 보여 주는 뷰어였다. **2026-11-29부터 COCO 모드는 화면에서 숨겼지만**
파서, 추정 로직, 테스트, 샘플 데이터는 저장소에 그대로 있다. 죽은 코드가 아니라 보존한 코드다.

- 라이브 데모: https://aidviewer.ansmoon.dev (앱 안의 `가이드` 버튼이 사용법 페이지 `/guide`를 연다)
- 기술: Next.js, TypeScript, Tailwind CSS, Zustand, Three.js + React Three Fiber + drei, 2D 박스는 SVG 오버레이, Nx 모노레포, Vitest, Vercel

## 2. 먼저 읽을 것 (이 순서로)

| 순서 | 문서 | 얻는 것 |
|---|---|---|
| 1 | [README.md](README.md) | 기능, 평가 결과, 기술 선택의 이유, 한계, 트러블슈팅. 맨 위의 접힌 부분은 2D와 3D 화면이 왜 다르게 보이는지 설명한다 |
| 2 | [CLAUDE.md](CLAUDE.md) | 지켜 온 **불변 규칙 7개**(Immutable Rules)와 문서 체계. 작업 지시(필수조건, Workflow Rules)는 Claude Code 세션용이다 |
| 3 | [.claude/docs/architecture.md](.claude/docs/architecture.md) | **지금의 구조.** 매우 크다. 5장의 읽는 법을 따른다 |
| 4 | [.claude/docs/domain-glossary.md](.claude/docs/domain-glossary.md) | 3D와 AI 데이터 용어(에고 차량, 좌표계, IoU, mAP 등) |

여기까지 읽으면 전체 그림이 나온다. 그 뒤는 3장의 질문별 안내로 필요한 곳만 읽는다.

## 3. 질문별로 어디를 보나

| 궁금한 것 | 볼 곳 |
|---|---|
| 왜 시작했나, 처음 그린 그림 | [docs/PROJECT_DESIGN.md](docs/PROJECT_DESIGN.md)(고치지 않는 원본 기록), README "프로젝트 목적과 계기" |
| 폴더 구조, 무엇이 어디에 있나 | architecture.md "Folder Structure", "Separation of Concerns" + 6장 코드 지도 |
| 데이터 모델, 상태 관리, 데이터 흐름 | architecture.md "Core Data Types", "Zustand Store Schema", "Data Flow" |
| nuScenes 데이터와 좌표 변환 | architecture.md "nuScenes Integration", glossary "Real-3D / Coordinate Terms", [scripts/prep_nuscenes.py](scripts/prep_nuscenes.py) |
| 기능 하나의 지금 구조 | architecture.md의 기능 절(예: "Review (F4) — current"). 각 절 뒤에 한글 요약 "— 현재" 절이 있다 |
| 기능을 왜 그렇게 설계했나, 버린 대안 | [docs/plan-feature/](docs/plan-feature/README.md)의 `F#_*.md`(구현 전에 승인받은 제안. 결과와 다를 수 있다) |
| 계획과 결과가 어떻게 달라졌나 | [.claude/docs/post-mvp-checklist.md](.claude/docs/post-mvp-checklist.md)의 기능 항목 |
| 버그, 경계 사례, 원인과 해결 | [docs/edgecases/](docs/edgecases/) (9장에 기능별로 묶었다) |
| MVP를 만든 과정(Step 1 ~ 11) | [.claude/docs/mvp-checklist.md](.claude/docs/mvp-checklist.md) (🔒 동결된 기록) |
| 평가 숫자와 그 조건 | [docs/readme/EVALUATION_RESULTS.md](docs/readme/EVALUATION_RESULTS.md)(전체. README "카메라 탐지 평가 결과 (요약)"은 요약), [docs/evaluation/](docs/evaluation/) |
| 성능 | architecture.md "R3F Performance Rules", [docs/perf/](docs/perf/), [Edge_F#6.5.md](docs/edgecases/Edge_F%236.5.md) |
| 테스트를 무엇까지 하나 | CLAUDE.md "Testing Policy", architecture.md "Testing Boundaries" |
| 앞으로의 방향, 왜 이 방향인가 | post-mvp-checklist.md "Roadmap — F3+ direction", [HANDOFF.md](docs/plan-feature/HANDOFF.md) 3장 "방향이 정해진 과정" |
| 지금 어디까지 왔나, 다음 할 일 | HANDOFF.md 1장 "현재 상태" |

## 4. 문서의 성격 — 무엇을 얼마나 믿나

| 성격 | 문서 | 읽는 법 |
|---|---|---|
| **지금의 사실** | README.md(와 그 자세한 장을 옮겨 둔 [docs/readme/](docs/readme/FEATURES.md)의 두 문서), architecture.md, domain-glossary.md, CLAUDE.md, [AGENTS.md](AGENTS.md) | 지금 코드와 맞춘다. 기능이 끝날 때마다 고친다. AGENTS.md는 `AGENTS.md`를 읽는 에이전트(예: Codex)를 위한 CLAUDE.md의 사본이다. 원본은 CLAUDE.md다 |
| **진행 기록** | post-mvp-checklist.md, docs/edgecases/ | 기능마다 쌓인다. 그때의 숫자(테스트 수 등)는 당시 값이다 |
| **당시의 기록 (고치지 않는다)** | PROJECT_DESIGN.md, mvp-checklist.md(🔒), `docs/plan-feature/F#_*.md` | 결과와 다른 곳이 있어도 일부러 고치지 않는다. 달라진 점은 체크리스트에 있다 |
| **대화 원문 (결정이 아니다)** | [docs/plan-feature/candidates_2026-11-30.md](docs/plan-feature/candidates_2026-11-30.md) | 다음 기능 후보를 두고 나눈 대화. 사용자가 정한 것이 없다 |
| **세션 사이의 인수인계** | HANDOFF.md | Claude Code 세션이 다음 세션에 넘기는 글. 세션 기록이 계속 쌓인다 |

**문서끼리 다를 때:** 지금의 동작은 코드와 architecture.md가 기준이다. 처음 의도는 PROJECT_DESIGN.md가 기준이다.

## 5. 큰 문서를 읽는 법

아래는 2026-12-05 기준의 대략적인 크기다. 한 번에 다 넣으면 분석 용량이 금방 찬다.

| 문서 | 크기 | 읽는 법 |
|---|---|---|
| architecture.md | 약 3,500줄 | 앞부분 "Folder Structure" ~ "3D Viewer Component Contract"가 바탕이다. 그 뒤는 기능마다 영어 "— current" 절과 한글 "— 현재" 절이 짝을 이룬다. **한글 절만 읽어도 기능별 구조를 잡을 수 있다.** 끝부분에 "Separation of Concerns", "nuScenes Integration", "Testing Boundaries"가 있다 |
| post-mvp-checklist.md | 약 4,100줄 | 기능마다 영어 항목과 한글 요약이 짝이다. 맨 끝에 "Roadmap"이 있다 |
| HANDOFF.md | 약 2,350줄 | 분석 목적이면 **3장 "방향이 정해진 과정"과 7장 "확인된 사실 모음"** 만 읽는다(7장은 2026-11-25 기준이라 그 뒤 바뀐 것이 있다). 1장(현재 상태), 4장(기능별 인수인계), 9장(세션 기록)은 작업용이라 길다 |
| `src/app/page.tsx` | 약 155KB | 모든 컴포넌트를 잇는 한 곳이라 크다. architecture.md "Folder Structure"의 `page.tsx` 설명을 먼저 읽는다 |
| `docs/plan-feature/assets/` | 이미지 수천 장 | 시안, 단계별 캡처, 확인 스크립트. 분석에 넣지 않는다. 볼 때는 각 폴더의 `compare.html`이나 `README.md` |
| `public/sample-data/nuscenes/` | 장면마다 수 MB | 데이터의 모양만 볼 때는 장면 하나의 `frames.json`과 목차 `scenes.json`이면 된다 |

## 6. 코드 지도

화면 앱은 하나다: `apps/ai_detection_viewer_client/` (Next.js). 루트는 Nx 모노레포 설정이다. F14부터 그 옆에 재생 서버
`apps/replay_server/`(Java, Gradle. Nx에 묶이지 않는다)가 있다 — 아래 표의 끝.

| 위치 | 하는 일 |
|---|---|
| `src/lib/` | **순수 로직.** React와 Zustand 밖에 둔다(불변 규칙 3). 파싱, 좌표 변환, 채점, 검수, 검색이 모두 여기 있다. 단위 테스트 대부분이 여기에 있다 |
| `src/store/` | Zustand 상태. `selectedObjectId` 하나가 선택의 유일한 기준이다(불변 규칙 2) |
| `src/components/` | 화면. 계산 로직은 `lib/`에 두고, 여기서는 그 결과를 그리고 입력을 받는다 |
| `src/app/page.tsx` | 데이터를 불러와 모든 패널을 잇는 연결 지점 |
| `src/app/guide/` | 공개 사용법 페이지 `/guide` |
| `src/lib/replay/`, `src/components/replay/` | F14 Stream 모드: 받는 쪽의 순수 로직(메시지 풀기, 점 변환, 버퍼 풀, 밀릴 때 버리기, 다시 연결)과 Web Worker · 화면. `public/demo/stream.webm`은 서버에 닿지 못할 때 보여 주는 시연 영상 |
| `tests/integration/` | 2D ↔ 3D 선택 동기화 같은 모듈 사이의 계약 테스트 |
| `public/sample-data/` | COCO 샘플(`sample.json`과 사진 10장)과 `nuscenes/`(준비 스크립트가 만든 정적 JSON, 사진, 점구름). `nuscenes/sample-results/`의 3D 결과 파일은 모델의 출력이 아니라 정답을 일부러 흔들어 만든 연습용이다 |
| `scripts/` (루트) | 빌드 전에 한 번 돌리는 Python: `prep_nuscenes.py`(nuScenes 데이터 준비), `predict_nuscenes.py`(nuScenes 사진에 YOLOv8n 예측), `generate_predictions.py`(COCO 샘플의 예측, MVP Step 11), `make_sample_results.py`(연습용 3D 결과 파일). `scripts/guide/`는 사용법 페이지의 캡처 스크립트다. `prep_replay.py`는 F14의 녹화 묶음을 만든다 |
| `proto/` (루트) | F14: 재생 서버와 화면이 주고받는 메시지의 약속(Protobuf). Java 코드는 Gradle이, TypeScript 코드는 `npm run proto`가 여기서 만든다(`src/lib/replay/gen/`) |
| `apps/replay_server/` | F14: 재생 서버(Spring Boot). 구조와 돌리는 법은 그 폴더의 [README](apps/replay_server/README.md) |

`src/lib/`의 폴더별 책임은 architecture.md "Folder Structure"에 한 줄씩 있다(`cameras`, `coco`, `detection3d`, `editing`,
`evaluation`, `geometry`, `nuscenes`, `review`, `sampling`, `search`, `selectors`, `tracks` 등).

실행 방법은 README "실행 방법"을 본다. 테스트는 Vitest이고, 테스트 파일은 대상 모듈 옆에 있다(`parser.ts` → `parser.test.ts`).

## 7. 저장소에 없는 것

문서가 아래 경로를 가리켜도 GitHub에는 없다. 없는 것을 있다고 짐작하지 않도록 적어 둔다.

| 없는 것 | 무엇이었나 | 대신 볼 곳 |
|---|---|---|
| `docs/etc/` | 이력서·포트폴리오 검증 자료, 블로그 초안, 개인 메모(`.gitignore`) | 없다 |
| `docs/learning/` | 개인 학습 노트, 학습용 사용법 페이지 `docs/learning/usage/`(`.gitignore`) | 공개 사용법은 앱의 `/guide`(`src/app/guide/`) |
| `docs/etc/NEW_UI.md` | Step 9.5에서 넣고 뺀 UI 기능의 긴 메모. mvp-checklist.md 434, 495번째 줄이 가리킨다 | mvp-checklist.md "Step 9.5 — UI Density & Polish"(채택한 단계 + "Excluded from Step 9.5") |
| `docs/etc/blog-svg-paint-order-and-click-priority.md` | 겹친 2D 박스의 클릭 순서에 관한 글. mvp-checklist.md 310번째 줄이 가리킨다 | 같은 주제의 공개 글: [velog](https://velog.io/@tkdans312/Making-two-views-different-in-the-same-direction-2D-3D-click-consistency) ([Edge_#7.md](docs/edgecases/Edge_%237.md)에도 링크가 있다) |
| `docs/learning/REAL_3D_DATASET_STUDY.md` | nuScenes를 고르기 전의 학습 노트 | post-mvp-checklist.md "F2" 항목(결정과 이유) |
| nuScenes-mini 원본 | 준비 스크립트의 입력. 저장소 밖에 둔다 | 가공한 결과는 `public/sample-data/nuscenes/`에 있다 |
| F10 확인용 3D 탐지 결과 파일 | 채점 확인에 쓴 외부 모델의 결과 파일(가장 큰 것이 약 225MB) | 그래서 `docs/plan-feature/assets/F10/checks/`의 스크립트는 그대로 돌릴 수 없다 |
| F14의 녹화 묶음 | `scripts/prep_replay.py`가 nuScenes-mini 원본에서 만드는 재생 서버의 입력(장면마다 약 93MB) | 그래서 `docs/plan-feature/assets/F14/checks/`의 `a.mts`, `a_edge.mts`는 그대로 돌릴 수 없다. 서버의 JUnit 테스트(`./gradlew test`)는 스스로 만든 작은 묶음을 써서 원본 없이 돈다 |
| `docs/perf/lighthouse/2026-11-30/` | Lighthouse 측정 원본. HANDOFF.md가 가리킨다 | 커밋하지 않았다. 앞선 측정은 [docs/perf/lighthouse/2026-10-26/](docs/perf/lighthouse/2026-10-26/) |

mvp-checklist.md는 동결된 기록이라 위의 끊긴 링크를 고치지 않고 여기서 안내한다.

## 8. 분석할 때 주의할 점

- **3D의 출처가 둘이다.** nuScenes는 LiDAR로 *잰* 3D이고 `Measured` 배지가 붙는다. COCO는 2D bbox에서 *추정한* 3D다(불변 규칙 6, 7). 섞어 말하지 않는다.
- **1인용, 백엔드 없음, 브라우저에만 저장**은 빠뜨린 것이 아니라 정한 범위다. README 첫머리와 "현 프로젝트의 한계점"에 적혀 있다.
- **평가 숫자는 조건이 붙은 관찰이다.** nuScenes-mini 10개 장면에서, 정해진 모델 점수와 겹침(IoU) 기준으로 낸 값이다. [docs/readme/EVALUATION_RESULTS.md](docs/readme/EVALUATION_RESULTS.md)의 "조건"과 "한계" 절을 같이 읽는다.
- **설계 문서와 실제 결과가 다른 것은 의도된 것이다.** 설계 문서는 고치지 않고, 달라진 점은 체크리스트에 적는다.
- `docs/plan-feature/assets/*/checks/`의 확인 스크립트는 배포용 빌드를 띄운 브라우저(Playwright)로 화면을 직접 확인한다. Vitest 단위 테스트와는 별개다.

## 9. 전체 링크 모음

### 바탕 문서

- [README.md](README.md) · [CLAUDE.md](CLAUDE.md) · [docs/PROJECT_DESIGN.md](docs/PROJECT_DESIGN.md)
- [docs/readme/FEATURES.md](docs/readme/FEATURES.md) (기능 전체) · [docs/readme/EVALUATION_RESULTS.md](docs/readme/EVALUATION_RESULTS.md) (카메라 탐지 평가의 조건, 숫자, 한계) — README에 있던 긴 장을 옮긴 것. 같은 폴더의 `screen-*.webp`는 README와 이 문서의 화면 그림
- [.claude/docs/architecture.md](.claude/docs/architecture.md) · [.claude/docs/domain-glossary.md](.claude/docs/domain-glossary.md)
- [docs/architecture/aid-architecture.svg](docs/architecture/aid-architecture.svg) (구조를 한 장에 그린 그림, 상세) · [docs/architecture/aid-architecture-simple.svg](docs/architecture/aid-architecture-simple.svg) (같은 구조를 상자 절반으로 줄인 그림. 먼저 보이고 누르면 상세 그림을 여는 쓰임) — 기준일이 그림 안에 있다. 둘 다 [scripts/architecture/generate.mjs](scripts/architecture/generate.mjs)가 만든다
- [.claude/docs/mvp-checklist.md](.claude/docs/mvp-checklist.md) (🔒) · [.claude/docs/post-mvp-checklist.md](.claude/docs/post-mvp-checklist.md)
- [docs/plan-feature/README.md](docs/plan-feature/README.md) (설계 문서 목록과 상태) · [docs/plan-feature/HANDOFF.md](docs/plan-feature/HANDOFF.md)

### MVP (Step 1 ~ 11) — 경계 사례

진행 기록은 모두 mvp-checklist.md의 각 Step 절에 있다. Step 10(README와 배포)과 Step 11(예측 데이터)은 경계 사례 문서가 없다.

| Step | 경계 사례 |
|---|---|
| 1 COCO 파싱 | [Edge_#1.md](docs/edgecases/Edge_%231.md) |
| 2 2D 뷰어 | [Edge_#2.md](docs/edgecases/Edge_%232.md) |
| 3 Zustand 스토어 | [Edge_#3.md](docs/edgecases/Edge_%233.md) |
| 4 3D 장면 | [Edge_#4.md](docs/edgecases/Edge_%234.md) |
| 5 2D ↔ 3D 선택 동기화 | [Edge_#5.md](docs/edgecases/Edge_%235.md) |
| 6 객체 목록 | [Edge_#6.md](docs/edgecases/Edge_%236.md) |
| 7 필터 | [Edge_#7.md](docs/edgecases/Edge_%237.md) |
| 8 타임라인 | [Edge_#8.md](docs/edgecases/Edge_%238.md) |
| 9 UI 정리 | [Edge_#9.md](docs/edgecases/Edge_%239.md) |
| 9.5 UI 밀도와 마감 | [Edge_#9.5.md](docs/edgecases/Edge_%239.5.md) |

### MVP 이후 기능 — 설계, 결과, 구조, 경계 사례

"결과"는 post-mvp-checklist.md의 항목이고, "구조"는 architecture.md의 절 이름이다. 둘 다 영어 절과 한글 요약 절이 짝으로 있다.

| 기능 | 설계 문서 | 결과 (체크리스트 항목) | 구조 (architecture 절) | 경계 사례 |
|---|---|---|---|---|
| F1 시각적 임팩트 | — | "F1 — Visual Impact Pass" | — | [Edge_F#1.md](docs/edgecases/Edge_F%231.md) |
| F2 nuScenes 실측 3D | — | "F2 — nuScenes Real-3D Integration", "F2-D", "F2-E" | "nuScenes Integration" | [Edge_F#2.md](docs/edgecases/Edge_F%232.md) |
| F3 스크롤 없는 작업 화면 | [F3](docs/plan-feature/F3_workspace_layout.md) | "F3 — No-scroll Workspace Layout" | "Layout (F3 workspace)" | [Edge_F#3.md](docs/edgecases/Edge_F%233.md) |
| F4 3D 박스 검수 | [F4](docs/plan-feature/F4_box_review.md) | "F4 — 3D Box Review" | "Review (F4)" | [Edge_F#4.md](docs/edgecases/Edge_F%234.md) |
| F5 카메라 탐지 평가 | [F5](docs/plan-feature/F5_camera_detection_eval.md) | "F5 — Camera Detection Evaluation" | "Evaluation (F5)" | [Edge_F#5.md](docs/edgecases/Edge_F%235.md) |
| F6 카메라 6대 | [F6](docs/plan-feature/F6_six_cameras.md) | "F6 — Six Cameras" | "Six Cameras (F6)" | [Edge_F#6.md](docs/edgecases/Edge_F%236.md) |
| F6.5 three.js 상시 비용 (성능 수정) | — | "F6.5 — three.js idle cost" | "R3F Performance Rules" | [Edge_F#6.5.md](docs/edgecases/Edge_F%236.5.md), 측정: [docs/perf/idle-cost/](docs/perf/idle-cost/README.md) |
| F7 장면 탐색 | [F7](docs/plan-feature/F7_scene_exploration.md) | "F7 — Scene Exploration" | "Scenes, Chunked Loading and Search (F7)" | [Edge_F#7.md](docs/edgecases/Edge_F%237.md) |
| F7.5 믿을 수 있는 평가 | [F7.5](docs/plan-feature/F7.5_trustworthy_evaluation.md) | "F7.5 — Evaluation you can trust" | "Trustworthy Evaluation (F7.5)" | [Edge_F#7.5.md](docs/edgecases/Edge_F%237.5.md) |
| F8 위에서 본 화면에서 박스 수정 | [F8](docs/plan-feature/F8_bev_box_edit.md) | "F8 — Editing a 3D box in the top view" | "Box Editing (F8)" | [Edge_F#8.md](docs/edgecases/Edge_F%238.md) |
| COCO 모드 숨김 (화면 정리) | — | "COCO mode hidden" | "COCO mode hidden" | — |
| 사용법에서 찾은 것 고치기 1 | — | "Usage findings fixed — the nine that came first" | "Records in and out" | [Edge_usage-fixes.md](docs/edgecases/Edge_usage-fixes.md) |
| 사용법에서 찾은 것 고치기 2 | — | "Usage findings fixed — second round" | "Wording as data, Escape, Reset view" | [Edge_usage-fixes-2.md](docs/edgecases/Edge_usage-fixes-2.md) |
| F9 궤적 보기 | [F9](docs/plan-feature/F9_trajectory_view.md) | "F9 — Trajectory view" | "Trajectory view (F9, 2026-11-30)" | [Edge_F#9.md](docs/edgecases/Edge_F%239.md) |
| F10 3D 탐지 결과 올리기와 채점 | [F10](docs/plan-feature/F10_3d_detection_results.md) | "F10 — 3D detection results" | "3D detection results (F10)" | [Edge_F#10.md](docs/edgecases/Edge_F%2310.md) |
| 사용법에서 찾은 것 고치기 3 | — | "Usage findings fixed — third round" | "The short panel, the car's marker, moments" | [Edge_usage-fixes-3.md](docs/edgecases/Edge_usage-fixes-3.md) |
| F11 옆 / 앞 편집 화면 | [F11](docs/plan-feature/F11_side_front_editor.md) | "F11 — Side and front views" | "Side and front views (F11, 2026-12-02)" | [Edge_F#11.md](docs/edgecases/Edge_F%2311.md) |
| 사용법에서 찾은 것 고치기 4 | — | "Usage findings fixed — fourth round" | "Box editing, fourth round of usage fixes" | [Edge_usage-fixes-4.md](docs/edgecases/Edge_usage-fixes-4.md) |
| F12 한/영 전환 | [F12](docs/plan-feature/F12_korean_sentences.md) | "F12 — The language button" | "The language of the sentences (F12, …)" | [Edge_F#12.md](docs/edgecases/Edge_F%2312.md) |
| F13 사용법 공개판 `/guide` | [F13](docs/plan-feature/F13_usage_guide.md) | "F13 — The usage guide" | "The usage guide (F13, 2026-12-04)" | [Edge_F#13.md](docs/edgecases/Edge_F%2313.md) |
| F14 스트리밍 재생 `Stream` | [F14](docs/plan-feature/F14_streaming_replay.md) | "F14 — Streaming replay" (단계별 결과는 [assets/F14/](docs/plan-feature/assets/F14/README.md)) | "Streaming replay (F14, 2026-12-08)" (서버는 [apps/replay_server/README.md](apps/replay_server/README.md)) | [Edge_F#14.md](docs/edgecases/Edge_F%2314.md) |
| F14 후속: 검수 ↔ 스트리밍에서 순간 이어 가기 | [설계](docs/plan-feature/F14_followup_moment_bridge.md) | "F14 follow-up — The moment bridge" (화면과 확인 결과는 [assets/F14/](docs/plan-feature/assets/F14/README.md)의 `2026-12-08_bridge`) | "Streaming replay (F14, 2026-12-08)" 안의 "The moment bridge" | [Edge_F#14.md](docs/edgecases/Edge_F%2314.md) Case 13 |

설계 문서가 "—"인 것은 작은 변경이라 대화에서 짧은 계획으로 승인받은 것들이다(이유는 [docs/plan-feature/README.md](docs/plan-feature/README.md)의 목록에 있다).
시안과 캡처는 `docs/plan-feature/assets/<기능>/`에 있다.

### 측정과 평가 자료

- [docs/perf/idle-cost/](docs/perf/idle-cost/README.md) — 가만히 둔 3D 화면의 비용 측정 스크립트와 전후 결과(F6.5 재현)
- [docs/perf/lighthouse/2026-10-26/](docs/perf/lighthouse/2026-10-26/) — Lighthouse 측정 원본(2026-10-26 측정)
- [docs/evaluation/](docs/evaluation/) — 헛짚음 표본 검수의 내보낸 결과(F7.5)

### Claude Code 작업 도구

이 프로젝트를 만든 Claude Code 세션이 쓰는 명령과 절차다. 분석에는 필요 없지만, 일하는 방식을 보여 준다.

- [.claude/commands/plan-feature.md](.claude/commands/plan-feature.md) — 기능 세션 시작(인수인계를 읽고 설계 문서를 쓴다)
- [.claude/commands/review-step.md](.claude/commands/review-step.md)
- [.claude/skills/edgecase-review/SKILL.md](.claude/skills/edgecase-review/SKILL.md) · [.claude/skills/step-complete/SKILL.md](.claude/skills/step-complete/SKILL.md)
- [.agents/skills/](.agents/skills/) — 같은 두 스킬을 `AGENTS.md`를 읽는 에이전트용으로 옮긴 것

---

## 이 문서를 고칠 때

- 문서가 새로 생기거나 없어지면 **7장(저장소에 없는 것)과 9장(링크 모음)** 을 고친다. 기능이 끝나면 9장의 표에 한 줄을 더한다.
- 바뀌는 숫자는 넣지 않는다. 5장의 크기만 예외로, 기준일과 함께 적는다.
- 고친 뒤에는 이 문서의 링크가 모두 저장소에 있는 파일을 가리키는지 확인한다.
