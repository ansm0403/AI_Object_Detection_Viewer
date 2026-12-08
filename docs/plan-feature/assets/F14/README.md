# F14 스트리밍 재생 — 캡처와 기록

설계 문서: [../../F14_streaming_replay.md](../../F14_streaming_replay.md)

## 2026-12-08_now — 설계 전의 지금 화면

`main` `4be9723`, 개발 서버(3000번), 헤드리스 Chromium(소프트웨어 렌더링), 1536×700, 브라우저 언어 `ko-KR`.
2026-12-08 (KST)에 찍었다.

| 파일 | 무엇 |
|---|---|
| `now_review_1536x700.jpg` | 처음 뜬 화면 (Review) |
| `now_explore_1536x700.jpg` | Explore 모드 |
| `now_playing_1536x700.jpg` | Explore에서 `Play`를 누르고 약 3초 뒤. 3D 칸의 표시가 `LOADING POINTS…`인 순간이 찍혔다 |
| `now_timeline_1536.jpg` | 아래 타임라인 줄만 |

찍으며 센 것: 재생을 누르고 약 10초 동안 받은 파일은 점 10개, 사진 48장(1.68MB), 썸네일 11장이다
(개발 서버라 속도를 말하는 숫자가 아니다).

## 2026-12-08_step0 — 단계 0 (재기와 바탕)

[result.md](2026-12-08_step0/result.md): 묶음의 실제 크기, "전" 숫자, Java → TypeScript 확인, 도구 확인, 계획과 달라진 점.
`step0_check.txt`는 `checks/step0.mts`의 출력(22 / 22)이다.

## 2026-12-08_stepA — 단계 A (서버)

[result.md](2026-12-08_stepA/result.md): 만든 것, 설계 문서 8장의 기준과 잰 값, 계획과 달라진 점, 재지 않은 것.
`a_check.txt`는 `checks/a.mts`의 출력(40 / 40)이다.

## 2026-12-08_edgeA — 단계 A의 엣지 케이스 검증

`before_fixes.txt`(고치기 전: 46개 가운데 7개 실패)와 `after_fixes.txt`(고친 뒤: 52 / 52). 사례와 원인과 고친 것은
`docs/edgecases/Edge_F#14.md`.

## 2026-12-08_stepB — 단계 B (받는 쪽, 화면 없음)

[result.md](2026-12-08_stepB/result.md): 만든 것, 브라우저에서 잰 값, 코드를 읽다 찾아 고친 것, 계획과 달라진 점.
`b_check.txt`(28 / 28)와 `b_edge_check.txt`(15 / 15)는 확인 스크립트의 출력이다.

## 2026-12-08_stepC — 단계 C (3D 화면: Stream 모드)

[result.md](2026-12-08_stepC/result.md): 만든 것, 화면에서 확인한 것, 찾아 고친 것 셋, 시안과 달라진 점.
`c_check.txt`(41 / 41), `c_edge_check.txt`(18 / 18), `c_edge_before_fixes.txt`(처음 돌렸을 때: 언어 버튼에서 멈춤).
만든 화면(`c.js`가 찍음. 배포용 빌드, 소프트웨어 렌더링, 한국어 브라우저): `c1_no_server.jpg`, `c3_playing.jpg`,
`c5_between.jpg`(두 라벨 사이에서 멈춤), `c5_at_label.jpg`(`◂ 라벨로`를 누른 뒤), `c6_lost.jpg`(서버가 끊김),
`c8_1280x720.jpg`, `c8_1024x768.jpg`. [compare.html](compare.html)의 초록 버튼으로 본다.

## 2026-12-08_stepD — 단계 D (끊김과 밀림: 재서 확인)

[result.md](2026-12-08_stepD/result.md): 전 / 후를 같은 자리에서 번갈아 잰 표, 화면 스레드를 6배 늦췄을 때, 그리기가 6초 멈췄다
돌아올 때, 다섯 번 되풀이, https 페이지에서 `ws://localhost`, 설계 문서의 기준과 견준 표. `d_check.txt`는 `checks/d.js`의 출력,
`d_first_run.txt`는 첫 실행(뒤의 둘은 스크립트의 문제로 실패했다).

## 2026-12-08_stepE — 단계 E (마무리: 전체 회귀와 거기서 나온 것)

[result.md](2026-12-08_stepE/result.md): 전체 회귀의 결과와 실패를 가린 표, 맨 위 줄, 서버에서 찾아 고친 것 둘(WebSocket 압축,
인터럽트가 닫는 녹화 파일), 자동 확인의 소프트웨어 렌더러, 사용법의 Stream 절과 시연 영상.
`regression_summary_1st.txt`는 전체 회귀(51개 스크립트, 2,308 통과 / 26 실패 / 2개 시작 못 함), `rerun_after_fixes.txt`는
고친 뒤 최종 빌드에서 다시 돌린 9개(358 / 358)다.

## 2026-12-08_mockup_bridge — 시안: 검수 ↔ 스트리밍에서 순간을 이어 가는 버튼 (만든 것이 아니다)

사용자와 이야기한 것: 지금은 `스트리밍`으로 넘어가면 고른 박스는 따라가지만 시각은 0초로 돌아간다. 검수에서 보던 프레임의
순간을 들고 넘어가는(그리고 돌아오는) 버튼을 어디에 둘지 실제 앱 위에 그렸다. [compare.html#18](compare.html#18)부터 넘겨 본다.
배포용 빌드, 한글 화면, 2026-12-08 (KST), `checks/mock_bridge.js`.

| 파일 | 무엇 |
|---|---|
| `now_review_frame9_1536x700.jpg` | 기준: 지금의 검수, 9번 프레임(3.90초), 차 하나를 고름 |
| `bridge_A_review_1536x700.jpg` | ★ 추천(사용자의 생각): 3D 화면의 `Reset view` 왼쪽에 `스트리밍으로 보기` |
| `bridge_A_stream_1536x700.jpg` | ★ 누른 뒤: 스트리밍이 같은 순간(3.899초)에서 멈춘 채 열리고 같은 차가 골라져 있다. 같은 자리에 `◂ 검수에서 보기` |
| `bridge_A_review_1280x720.jpg`, `bridge_A_review_1024x768.jpg` | 다른 폭. 1024px에서는 `Reset view`처럼 그림만 |
| `bridge_B_review_1536x700.jpg` | 견줄 안: 3D 화면의 아래 가운데(점과 박스를 가린다) |
| `bridge_C_review_1536x700.jpg` | 견줄 안: 아래 줄의 `First frame` 옆 |
| `mock_bridge.txt` | 버튼과 `Reset view`와 3D 화면의 자리를 잰 값 |

연습 모드에서는 스트리밍이 꺼져 있으므로 이 버튼이 나오지 않는다.

## 2026-12-08_bridge — 만든 화면: 순간을 이어 가는 다리 (F14 후속)

위 시안(A)을 만든 것이다. [compare.html#24](compare.html#24)부터 넘겨 본다(시안은 #18부터). 배포용 빌드(3100번), 한글 화면,
그래픽 카드로 그림, 2026-12-08 22시쯤 (KST), `checks/bridge.js`.

| 파일 | 무엇 |
|---|---|
| `bridge_review_1536x700.jpg` | 검수, 9번 프레임, 차 하나를 고름. 3D 화면 오른쪽 위에 `스트리밍으로 보기`(127px) |
| `bridge_stream_1536x700.jpg` | 누른 뒤: 스트리밍이 3.899초에서 멈춘 채 열림. 같은 차, 박스 72개 `measured`. 같은 자리에 `◂ 검수에서 보기`(101px) |
| `bridge_stream_12s_1536x700.jpg` | 스트리밍에서 12.250초(두 라벨 사이)로 옮겨 멈춤 |
| `bridge_back_in_review_1536x700.jpg` | 거기서 `◂ 검수에서 보기`: 검수가 26번 프레임(라벨 12.400초)에서 열림 |
| `bridge_review_1280x720.jpg`, `bridge_stream_1280x720.jpg` | 폭 1280px: 글자가 있는 채로 |
| `bridge_review_1024x768.jpg`, `bridge_stream_1024x768.jpg` | 폭 1024px: 그림만(25px, 21px) |
| `bridge_stream_en_1536x700.jpg` | 영어 화면: `◂ View in Review` |
| `bridge.txt` | `bridge.js`의 출력(45개 확인과 잰 값) |

## checks — 확인 스크립트

| 파일 | 무엇 | 돌리는 법 |
|---|---|---|
| `regress.js` | **전체 회귀의 실행기.** 앞선 기능들의 화면 확인 스크립트 49개와 F14의 `c.js` · `c_edge.js`를 하나씩 돌리고 합계를 적는다. 스크립트마다 받는 인자를 안다(`EXTRA`). `ONLY=이름,이름`으로 일부만 | `node docs/plan-feature/assets/F14/checks/regress.js "$(pwd)" <요약 파일> [임시 폴더]` (배포용 빌드 3100번, 9090번 비움. 약 2시간. `CHECK_GL=gpu`를 주면 F14의 둘이 그래픽 카드로 그린다) |
| `a.mts` | **지금 서버의 확인.** 간격, 멈춤, 이동과 세대 번호, 속도, 읽지 않는 연결(직접 만든 TCP WebSocket 클라이언트로 읽기를 멈춘다). 약 70초 | 서버를 켜고(9090번) 저장소 루트에서 `node docs/plan-feature/assets/F14/checks/a.mts` |
| `a_edge.mts` | **단계 A의 경계 조건.** 이동 30번을 한꺼번에, 멈춤 / 재생 100번, 재생 중 속도 바꾸기, 재생 중 다른 장면 열기, 키프레임 · 끝에 정확히 이동, 4배, 연결 10개, 인사 없이 끊기 30번, 우리 것이 아닌 메시지, 이상한 장면 이름, 25초 동안 읽지 않기, 연결 수 한도, 깨진 묶음. 서버 프로세스의 스레드와 메모리도 읽는다(`jcmd`, PowerShell). 약 3분 | 서버 둘이 필요하다: 9090번(진짜 묶음 `scene-0916`, `scene-1077`)과 9091번(깨진 묶음 — `node …/a_edge.mts --write-broken <폴더>`로 만든 뒤 `REPLAY_PORT=9091 REPLAY_DATA_DIR=<폴더>`로 켠다). 그다음 `node docs/plan-feature/assets/F14/checks/a_edge.mts` |
| `d.js` | 단계 D의 측정: 전 / 후(화면 스레드의 스크립트 시간, 새로 잡는 메모리, 쓰레기 치우기 횟수, 긴 작업), CPU 6배 늦춤, 그리기 6초 멈춤, 다섯 번 되풀이, https 페이지. 약 4분 | **먼저 `before-page.tsx`를 `apps/ai_detection_viewer_client/src/app/measure-f14/page.tsx`로 복사하고 빌드한다**(끝나면 지우고 다시 빌드한다. 커밋하지 않는다). 배포용 빌드를 3100번에, 9090 · 9092번을 비워 둔다. `node …/d.js "$(pwd)"` (`SKIP_AB=1`이면 전 / 후와 CPU 늦춤을 건너뛴다) |
| `before-page.tsx` | 전 / 후 측정의 "전": sweep마다 지금의 키프레임 방식을 화면 스레드에서 그대로 하는 임시 페이지. **앱의 일부가 아니다** | `d.js`가 `/measure-f14`로 연다 |
| `bridge.js` | **(F14 후속) 순간을 이어 가는 다리의 확인.** 서버 없이 누르기, 9번 프레임 → 3.899초, 맨 위 줄로 넘어가기, 12.3초에서 돌아오기, 끝에서 돌아오기, 다른 장면 · 서버에 없는 장면, 연습 모드와 편집 화면, 폭 세 가지, 영어 화면. 45개, 약 5분 | 배포용 빌드를 3100번에, 9090번은 비워 둔다(스크립트가 서버를 켜고 끈다). `CHECK_GL=gpu node …/bridge.js "$(pwd -W)" <폴더>` |
| `c.js` | **지금 화면의 확인: Stream 모드.** 서버 없이 들어가기, 첫 순간, 끝까지 재생, 시간 막대와 속도, 모드를 넘는 선택과 `◂ 라벨로`, 나가기(캔버스 · 연결 · 브라우저의 기록), 서버가 꺼졌다 켜짐, 다른 장면, 다른 폭, 영어. 약 3분 | 배포용 빌드를 3100번에 띄우고, 서버 jar를 만들어 둔다(스크립트가 서버를 켜고 끈다: 9090번이 비어 있어야 한다). `node docs/plan-feature/assets/F14/checks/c.js "$(pwd)" <캡처를 둘 폴더>` |
| `c_edge.js` | Stream 모드의 경계 조건: 3D에서 박스 누르기, 모드 열 번 넘나들기, Review 단축키, 창 크기 바꾸기, 시간 막대 마구 끌기, 언어 버튼, Hide photo, 서버에 없는 장면, 연습 모드, 390px, 탭 둘. 약 2분 | `c.js`와 같다 |
| `mock.js` | 단계 C의 시안을 실제 앱 위에 그려 찍는다(만든 것이 아니다) | 배포용 빌드를 3100번에. `node …/mock.js "$(pwd)" <폴더>` |
| `b.js` | **(이제 돌지 않는다: 쓰던 임시 페이지 `/stream-check`를 단계 C에서 지웠다. 단계 B의 기록.)** 단계 B: 받는 쪽을 실제 브라우저에서. 배포용 빌드의 `/stream-check`(글자만 있는 확인 페이지)에서 Worker, 버퍼 재사용, 느린 화면에서 버리기, 이동, 서버가 꺼졌다 켜짐, 서버가 없을 때. 약 2분 30초 | 배포용 빌드를 3100번에 띄우고, 서버 jar를 만들어 둔다(스크립트가 서버를 켜고 끈다: 9090번이 비어 있어야 한다). `node docs/plan-feature/assets/F14/checks/b.js "$(pwd)"` |
| `b_edge.js` | (이제 돌지 않는다. 단계 B의 기록.) 단계 B의 경계 조건: 없는 장면, 이동 30번 + 재생 · 멈춤 60번, 멈춘 채 서버 재시작, 두 번째 장면, sweep마다 2초 붙잡는 화면, 탭 둘, 새로 고침 다섯 번. 약 2분 | `b.js`와 같다 |
| `lib.mts` | 확인 스크립트가 함께 쓰는 것: WebSocket 클라이언트, 읽기를 멈출 수 있는 TCP WebSocket 클라이언트 | — |
| `step0.mts` | 단계 0의 기록: 서버가 보낸 메시지를 생성된 TypeScript 코드로 풀어 묶음과 nuScenes 원본에 견준다. **단계 0의 서버(`865b48e`)에 맞춘 것이라 지금 서버에서는 통과하지 않는다** | (`865b48e`에서) `node docs/plan-feature/assets/F14/checks/step0.mts` |
| `before.measure.test.ts` | "전" 숫자: 지금의 점 처리 경로를 실제 sweep에 돌려 시간을 잰다 | `apps/ai_detection_viewer_client/src/lib/replay/`에 복사한 뒤 그 앱 폴더에서 `npx vitest run src/lib/replay/before.measure.test.ts --reporter=verbose` (끝나면 복사본을 지운다) |

## compare.html + 2026-12-08_mockup — 단계 C의 시안 (Stream 모드)

[compare.html](compare.html)을 브라우저로 열어 넘겨 본다(그림은 1:1). 실제 앱(배포용 빌드, 한국어 브라우저) 위에
`checks/mock.js`가 DOM을 고쳐 그려 넣은 것이다. **만든 것이 아니다.**

| 파일 | 무엇 |
|---|---|
| `now_explore_1536x700.jpg` | 견줄 기준: 지금의 Explore |
| `stream_playing_1536x700.jpg` | ★ 추천안: 재생 중 |
| `stream_between_1536x700.jpg` | 키프레임 사이에서 멈추고 박스를 고름(채운 값이라는 설명) |
| `stream_reconnecting_1536x700.jpg` | 재생 중 서버가 끊김 |
| `stream_noserver_1536x700.jpg` | 서버가 없는 곳(공개 사이트) |
| `stream_playing_1280x720.jpg`, `stream_playing_1024x768.jpg` | 다른 폭 |
| `bar_review_<폭>.jpg` | Review의 맨 위 줄에 `Stream` 버튼을 더한 모습 |
| `mock.txt` | 맨 위 줄의 높이를 잰 표: 기본 상태의 세 모드 × 폭 다섯 가지 모두 44px(한 줄) 그대로. 버튼 58px |

시안의 한계: 3D 안의 점과 박스는 지금 화면(키프레임, 점 약 5,400개)의 것이다. 사진 칸의 FULL / ZOOM 버튼이 지워지지 않고
찍혔다(Stream에서는 없앤다). 가장 긴 Review 줄(검수 많음 + 수정 + `NOT SAVED`)은 재지 않았다.
