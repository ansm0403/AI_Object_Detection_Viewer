# F13 — 사용법 공개판: 시안과 확인

- `compare.html` — 만들기 전의 시안을 실제 크기로 넘겨 본다(← →). 버튼 자리 9장, /guide 시안 5장, 지금의 학습용 페이지 1장.
- `2026-12-04_mockup/` — 시안 그림(JPEG, 품질 85), `guide_mock.html`(/guide 시안. 직접 열어 스크롤해 볼 수 있다), `marks.js`(그림 위 번호의 자리), `mock.txt`(잰 기록).
- `checks/mock.js` — 시안을 찍고 버튼 자리를 재는 스크립트. 실제 앱(배포용 빌드)에 버튼을 끼워 넣을 뿐 소스는 바꾸지 않는다.
  브라우저 컨텍스트의 `locale`을 정해서 띄운다(`ko-KR`, 그리고 영어 확인은 `en-US`).

```bash
# 저장소 루트에서. 3100번에 배포용 빌드를 띄운 뒤(HANDOFF 8장)
node docs/plan-feature/assets/F13/checks/mock.js "$(pwd)" "$(pwd)/docs/plan-feature/assets/F13/2026-12-04_mockup"
```

스크립트는 PNG로 찍는다. 저장소에는 JPEG로 바꿔 넣었다(Python Pillow, 품질 85). 다시 찍으면 `guide_mock.html`의 그림 경로(`shot_cells.jpg`, `shot_units.jpg`)에 맞춰 다시 바꾼다.

## 만든 뒤의 확인 (2026-12-04)

- `compare.html` 뒤쪽 — 단계 A · B · C에서 만든 `/guide`와 앱의 `?`를 찍은 화면(1536 · 1280 · 1024 · 390px).
- `2026-12-04_stepA/`, `stepB/`, `stepC/` — 그 화면과 `a.txt`(그 단계의 `checks/a.js` 결과). 마지막 결과는 `stepC/a.txt`(68 / 68).
- `2026-12-04_edge/` — `checks/edge.js`의 결과 `edge.txt`(20 / 20)와 1024px의 3D 결과 맨 위 줄.
- `2026-12-04_result/` — 전체 회귀 요약. `regression_summary_1st.txt`는 `?` 때문에 맨 위 줄이 꺾인 것을 찾은 첫 회,
  `regression_summary.txt`는 진행 막대를 40px로 줄인 뒤의 회(Edge_F#13 Case 6), 2,408 / 3). `rerun_timing.txt`는 그 회의 타이밍 실패 셋을 혼자 다시 돌린 결과(모두 통과).
- `checks/a.js` — `/guide` 페이지 확인: 그림이 모두 뜨는지, 그림의 번호마다 "보이는 것"의 줄이 있는지, 주의 문구 12가지, 가로 스크롤,
  목차, 기준 날짜, 저장하는 것이 없는지.
- `checks/edge.js` — 경계: 폭 다섯 × 화면 상태 일곱에서 맨 위 줄의 줄 수, `?`의 키보드와 새 탭, 미리 받지 않음, 저장이 막혔을 때,
  JavaScript를 껐을 때, 860px 경계, 학습용 폴더(`docs/learning/usage/`)가 그대로인지.

```bash
# 저장소 루트에서. 3100번에 배포용 빌드를 띄운 뒤
node docs/plan-feature/assets/F13/checks/a.js "$(pwd)" "$(pwd)/docs/plan-feature/assets/F13/2026-12-04_stepC"
node docs/plan-feature/assets/F13/checks/edge.js "$(pwd)" "$(pwd)/docs/plan-feature/assets/F13/2026-12-04_edge"
```

사용법의 그림과 사실 확인은 여기가 아니라 `scripts/guide/`에 있다(`/guide`가 쓰는 그림을 만드는 스크립트라 앱 쪽에 둔다).

## 커밋 뒤에 바꾼 것: `?` → Practice 옆의 `가이드` (2026-12-04)

- `2026-12-04_move/` — 옮긴 뒤의 맨 위 줄(한국어 `_ko`, 영어 `_en`; Review, 연습, Evaluate, Explore, 1024px)과 처음의 `?`(`move_1536_before.jpg`),
  잰 기록 `move.txt`(폭 다섯 × 상태 여섯에서 줄 수, 링크를 숨겼을 때와 비교). `compare.html`의 "가이드 버튼" 묶음.
- `checks/move.js` — 그 측정 스크립트(배포용 빌드, `ko-KR`과 `en-US`).
