# 공개 사이트에서 공개 서버로 재생 — 2026-12-15 (KST)

PR #33(`aaee6ef`)이 main에 들어가고 Vercel에 `NEXT_PUBLIC_REPLAY_URL=wss://replay.ansmoon.dev/replay`(Production)를 넣어 다시 배포한 뒤, 사용자 컴퓨터(서울, 집 인터넷)에서 `https://aidviewer.ansmoon.dev`의 스트리밍 모드를 열어 재생했다.

```
CHECK_GL=gpu node docs/plan-feature/assets/F14/checks/deploy_screens.js "$(pwd)" playing https://aidviewer.ansmoon.dev docs/plan-feature/assets/F14/2026-12-15_deploy_live
```

**16 / 16 통과.** 1536×700(ko, en), 1280×720, 1024×768에서 가림막이 없고, 4초 재생에 sweep 74 ~ 78개가 그려지고(20 Hz × 4초 ≈ 80), 출처 줄 `Data: nuScenes · CC BY-NC-SA 4.0 · modified`가 바 안에 있고, 위 바는 한 줄(44px)이다. 서버 칩: `● Server · replay.ansmoon.dev`.

캡처(`playing_ko_1536x700.jpg`)의 왼쪽 판: 받음 20.0 /s(4.7 MB/s), 그림 20.0 /s, 서버가 버린 것 0, 화면이 버린 것 2(첫 1초), 서버 시계보다 늦음 0 ms, 다시 연결 0.

서버: ECS Fargate 0.25 vCPU + 1GB, 서울, 로드 밸런서 뒤. 만든 것과 절차는 [../../../../deploy/replay_server_fargate.md](../../../../deploy/replay_server_fargate.md).
