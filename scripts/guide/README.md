# scripts/guide — 사용법 페이지(`/guide`)의 그림과 사실 확인

`/guide`의 그림을 실제 앱에서 찍고, 글에 적은 동작을 하나씩 눌러 확인한다(F13).

- `capture.js` — 절마다 `sections/sNN_*.js`를 차례로 돌린다. 마지막 줄이 `확인 n, 다름 m`.
- `lib.js` — 앱 열기(브라우저 컨텍스트의 `locale`을 늘 정한다: 그림은 `ko-KR` 화면), 그림 찍기(WebP, 번호의 자리), 사실 적기.
- 결과: 그림은 `apps/ai_detection_viewer_client/public/guide/<날짜>/`, 그림 목록과 번호는
  `apps/ai_detection_viewer_client/src/app/guide/_parts/shots.json`, 확인한 사실은 `facts.txt`.
  더 오래된 날짜의 그림 폴더는 지운다(git 기록에는 남는다).

## 돌리는 법

```bash
# 1. 배포용 빌드를 3100번에 (3000번은 개발 서버 자리)
npm run build
git checkout -- apps/ai_detection_viewer_client/next-env.d.ts
(cd apps/ai_detection_viewer_client && npx next start -p 3100)

# 2. 저장소 루트에서 (둘째 인자를 빼면 오늘 날짜, KST)
node scripts/guide/capture.js "$(pwd)" 2026-12-04

# 3. 페이지는 shots.json을 빌드할 때 읽는다: 다시 빌드한 뒤 /guide를 본다
```

## `다름`이 나오면

앱이 글과 다르게 움직인다는 뜻이다. 그 절의 글(`src/app/guide/_sections/`)을 사실에 맞게 고치고, 그 절의
`made` 날짜(`_sections/index.ts`)를 바꾼다. 기능 세션을 끝낼 때 한 번 돌린다(HANDOFF 6장).

## 절을 더할 때

1. `sections/sNN_이름.js`: `g.open()`으로 앱을 열고, `g.shoot(page, 'id', { clip, marks })`로 찍고,
   글에 쓸 동작마다 `g.fact('무엇이 어떻다', 참/거짓, 본 값)`. 번호는 `[n, 선택자, { pos, pad }]`.
2. `capture.js`의 `SECTIONS`에 이름을 더한다.
3. `src/app/guide/_sections/`에 글 파일을 쓰고 `index.ts`의 목록에 더한다. 그림은 `<Shot id="…" />`,
   번호의 설명은 `<Look items={[[1, …]]} />`(그림의 번호와 같아야 한다).
