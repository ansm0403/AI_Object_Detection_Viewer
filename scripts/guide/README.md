# scripts/guide — 사용법 페이지(`/guide`)의 그림과 사실 확인

`/guide`의 그림을 실제 앱에서 찍고, 글에 적은 동작을 하나씩 눌러 확인한다(F13).

- `capture.js` — 절마다 `sections/sNN_*.js`를 차례로 돌린다. 마지막 줄이 `확인 n, 다름 m`.
- `record_stream_demo.js` — (F14) Stream 모드의 시연 영상 `public/demo/stream.webm`을 찍는다(약 27초). 서버가 없는 곳의 안내와 15절이 이 영상을 가리킨다.
- `lib.js` — 앱 열기(브라우저 컨텍스트의 `locale`을 늘 정한다: 그림은 `ko-KR` 화면), 그림 찍기(WebP, 번호의 자리), 사실 적기.
- 결과: 그림은 `apps/ai_detection_viewer_client/public/guide/<날짜>/`, 그림 목록과 번호는
  `apps/ai_detection_viewer_client/src/app/guide/_parts/shots.json`, 확인한 사실은 `facts.txt`.
  더 오래된 날짜의 그림 폴더는 지운다(git 기록에는 남는다).
- **README의 화면 그림은 이 그림의 복사본이다.** `docs/readme/screen-*.webp` 여섯 장(`box` → `screen-review`, `edit` → `screen-edit`,
  `eval` → `screen-evaluate`, `upload-result` → `screen-3d-results`, `explore` → `screen-explore`, `stream` → `screen-stream`).
  날짜 폴더는 다시 찍으면 이름이 바뀌어서 README가 직접 걸지 않는다. 화면이 달라져 다시 찍었으면 이 여섯 장도 새 그림으로 덮어쓴다.

## 돌리는 법

```bash
# 1. 배포용 빌드를 3100번에 (3000번은 개발 서버 자리)
npm run build
git checkout -- apps/ai_detection_viewer_client/next-env.d.ts
(cd apps/ai_detection_viewer_client && npx next start -p 3100)

# 1-2. (F14) 15절 Stream은 재생 서버가 9090번에 켜져 있어야 찍힌다. scene-0916의 녹화 묶음이 있어야 한다
#      (python scripts/prep_replay.py --scenes scene-0916). 서버가 없으면 그 절의 첫 사실이 `다름`으로 나온다.
(cd apps/replay_server && ./gradlew bootRun)

# 2. 저장소 루트에서 (둘째 인자를 빼면 오늘 날짜, KST)
node scripts/guide/capture.js "$(pwd)" 2026-12-04

# 3. 페이지는 shots.json을 빌드할 때 읽는다: 다시 빌드한 뒤 /guide를 본다

# (F14) 시연 영상을 다시 찍을 때 (화면이 바뀌었을 때만. 재생 서버가 켜져 있어야 한다)
node scripts/guide/record_stream_demo.js "$(pwd)"
```

**그림이 이상하거나 15절이 `다름`이면 (F14):** 기본은 소프트웨어 렌더링이다(어느 컴퓨터에서나 같다). 이 렌더러는 쉬는 코어가 많이
필요해서, 컴퓨터를 쓰는 중에 돌리면 Stream 화면이 초당 20개를 받지 못해 15절의 사실이 `다름`으로 나온다(앱 문제가 아니다).
그때는 앞에 `GUIDE_GL=gpu`를 붙여 그래픽 카드로 그린다: `GUIDE_GL=gpu node scripts/guide/capture.js "$(pwd)"`.
2026-12-08의 그림과 영상은 그렇게 찍었다. 그리고 `next start`는 떠 있는 동안 `public/`에 새로 생긴 파일을 주지 않으니, 영상을
찍은 뒤에는 다시 빌드하고 서버를 다시 켠다.

## `다름`이 나오면

앱이 글과 다르게 움직인다는 뜻이다. 그 절의 글(`src/app/guide/_sections/`)을 사실에 맞게 고치고, 그 절의
`made` 날짜(`_sections/index.ts`)를 바꾼다. 기능 세션을 끝낼 때 한 번 돌린다(HANDOFF 6장).

## 절을 더할 때

1. `sections/sNN_이름.js`: `g.open()`으로 앱을 열고, `g.shoot(page, 'id', { clip, marks })`로 찍고,
   글에 쓸 동작마다 `g.fact('무엇이 어떻다', 참/거짓, 본 값)`. 번호는 `[n, 선택자, { pos, pad }]`.
2. `capture.js`의 `SECTIONS`에 이름을 더한다.
3. `src/app/guide/_sections/`에 글 파일을 쓰고 `index.ts`의 목록에 더한다. 그림은 `<Shot id="…" />`,
   번호의 설명은 `<Look items={[[1, …]]} />`(그림의 번호와 같아야 한다).
