# 기능 설계 문서 (plan-feature)

Post-MVP 기능을 **구현하기 전에** 쓰는 설계 문서 모음이다. 기능 하나에 문서 하나를 쓴다.

**새 세션은 [HANDOFF.md](HANDOFF.md)부터 읽는다.** 큰 기능 하나를 세션 하나에서 진행하므로, 지금 어디까지
왔는지, 방향이 왜 그렇게 정해졌는지, 다음 기능의 설계 문서를 어떻게 써야 하는지가 거기에 있다.

## 이 폴더의 역할

| 문서 | 역할 | 언제 쓰나 |
|---|---|---|
| `.claude/docs/post-mvp-checklist.md` | 로드맵과 진행 기록 | 방향을 정할 때, 기능이 끝났을 때 |
| **`docs/plan-feature/F#_*.md` (이 폴더)** | **기능 하나의 설계: 무엇을, 왜, 어떻게, 어디까지** | **구현 시작 전, 승인받기 위해** |
| `.claude/docs/architecture.md` | 지금 코드의 실제 구조 | 기능이 구현된 뒤 갱신 |
| `docs/edgecases/Edge_F#N.md` | 구현 중 발견한 경계 사례 | 사례가 실제로 나왔을 때 |

설계 문서는 **승인 전의 제안**이다. 구현이 끝나면 실제 결과는 `architecture.md`와
`post-mvp-checklist.md`에 기록하고, 설계 문서는 "당시 무엇을 계획했는가"의 기록으로 남긴다.
구현하면서 계획과 달라진 점은 설계 문서를 고쳐 쓰지 않고 체크리스트의 완료 기록에 적는다.

## 문서 상태

| 상태 | 뜻 |
|---|---|
| 초안 (승인 대기) | 작성됨. 결정 항목에 대한 답을 기다리는 중. 구현 시작 불가 |
| 임시 승인 | 추천안으로 일단 만들고, 실제 화면을 보며 조정하기로 함. 구현 시작 가능 |
| 승인됨 | 결정 항목이 확정됨. 구현 시작 가능 |
| 구현 완료 | 구현이 끝남. 결과는 체크리스트 참고 |

## 목록

로드맵 전체는 `.claude/docs/post-mvp-checklist.md`의 "Roadmap — F3+ direction"에 있다.

| # | 기능 | 설계 문서 | 상태 |
|---|---|---|---|
| F3 | 스크롤 없는 작업 화면 | [F3_workspace_layout.md](F3_workspace_layout.md) | **구현 완료 (2026-11-25).** 결과와 계획 대비 달라진 점은 체크리스트 F3 항목. 시안과 캡처는 [assets/F3/](assets/F3/README.md) |
| F4 | 3D 박스 검수 | [F4_box_review.md](F4_box_review.md) | **구현 완료 (2026-11-25).** 결과와 계획 대비 달라진 점은 체크리스트 F4 항목, 경계 사례는 `docs/edgecases/Edge_F#4.md`. 시안과 단계별 캡처는 [assets/F4/](assets/F4/README.md) |
| F5 | 카메라 탐지 평가 | [F5_camera_detection_eval.md](F5_camera_detection_eval.md) | **구현 완료 (2026-11-26).** 결과와 계획 대비 달라진 점은 체크리스트 F5 항목, 경계 사례는 `docs/edgecases/Edge_F#5.md`. 시안과 단계별 캡처는 [assets/F5/](assets/F5/README.md) |
| F6 | 카메라 6대 | [F6_six_cameras.md](F6_six_cameras.md) | **구현 완료 (2026-11-26).** 결과와 계획 대비 달라진 점은 체크리스트 F6 항목, 경계 사례는 `docs/edgecases/Edge_F#6.md`. 시안과 단계별 캡처는 [assets/F6/](assets/F6/README.md) |
| F6.5 | three.js 상시 비용 (기능이 아니라 성능 수정) | 없음 (원인을 찾기 전에는 설계할 것이 없어 쓰지 않았다) | **완료 (2026-11-26).** 전후 숫자는 체크리스트 F6.5 항목, 원인과 측정은 `docs/edgecases/Edge_F#6.5.md`. 전후 캡처는 [assets/F6.5/](assets/F6.5/README.md) |
| F7 | 장면 탐색 | [F7_scene_exploration.md](F7_scene_exploration.md) | **구현 완료 (2026-11-27).** 결과와 계획 대비 달라진 점은 체크리스트 F7 항목, 경계 사례는 `docs/edgecases/Edge_F#7.md`. 시안과 단계별·경계 캡처는 [assets/F7/](assets/F7/README.md) |
| F7.5 | 평가 결과를 믿을 수 있게 (F7 설계 문서 13.1의 "묶음 가") | [F7.5_trustworthy_evaluation.md](F7.5_trustworthy_evaluation.md) | **구현 완료 (2026-11-27).** 결과와 계획 대비 달라진 점은 체크리스트 F7.5 항목, 경계 사례는 `docs/edgecases/Edge_F#7.5.md`. 시안과 단계별·엣지 캡처는 [assets/F7.5/](assets/F7.5/README.md) |
| F8 (도전) | 위에서 본 화면에서 3D 박스 수정 | [F8_bev_box_edit.md](F8_bev_box_edit.md) | **구현 완료 (2026-11-28).** 결과와 계획 대비 달라진 점은 체크리스트 F8 항목, 경계 사례는 `docs/edgecases/Edge_F#8.md`, 시안과 단계별 캡처와 확인 스크립트는 [assets/F8/](assets/F8/README.md) |
| (번호 없음) | COCO 모드를 화면에서 숨김 (기능이 아니라 화면 정리) | 없음 (작은 변경이라 짧은 계획을 대화에서 승인받았다) | **완료 (2026-11-29).** 결과는 체크리스트의 "COCO mode hidden" 항목, 구조는 `architecture.md`의 "COCO mode hidden". 시안과 결과 캡처와 확인 스크립트는 [assets/hide-coco/](assets/hide-coco/README.md) |
| (번호 없음) | 사용법 세션에서 찾은 것 고치기 — 먼저 아홉 가지 (기능이 아니다: 연습 모드 기억, 0.4초 규칙, 지우는 항목의 글자, 내보낸 파일 불러오기, 표본 판정 전부 지우기, 문서 3건) | 없음 (아홉 가지를 실제 앱에서 재현해 선택지와 추천을 보이고 대화에서 승인받았다. 화면이 바뀌는 것은 시안을 먼저 보였다) | **완료 (2026-11-29).** 결과는 체크리스트의 "Usage findings fixed" 항목, 구조는 `architecture.md`의 "Records in and out", 경계 사례는 `docs/edgecases/Edge_usage-fixes.md`. 시안, 결과 캡처, 확인 스크립트(176항목)는 [assets/fix-usage/](assets/fix-usage/)(`compare.html`). 찾은 것의 목록과 번호별 표시는 [HANDOFF.md](HANDOFF.md) 10장 |
| (번호 없음) | 사용법 세션에서 찾은 것 고치기 2 — 글자와 표시, 작은 동작 (기능이 아니다: 29가지를 다시 재현해 25가지를 고침. 숫자가 무엇을 센 것인지 말하는 글자, `Reset` 셋의 이름, 목록의 거리, `Esc`로 선택 풀기와 표본 검수 나가기, `Reset view`) | 없음 (재현 → 표와 추천 → 실제 앱 위의 시안 → 묶음 다섯의 짧은 계획을 대화에서 승인받았다) | **완료 (2026-11-30).** 결과는 체크리스트의 "Usage findings fixed — second round" 항목, 구조는 `architecture.md`의 "Wording as data, Escape, Reset view", 경계 사례는 `docs/edgecases/Edge_usage-fixes-2.md`. 시안과 결과 캡처와 확인 스크립트(179항목)는 [assets/fix-usage-2/](assets/fix-usage-2/README.md) |
| F9 | 궤적 보기 (고른 물체가 프레임을 따라 움직인 길을 3D 화면과 편집 화면에 선으로) | [F9_trajectory_view.md](F9_trajectory_view.md) | **구현 완료 (2026-11-30).** 결과와 계획 대비 달라진 점은 체크리스트 F9 항목, 경계 사례는 `docs/edgecases/Edge_F#9.md`. 시안과 단계별 결과 화면과 확인 스크립트(115항목)와 측정 기록은 [assets/F9/](assets/F9/compare.html) |
| F10 | 3D 탐지 결과 올리기, 채점까지 (밖에서 3D 탐지 모델이 낸 결과 파일을 올리면 3D 화면에 정답 라벨과 함께 보이고 공식 규칙으로 채점한다) | [F10_3d_detection_results.md](F10_3d_detection_results.md) | **구현 완료 (2026-11-30). 단계 0(데이터), A(읽기와 보기), B(채점), C(입구와 경계)가 끝났다. 단계 D(올린 결과를 IndexedDB에 기억하기)는 하지 않기로 했다(사용자가 정함).** 결과와 계획 대비 달라진 점은 체크리스트 F10 항목, 경계 사례는 `docs/edgecases/Edge_F#10.md`. 결과 화면은 `assets/F10/compare.html`의 초록 버튼, 확인 스크립트는 `assets/F10/checks/a.js`(82항목), `b.js`(54항목: 화면의 숫자를 참조 계산과 견준다), `c.js`(84항목: 확인 창, 거절 아홉 가지, 경계). 승인 때 달라진 것 넷은 문서 맨 위의 "승인 기록". 시안 13장과 지금 화면 3장은 [assets/F10/](assets/F10/compare.html), 측정 기록은 `assets/F10/2026-11-30_measure/`, 쓴 스크립트는 `assets/F10/checks/` |
| (번호 없음) | 사용법 세션에서 찾은 것 고치기 3 — 좁은 패널(16, 29)과 5, 38, 42 (기능이 아니다: `SELECTED` 칸과 반려 사유 · 메모, `Hide photo`, `Largest value first`는 순간마다 한 줄, 3D 화면의 우리 차 표시, 보고서의 안내 한 줄) | 없음 (다섯 가지를 실제 앱에서 다시 재현 → 표와 추천 → 실제 앱 위의 시안(세 가지 창 크기) → 대화에서 승인) | **완료 (2026-11-30).** 결과는 체크리스트의 "Usage findings fixed — third round", 구조는 `architecture.md`의 "The short panel, the car's marker, moments", 경계 사례는 `docs/edgecases/Edge_usage-fixes-3.md`. 시안과 결과 캡처와 확인 스크립트(126항목)는 [assets/fix-usage-3/](assets/fix-usage-3/README.md) |
| F11 | 옆 / 앞 편집 화면 (편집 화면에 박스를 옆과 앞에서 본 그림을 더해, 높이와 위아래 자리를 끌어서 고친다) | [F11_side_front_editor.md](F11_side_front_editor.md) | **구현 완료 (2026-12-02). 단계 A(계산) · B(보기) · C(끌기) · D(엣지 검증, 전체 회귀). 전체 회귀 1,938 / 1,939: 실패 하나는 F11이 만든 진짜 문제였고 고쳤다(축척 막대와 안내 상자의 겹침). 흔들리는 확인 하나(`edge.js` E-50)가 원인을 모른 채 남아 있다.** 결과와 계획 대비 달라진 점(10가지)은 체크리스트 F11 항목, 구조는 `architecture.md`의 "Side and front views (F11)", 경계 사례는 `docs/edgecases/Edge_F#11.md`. 시안 26장, 지금 화면 6장, 만든 화면 27장은 [assets/F11/](assets/F11/compare.html), 확인 스크립트는 `assets/F11/checks/a.js`(99항목), `b.js`(27), `edge.js`(20). 승인 때의 답과 결과는 문서 맨 위 |
| (번호 없음) | 사용법 세션에서 찾은 것 고치기 4 — 박스 수정 (24, 28, 25, 26) (기능이 아니다: 반려했고 고친 박스는 `left`에서 빠짐, 연습 답이 편집 화면을 지나도 남고 편집 화면에 진짜 라벨과의 거리, 화살표 키는 포인터 아래 화면을 따름, Length / Width를 가리키면 그 변이 켜짐) | 없음 (네 가지를 실제 앱에서 재현 → 표와 추천 → 실제 앱 위의 시안(창 다섯 가지) → 사용자가 고름("전부 추천대로 진행하자") → 번호마다 새 확인과 "넘어가자") | **완료 (2026-12-02 ~ 03).** 결과는 체크리스트의 "Usage findings fixed — fourth round", 구조는 `architecture.md`의 "Box editing, fourth round of usage fixes", 경계 사례는 `docs/edgecases/Edge_usage-fixes-4.md`. 시안과 결과 캡처와 확인 스크립트(214항목)는 [assets/fix-usage-4/](assets/fix-usage-4/compare.html). 저장 형식과 내보내기 형식은 그대로다 |
| F12 | 한/영 전환 버튼 (버튼을 누르면 문장만 한글 ↔ 영어. 버튼, 칸 이름, 용어는 영어 그대로) | [F12_korean_sentences.md](F12_korean_sentences.md) | **구현 완료 (2026-12-03 ~ 04). 단계 A(바탕, Review) · B(편집, 연습, 내보내기) · C(Evaluate, 보고서, 표본 검수, 3D 결과, Explore) · D(확인, 전체 회귀).** 사용자가 문장 612개를 읽고 통과시켰다. 결과는 체크리스트 F12 항목, 구조는 `architecture.md`의 "The language of the sentences (F12)", 경계 사례는 `docs/edgecases/Edge_F#12.md`. 시안과 만든 화면은 [assets/F12/compare.html](assets/F12/compare.html), 문장 목록은 [assets/F12/sentences.html](assets/F12/sentences.html), 확인 스크립트는 `assets/F12/checks/`(169항목) |
| F13 | 사용법 공개판 (앱 맨 위 줄의 도움말 버튼을 누르면 새 탭으로 `/guide`가 열린다. 왼쪽 목차, 오른쪽 사용법. 한국어) | [F13_usage_guide.md](F13_usage_guide.md) | **구현 완료 (2026-12-04).** 결과는 설계 문서 맨 위의 "결과"와 체크리스트 F13 항목. 사실 확인 173 / 다름 0, `a.js` 70, `edge.js` 20. 회귀가 찾은 맨 위 줄 꺾임 때문에 검수 진행 막대를 40px로 줄였다(Edge_F#13 Case 6). 커밋 뒤 사용자의 말로 `?`를 Practice 옆의 `가이드`로 바꾸고 Review에서는 앱 이름을 1600px부터(Case 7). 승인 때의 결정 다섯: 버튼 자리(추천 맨 위 줄 오른쪽 `?`), 언어(추천 한국어 하나), 목차 15절, 용량(추천 WebP 약 1 ~ 2MB), 앞으로 화면이 바뀔 때. 시안은 [assets/F13/compare.html](assets/F13/compare.html), /guide 시안은 `assets/F13/2026-12-04_mockup/guide_mock.html`, 잰 기록은 `mock.txt` |
| F14 | 스트리밍 재생 (녹화한 nuScenes 주행을 Java Spring 서버가 원래 속도로 보내고 화면이 받는 대로 3D에 그린다. 재생 · 멈춤 · 이동은 서버에 시킨다. 달리는 차의 진짜 실시간은 아니다) | [F14_streaming_replay.md](F14_streaming_replay.md) | **구현 완료 (2026-12-08. 단계 0 · A · B · C · D · E. 모두 커밋하고 push함. PR은 사용자가 GitHub에서 만든다).** 결과는 설계 문서 맨 위의 "결과"와 체크리스트 F14 항목, 구조는 `architecture.md`의 "Streaming replay (F14)", 경계 사례는 `docs/edgecases/Edge_F#14.md`(Case 1 ~ 12). 단계 E: 전체 회귀 2,308 통과 / 26 실패 / 2개 시작 못 함 → 가려서 고친 뒤 9개를 다시 돌려 358 / 358, 사용법 확인 183 · 다름 0, 서버 JUnit 60. 단계 E에서 찾아 고친 것: 서버가 WebSocket 메시지를 모두 압축하고 있던 것, 인터럽트 하나가 녹화 파일을 모든 연결에 닫던 것, `Stream` 버튼 때문에 꺾인 맨 위 줄. 기록은 `assets/F14/2026-12-08_stepE/result.md`. **그 앞의 진행 기록:** 승인됨 (2026-12-08, 사용자: "전부 추천대로 진행하자"). 모드 이름은 `Stream`, JDK 25는 PC 전체에. 구현 중: 단계 0(재기와 바탕)과 A(서버)가 끝났다 — 결과는 `assets/F14/2026-12-08_step0/result.md`, `2026-12-08_stepA/result.md`. 단계 A의 엣지 케이스 검증도 끝났다(`docs/edgecases/Edge_F#14.md`: 46개 가운데 7개 실패 → 고친 뒤 52 / 52, JUnit 57). 단계 B(받는 쪽, 화면 없음)도 끝났다(`2026-12-08_stepB/result.md`: 새 테스트 85개로 전체 1,822개, 브라우저 확인 `b.js` 28 / 28, 엣지 `b_edge.js` 15 / 15. Worker에서 sweep 하나에 0.45 ~ 0.58ms). 단계 C(3D 화면: 네 번째 모드 `Stream`)도 끝났다(`2026-12-08_stepC/result.md`: 화면 확인 `c.js` 41 / 41, 엣지 `c_edge.js` 18 / 18, 전체 테스트 1,829개. 찾아 고친 것 셋: 멈춘 화면의 사진, Stream의 언어 버튼, 390px의 넘침). 단계 D(재서 확인, 앱 코드는 바꾸지 않음)도 끝났다(`2026-12-08_stepD/result.md`: 전 → 후로 화면 스레드의 스크립트 118 → 41 ms/s · 새 메모리 47.7 → 7.5 MB/s · 쓰레기 치우기 43 → 3번, 화면 스레드를 6배 늦추면 전은 2.7초 뒤처지고 후는 0.07초). 다음은 단계 E(마무리: 전체 회귀, 문서, `/guide`의 절, README, 시연 영상, 배포를 할지).** 결정 11개(점을 얼마나 보내나, 카메라, 전송 방식과 메시지 형식, 키프레임 사이의 박스, 서버가 읽는 데이터, 서버 자리 · 버전 · JDK, 배포, NestJS 뼈대, 화면, "라이브처럼" 스위치, 테스트)는 모두 추천안이다. 단계는 0(재기와 바탕) · A(서버) · B(받는 쪽) · C(3D 화면) · D(끊김과 밀림) · E(마무리), 세션 셋으로 어림. 지금 화면의 캡처는 [assets/F14/](assets/F14/README.md). 그 앞: 정함 (2026-12-08, 사용자: "스트리밍 재생으로 하자, 서버는 Spring으로"). 이것을 "백엔드 없음"을 이 얇은 서버에 한해 푸는 결정으로 본다(설계 승인 때 다시 확인. DB · 로그인 · 다중 사용자는 그대로 없음). 사용자가 물은 것과 답, 확인한 사실, 설계에서 정할 것은 `HANDOFF.md` 4장 "F14 — 스트리밍 재생" |
| (번호 없음) | F14 후속 — 순간을 이어 가는 다리 (검수 · 평가 · 탐색에서 보던 프레임의 순간에서 스트리밍이 멈춘 채 열리고, 돌아오면 가장 가까운 라벨의 프레임이 열린다. 3D 화면의 `Reset view` 왼쪽에 버튼) | [F14_followup_moment_bridge.md](F14_followup_moment_bridge.md) | **구현 완료 (2026-12-08. 브랜치 `feat/f14-moment-bridge`).** 승인은 같은 날: "우선은 A만 하자", "추천대로 진행하자"(맨 위 줄의 모드 버튼으로 넘어갈 때도 순간을 이어 간다). 결과는 설계 문서 맨 위의 "결과"와 체크리스트 "F14 follow-up", 구조는 `architecture.md`의 "The moment bridge", 경계 사례는 `Edge_F#14.md` Case 13. 시안 7장은 [assets/F14/compare.html#18](assets/F14/compare.html#18), 만든 화면은 [#24](assets/F14/compare.html#24)부터. 확인 `bridge.js` 45 / 45, 앱 테스트 1,852개, 사용법 확인 186 · 다름 0. 서버는 고치지 않았다. **계획과 달라진 것:** 받는 쪽의 규칙 하나를 고쳐야 했다(장면 설명은 같은 장면 안의 점프를 넘어 유효하다). 만든 뒤 보인 둘(돌아가는 곳은 늘 검수 / 맨 위 줄로 다녀와도 마지막으로 본 순간의 프레임)은 그대로 두기로 했다. 박스 옆에 뜨는 버튼은 범위 밖 |
| (번호 없음) | F14 후속 — 재생 서버의 공개 배포 (재생 서버를 ECS Fargate에 올려 라이브 데모에서 스트리밍이 동작하게 한다. 새 기능이 아니라 배포다) | [F14_followup_fargate_deploy.md](F14_followup_fargate_deploy.md) | **승인됨, 진행 중 (2026-12-09, 사용자: "전부 추천대로 진행하자"). 단계 A(이미지, 서버의 하루 상한, 안내 화면과 출처 줄)가 끝났다 — 기록은 `assets/F14/2026-12-09_deploy_stepA/result.md`. 0.25 vCPU + 1GB로 충분하다는 값이 나왔다. AWS에는 아직 올리지 않았다. 앱 테스트 1,862개, 서버 JUnit 70개. 기존 화면 확인 `c.js` 41 / 41, `c_edge.js` 18 / 18(2026-12-13. 12월 9일에는 디스크가 가득 차 돌리지 못했다).** 수단(Fargate)은 사용자가 정했다. 결정 8개: 하위 도메인의 이름, 계정의 플랜, nuScenes 데이터를 내보내는 것, 리소스를 만드는 방법, 이미지와 크기, 연결 한도와 전송량 지키기(서버의 하루 상한은 따로 승인), 화면의 글과 출처 줄, 켜 두는 기간. 단계는 0(정하고 확인) · A(이미지) · B(AWS에 올리기) · C(화면 연결) · D(재기와 지키기) · E(마무리). 쓰면서 확인한 것: DNS는 Cloudflare, 무료 플랜은 크레딧이 떨어지면 계정이 닫힌다, 켜 두기만 해도 월 약 $40, 앱 화면에 nuScenes 출처 표시가 없다 |

**F10이 끝났다 (2026-11-30: 단계 0 · A · B · C. 단계 D는 하지 않는다. 다음 기능은 정해지지 않았다 — `HANDOFF.md` 1장).** 아래는 그 앞의 기록이다. F9 궤적 보기가 끝났다 (2026-11-30). 그때 정한 다음 기능이 F10 — 3D 탐지 결과 올리기, 채점까지(사용자가 정함, 2026-11-30. 설계 문서 초안이 있다: 위 표의 F10 줄. 정해진 과정은 `HANDOFF.md` 4장 "F10 — 3D 탐지 결과 올리기").** 후보를 두고 다른 세션에서 나눈 대화의 기록이 [candidates_2026-11-30.md](candidates_2026-11-30.md)에 원문 그대로 있다(설계 문서가 아니다: 사용자가 정한 것이 없다). 정리와 먼저 물을 것은 `HANDOFF.md` 4장의 "다음 기능 후보".

**F4 이후 문서를 지금 쓰지 않는 이유:** 뒤 기능의 설계는 앞 기능의 결과에 달려 있다.
예를 들어 F4의 검수 버튼이 어디에 놓일지는 F3의 화면 배치가 확정돼야 정할 수 있다. 미리 쓰면
추측으로 채운 문서가 되고, 앞 기능이 바뀔 때마다 고쳐야 한다. 각 문서는 해당 기능을 시작하기
직전에 쓴다. F4~F8에서 미리 알려진 설계 질문은 로드맵의 "Questions each plan must settle"에 모아 두었다.

## 문서 형식

각 설계 문서는 아래 순서를 따른다.

1. 상태와 목표
2. 지금의 문제 (측정하거나 코드에서 확인한 사실)
3. 바뀐 뒤의 모습
4. 범위와 범위 밖
5. 작업 단계
6. 바뀌는 코드
7. 결정이 필요한 항목 (추천안과 대안)
8. 완료 기준과 검증 방법
9. 불변 규칙과의 관계
10. 위험 요소
11. 끝난 뒤 갱신할 문서
