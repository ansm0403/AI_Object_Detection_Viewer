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

## checks — 확인 스크립트

| 파일 | 무엇 | 돌리는 법 |
|---|---|---|
| `a.mts` | **지금 서버의 확인.** 간격, 멈춤, 이동과 세대 번호, 속도, 읽지 않는 연결(직접 만든 TCP WebSocket 클라이언트로 읽기를 멈춘다). 약 70초 | 서버를 켜고(9090번) 저장소 루트에서 `node docs/plan-feature/assets/F14/checks/a.mts` |
| `a_edge.mts` | **단계 A의 경계 조건.** 이동 30번을 한꺼번에, 멈춤 / 재생 100번, 재생 중 속도 바꾸기, 재생 중 다른 장면 열기, 키프레임 · 끝에 정확히 이동, 4배, 연결 10개, 인사 없이 끊기 30번, 우리 것이 아닌 메시지, 이상한 장면 이름, 25초 동안 읽지 않기, 연결 수 한도, 깨진 묶음. 서버 프로세스의 스레드와 메모리도 읽는다(`jcmd`, PowerShell). 약 3분 | 서버 둘이 필요하다: 9090번(진짜 묶음 `scene-0916`, `scene-1077`)과 9091번(깨진 묶음 — `node …/a_edge.mts --write-broken <폴더>`로 만든 뒤 `REPLAY_PORT=9091 REPLAY_DATA_DIR=<폴더>`로 켠다). 그다음 `node docs/plan-feature/assets/F14/checks/a_edge.mts` |
| `b.js` | **단계 B: 받는 쪽을 실제 브라우저에서.** 배포용 빌드의 `/stream-check`(글자만 있는 확인 페이지)에서 Worker, 버퍼 재사용, 느린 화면에서 버리기, 이동, 서버가 꺼졌다 켜짐, 서버가 없을 때. 약 2분 30초 | 배포용 빌드를 3100번에 띄우고, 서버 jar를 만들어 둔다(스크립트가 서버를 켜고 끈다: 9090번이 비어 있어야 한다). `node docs/plan-feature/assets/F14/checks/b.js "$(pwd)"` |
| `b_edge.js` | 단계 B의 경계 조건: 없는 장면, 이동 30번 + 재생 · 멈춤 60번, 멈춘 채 서버 재시작, 두 번째 장면, sweep마다 2초 붙잡는 화면, 탭 둘, 새로 고침 다섯 번. 약 2분 | `b.js`와 같다 |
| `lib.mts` | 확인 스크립트가 함께 쓰는 것: WebSocket 클라이언트, 읽기를 멈출 수 있는 TCP WebSocket 클라이언트 | — |
| `step0.mts` | 단계 0의 기록: 서버가 보낸 메시지를 생성된 TypeScript 코드로 풀어 묶음과 nuScenes 원본에 견준다. **단계 0의 서버(`865b48e`)에 맞춘 것이라 지금 서버에서는 통과하지 않는다** | (`865b48e`에서) `node docs/plan-feature/assets/F14/checks/step0.mts` |
| `before.measure.test.ts` | "전" 숫자: 지금의 점 처리 경로를 실제 sweep에 돌려 시간을 잰다 | `apps/ai_detection_viewer_client/src/lib/replay/`에 복사한 뒤 그 앱 폴더에서 `npx vitest run src/lib/replay/before.measure.test.ts --reporter=verbose` (끝나면 복사본을 지운다) |
