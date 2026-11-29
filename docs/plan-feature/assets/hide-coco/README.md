# COCO 모드 숨기기 — 시안, 결과 캡처, 확인 스크립트 (2026-11-29)

기능이 아니라 화면 정리다. 사용자가 정했다: "COCO는 없애자. 실제로 숨겨서 안보이게 할것이다." 범위는 **화면에서만
빼기**(코드, 테스트, 샘플 데이터는 그대로)이고, 맨 위 줄은 **시안 C**(버튼 묶음 대신 누를 수 없는 글자 `nuScenes`)다.
결과의 기록은 `.claude/docs/post-mvp-checklist.md`의 "COCO mode hidden" 항목에 있다.

| 파일 | 무엇인가 |
|---|---|
| [compare.html](compare.html) | 맨 위 줄을 같은 자리에서 넘겨 보는 페이지. 1 지금 → 2 시안 A(버튼 하나) → 3 시안 B(통째로 뺌) → 4 시안 C(이름 글자, 채택) → 5 만든 결과. 창 폭 1536 / 1280 / 1100px, 실제 크기 |
| `2026-11-29_mockup/` | 시안 12장(18:18 KST). 고치기 전의 실제 앱(개발 서버)을 띄운 뒤 화면의 요소만 빼거나 바꿔서 찍었다 |
| `2026-11-29_result/` | 고친 뒤의 배포용 빌드(3100번)를 찍은 것 18장과 통과/실패 원문 `hide_checks.txt` |
| `checks/hide.js` | 확인 스크립트(67항목). 실제 앱을 조작해 `PASS` / `FAIL`을 찍는다 |

## 확인 스크립트가 보는 것

1. 창 폭 일곱 가지(1024 ~ 1920px): `COCO` 버튼도 데이터셋 스위처도 `COCO`라는 글자도 없다 / 맨 위 줄에 `nuScenes`가 보이고
   잘리지 않고 버튼이 아니다 / `MEASURED` 배지 바로 앞(1280px부터는 앱 이름 뒤)에 있다 / 맨 위 줄이 한 줄이고 페이지 스크롤이 없다.
2. 화면의 상태마다(1536px과 1024px): Evaluate, Sample check, Report, Explore, 박스를 고른 Review, 박스 편집 화면, 연습 모드,
   다른 장면.
3. `nuScenes`는 누를 것이 아니다: Tab으로 닿지 않고, 눌러도 아무 일이 없고, 마우스를 올리면 `Dataset`이라고 뜬다.
4. 앱이 COCO 파일을 받지 않는다. 파일은 서버에 그대로 있다(`/sample-data/sample.json`이 200으로 답한다. 지우지 않았다는 확인이다).
5. 데이터가 오기 전과 오지 않을 때(HTTP 500)에도 이름이 있고 COCO로 가는 길이 없다.
6. 좁은 창(390, 768px): 이름이 보이고 가로 스크롤이 없다.

## 돌리는 방법

배포용 빌드를 3100번에 띄운 뒤(방법은 `../F8/checks/README.md`와 같다) 저장소 루트에서:

```bash
node docs/plan-feature/assets/hide-coco/checks/hide.js "$(pwd)" /tmp/hide-coco-checks
```

마지막 줄이 `hide: 67 / 67 passed` 모양이면 통과다. 캡처는 둘째 인자의 `shots/`에 쓴다.

## COCO를 다시 보이게 하려면

`apps/ai_detection_viewer_client/src/components/header/Header.tsx`의 `DATASETS`에 `{ id: 'coco', label: 'COCO' }`를 다시 넣는다.
목록이 둘이 되면 버튼 묶음이 다시 그려진다. 다만 숨긴 뒤로는 COCO 화면을 확인하는 스크립트가 없으므로, 다시 켜기 전에
직접 눌러 본다.
