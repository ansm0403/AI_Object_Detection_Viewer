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

## checks — 확인 스크립트

| 파일 | 무엇 | 돌리는 법 |
|---|---|---|
| `step0.mts` | 서버가 보낸 메시지를 생성된 TypeScript 코드로 풀어 묶음과 nuScenes 원본에 견준다 | 서버를 켜고(9090번) 저장소 루트에서 `node docs/plan-feature/assets/F14/checks/step0.mts` |
| `before.measure.test.ts` | "전" 숫자: 지금의 점 처리 경로를 실제 sweep에 돌려 시간을 잰다 | `apps/ai_detection_viewer_client/src/lib/replay/`에 복사한 뒤 그 앱 폴더에서 `npx vitest run src/lib/replay/before.measure.test.ts --reporter=verbose` (끝나면 복사본을 지운다) |
