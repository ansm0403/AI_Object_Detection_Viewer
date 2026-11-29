# 사용법 세션에서 찾은 것 고치기 — 시안, 결과 캡처, 확인 스크립트 (2026-11-29)

사용법 세션에서 찾은 49가지(`docs/plan-feature/HANDOFF.md` 10장) 가운데 먼저 고치기로 한 아홉 가지의 기록이다.
기능이 아니라서 F 번호가 없다. 결과는 `.claude/docs/post-mvp-checklist.md`의 "Usage findings fixed",
구조는 `.claude/docs/architecture.md`의 "Records in and out", 경계 사례는 `docs/edgecases/Edge_usage-fixes.md`.

| 폴더 / 파일 | 무엇인가 |
|---|---|
| `compare.html` | 넘겨 보는 페이지. 단계별 결과(실제 앱)와 만들기 전의 시안(점선 버튼)을 실제 크기로 본다. `←` `→` |
| `2026-11-29_mockup/` | 시안 11장. 실제 앱 위에 요소를 끼워 넣어 찍은 것(`checks/mock.js`). 숫자는 예시다 |
| `2026-11-29_a/` ~ `2026-11-29_e/` | 단계별 결과 캡처와 그 단계 스크립트의 결과(`a.txt` 등). 마지막 빌드에서 다시 찍었다 |
| `2026-11-29_result/regression_summary.txt` | 빌드마다 돌린 스크립트와 결과, 실패의 원인 |
| `checks/` | 확인 스크립트 (아래) |

## 확인 스크립트

실제 앱(배포용 빌드, 3100번)을 스크립트가 띄운 새 브라우저(빈 저장소)로 조작해 항목마다 `PASS` / `FAIL`을 찍는다.
**그 단계 시점의 화면을 기준으로 한다.** 뒤에서 화면의 글자를 바꾸면 낡는다.

| 파일 | 확인하는 것 | 항목 |
|---|---|---|
| `lib.js` | 공통 도구: 새 브라우저 띄우기, 저장값 읽기(`scopes`, `scopeJson`), 파일 고르기(`chooseFile`), 불러오기 창 읽기(`dialog`) | |
| `a.js` | 19번(새로 고침해도 연습 모드가 남는다: 탭 단위, 새로 고치는 동안 실제 박스가 뜨지 않는지, 저장소가 막혔을 때), 20번(0.4초가 지나야 판정을 받는다: 연타, `A` 다음 `R`, 버튼, 프레임 전환, 한글 입력, 막으면 안 되는 것), 문서 3건 | 41 |
| `b.js` | 45번(지우는 항목의 이름, 범위, 누른 뒤의 세 줄, 연습 모드, 지우는 동작이 그대로인지, 1024 / 1280px) | 26 |
| `c.js` | 44번(검수 파일 불러오기: 창의 글자와 숫자, 고르기만 해서는 안 쓰는지, 지운 뒤 되살린 저장값이 원래와 같은지, 채우기 / 바꾸기, 쓸 수 없는 줄, 거절되는 파일, 연습과 실제가 섞이지 않는지, 빈 브라우저, 장면이 덜 받아졌을 때, 저장이 막혔을 때, 사용자의 백업 파일) | 53 |
| `d.js` | 35 · 46번(표본 검수의 메뉴: 내려받기, 전부 지우기, 불러오기, 저장소의 판정 파일 100개가 83 / 5 / 12로 돌아오는지, 내보내기 → 지우기 → 연습 → 불러오기, 거절되는 파일, 1024px, 표본이 아직 없을 때, 사용자의 표본 파일) | 43 |
| `e.js` | 엣지(편집 화면이 열린 채 불러오기, `Import` 더블 클릭, 창 밖 클릭, 탭 두 개, Enter, 390px, 높이 420px) | 13 |
| `mock.js` | 확인이 아니라 **시안을 찍는 스크립트**다. 고친 뒤의 앱에서는 돌지 않는다(옛 글자 `Reset reviews`를 찾는다). 어떻게 그렸는지의 기록으로 둔다 | |

합계 176항목.

## 돌리는 방법

1. 배포용 빌드를 **3100번 포트**에 띄운다(3000번은 개발 서버 자리다).

   ```bash
   npm run build                       # 저장소 루트에서
   cd apps/ai_detection_viewer_client
   npx next start -p 3100
   ```

   빌드가 `next-env.d.ts`를 바꾸면 되돌린다(`git checkout -- apps/ai_detection_viewer_client/next-env.d.ts`).

2. 저장소 루트에서 돌린다. 첫 인자는 저장소 루트, 둘째 인자는 캡처와 결과를 쓸 폴더다.

   ```bash
   node docs/plan-feature/assets/fix-usage/checks/a.js "$(pwd -W)" /tmp/fix-usage/a
   node docs/plan-feature/assets/fix-usage/checks/b.js "$(pwd -W)" /tmp/fix-usage/b
   node docs/plan-feature/assets/fix-usage/checks/c.js "$(pwd -W)" /tmp/fix-usage/c [검수 내보내기 파일]
   node docs/plan-feature/assets/fix-usage/checks/d.js "$(pwd -W)" /tmp/fix-usage/d [표본 내보내기 파일]
   node docs/plan-feature/assets/fix-usage/checks/e.js "$(pwd -W)" /tmp/fix-usage/e
   ```

   `c.js`와 `d.js`의 셋째 인자는 없어도 된다. 주면 **그 파일을 읽기만 해서** 불러오기를 확인한다(C-50 ~ 52,
   D-39 ~ 42. 전후의 바이트가 같은지도 항목으로 찍는다). 없으면 그 항목들을 건너뛴다.

   마지막 줄이 `c: 53 passed, 0 failed` 모양이면 통과다.

## 알아 둘 것

- **묶어 돌리는 동안에는 스크립트를 고치지 않는다.** 차례가 올 때 파일을 읽으므로 새 스크립트가 옛 빌드를 검사하게 된다
  (이번에 F8 `e.js`가 그렇게 멈췄다).
- 불러오기의 파일 입력은 `input[aria-label="Import a JSON export"]`다. 숨겨져 있지만 `setInputFiles`로 넣을 수 있다.
- "되살아났다"는 개수가 아니라 저장값의 문자열을 통째로 비교해 확인한다(`scopeJson`).
- 단위 테스트는 브라우저 스크립트가 돌지 않을 때 센다(무거운 테스트가 5초 제한을 넘는다).
- 스크립트가 통과해도 캡처를 눈으로 본다. 이번에 그렇게 찾은 것: 불러오기 창의 표 머리글이 두 줄로 꺾인 것.

## 2026-11-30에 고친 것 (찾은 것 고치기 2)

다음 묶음(`../fix-usage-2/`)이 화면의 글자를 바꿔서 이 폴더의 스크립트 다섯을 고쳤다. 확인하는 내용은 그대로다.

| 스크립트 | 무엇을 | 왜 |
|---|---|---|
| `a.js` | 타임라인 버튼을 `Reset`이라는 글자로 찾던 두 줄 → `First frame` | 버튼 이름이 `↺ First frame`이 됐다 |
| `c.js` `e.js` | 맨 위 줄 글자를 통째로 비교하던 세 항목에 `· this scene` | `Reviewed n / N · this scene` |
| `b.js` `c.js` | 메뉴 항목 `Download JSON for tools` → `Download JSON all 10 scenes · for tools` (CSV도) | 내려받기 항목이 파일의 범위를 말한다 |
| `b.js` `d.js` | `Exit sample check`를 글자 전체로 찾던 세 곳 | 버튼 뒤에 `Esc`가 붙었다 |

`mock.js`는 그대로다(고친 뒤의 앱에서는 돌지 않는다).
