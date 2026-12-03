# Edge Case Log — usage findings fixed, fourth round (box editing: #24, #28, #25, #26)

> Cases found on 2026-12-02 – 03 while fixing the four box-editing findings of the usage session
> (HANDOFF ch.10 "사. 박스 수정"): #24 (an edited box stays "rejected" and nothing says it is done),
> #28 (the practice answer key is hidden again every time the editor is opened), #25 (the arrow keys
> move along the SCREEN, not the box), #26 (Length / Width say nothing about which edges they are).
> See `post-mvp-checklist.md` → "Usage findings fixed — fourth round", `architecture.md` →
> "Box editing, fourth round of usage fixes", and `docs/plan-feature/assets/fix-usage-4/`
> (`compare.html`, `checks/`). Not a feature, so the file has no F number.

## Context

- Affected modules: `lib/review/rejected` (`rejectedLeft`, `countRejectedLeft`), `lib/review/progress`,
  `lib/review/closeness` (`boxCloseness`, `closenessParts`, `distanceTone`), `lib/editing/elevation`
  (`nudgeInElevation`), `lib/editing/arrange` (`elevationKeysLine`), `lib/editing/size-edges` (new),
  `components/review` (`ReviewProgress`, `useRejectedWalk`, `PracticeScoreCard`), `components/box-edit`
  (`EditBar`, `EditPanel`, `EditViews`, `ElevationView`, `BevEditor`, `useBoxEditor`), `app/page.tsx`.
- Everything was run on the **production build** (`npm run build`, `npx next start -p 3100`),
  headless Chromium (Playwright, software GL), in a browser context of the script's own.
- Checks: `a` 59 items (#24), `b` 35 (#28), `c` 54 (#25), `d` 66 (#26) — 214, all passed on the
  build they were written for. Each also measures five window sizes (1536×700, 1400×700, 1280×720,
  1152×720, 1024×768) for cut text, overlap and one-line bars.

---

## Case 1 — The size name lay on the legend at 1536 px in the side-by-side layout (found by the new check; fixed)

**Symptom.** The first run of `d` failed two items: at 1536×700 with the 3D view beside the editor
("split"), "Length 1.34 m" (bicycle rack) and "Width 2.88 m" (oblique bus) were drawn over the
top view's legend in its bottom-left corner.

**Root cause.** The name had ONE fixed place (behind the box for Width, beside the right-facing side
for Length). In the split layout the top view is only 315 px tall and the box nearly fills it, so
"behind the box" was the bottom of the view — where the legend is. The size of the name was also an
estimate (84 × 20 px), not its real size.

**Fix.** `sizeEdgesOf` gives four candidate places (the edge's own two, then the other two edges);
`placeSizeLabel` takes the first one whose rectangle is inside the view, clear of every text
overlay of the view (measured each render: the name tag, compass, legend, scale bar…), clear of the
rotate knob, and not touching the box. If none is clear the first place is used (a name over
something beats no name). The name's size is measured after it is drawn. Pure function, five tests.

**How it was found.** `d` checks the name's rectangle against every other text of the view, the box
polygon and the knob, at five window sizes × two layouts × two boxes — the mock-up had been drawn at
one layout.

## Case 2 — The mock-up's hint for the front view had its directions the wrong way round (fixed before building)

**Symptom.** The mock-up said "side view: ↑ ↓ down / up" and "front view: ← → left / right".
Built that way, → in the front view would have moved the box to ITS right — which is the LEFT of
the screen, because the front view looks AT the box's front.

**Fix.** The keys follow the screen of the view under the pointer: → moves toward the view's right.
In the front view that is the box's LEFT, so the line reads "← → right / left · ↑ ↓ up / down",
and the box's tooltip says why ("this view faces the box, so its right side is on your left").
Reported to the user when #25 was shown.

**How it was found.** Writing the test for `nudgeInElevation` ("→ moves the box where the screen's
→ points") before the component.

## Case 3 — A key that came 0.4 s too early could have "passed" without anything being checked (script mistake; fixed)

**Symptom.** C-27 checks that an arrow key within 0.4 s of a box becoming the one edited is not
taken. A key that is never delivered at all (pointer not over the view, editor not focused) also
moves nothing — the item would pass even if the guard were broken.

**Fix.** C-27b presses the same key after 0.4 s and requires the move (5 cm up, as the side view
under the pointer says). An item that only proves "nothing happened" now always has a partner that
proves "something can happen here".

## Case 4 — A hovered or focused element that disappears never says it was left (designed in)

**Symptom (anticipated).** The lit size edges come from "pointer is over the Width field" / "the
Width field has focus"; the marked side / front view comes from "pointer is over this view". `V`
removes or rebuilds the views, `Done` removes the panel, and an element that is removed fires no
`pointerleave` and no `blur`.

**Fix.** Each reporter keeps what it last reported in a ref and reports "left" from its unmount
cleanup (`ElevationView`, the size fields of `EditPanel`). `useBoxEditor` also resets the three
states when the editor closes. D-16 (closed while Width was hovered, opened again: nothing lit) and
C-23 / C-25 check it.

## Case 5 — The rejected walk had to skip edited boxes without changing what "rejected" means (designed in)

**Symptom (in the reproduction).** After an edit, "Rejected 1 / 1" and the top bar's "1 rejected"
did not move; N / P kept returning to boxes already fixed.

**Fix.** The verdict stays `rejected` (the label WAS wrong; the review store is not touched — A-08).
What changed is a second count, "left" = rejected and not edited yet: `· 2 left` after the count in
the top bar and in the edit bar, `(2 not edited yet)` in the tooltip, green at `· 0 left`. N / P,
‹ › and the top bar's button walk only the boxes left; at 0 left the button is plain text and ‹ ›
are off. "Revert to label" makes a box left again (A-19).

---

## Checked, no change needed

- A key pressed right after the top bar's jump to the next box left (within 0.4 s) is not taken
  (A-15) — the existing guard (MIN_LOOK_MS) covers the new jump.
- An edit on a box that is NOT rejected does not change "left" (A-21); practice mode shows no "left"
  (A-22: nothing is rejected in the practice scope).
- A double click on "Reveal answers" is two toggles, as before (B-16). Another frame hides the key
  again, as before (B-17); the same frame visited again stays hidden (B-18).
- Four quick → in a side view are ONE undo step (C-19), as the top view's keys were.
- The keys never change the heading (C-13).
- Typing in Length moves the lit edges and the name with the preview; nothing is stored until Enter
  (D-13). Esc in the field puts the number back and leaves the editor open (D-14).
- Height, Heading and Lift light nothing (D-15).
- Every bar stays one line, nothing cut, at five sizes, also with "1000 rejected · 1000 left" and
  with "Not saved" (A-W, A-N).

## Script and process mistakes (so the next session does not repeat them)

- **The production server outlives `TaskStop`.** Stopping the background `npx next start` leaves its
  node child listening on 3100 (more than once this session). Before the next build: find the owner of
  the port (`Get-NetTCPConnection`, then the parent chain), compare its start time with the task's,
  and stop the outer bash PID with `taskkill /T /F` — only when it is your own.
- **A check script run from PowerShell cannot find Playwright** (`Cannot find module
  './node_modules/playwright'`). Run it from Bash with `"$(pwd -W)"` as the repository argument.
- **Five old scripts were stale after #24 / #28** (11 of the regression's 12 failures): they pinned the
  top bar's text without `· 1 left`, the tooltip without `(N not edited yet)`, answers hidden again
  after the editor, and the F8 walk coming BACK to the edited car (`f.js` then waited for a row that
  was not on screen and timed out). Only their expectations were changed; the list is in
  `docs/plan-feature/assets/fix-usage-4/README.md`. A change to what the walk visits will break any
  script that walks after an edit — check the walk's scripts first.

## Could not be verified

- **F10 C-62 (a 1.07 GB file read without a drawing gap of 100 ms or more) failed twice: 133 ms,
  150 ms.** That night every file read was about 13× slower (225 MB: 1.0 s → 13–14 s; 1.07 GB:
  4.3 s → 60–66 s), with 2 GB of 16 GB RAM free (the user's own browser held about 5 GB); the
  reading code is not in this session's diff. Counted as the machine, but not checked against a
  build of `main` on the same machine — rerun C-62 on a quiet machine before trusting either way.
  **Rerun 2026-12-03 10:21 (`33aab07`, production build): F10 `c.js` 84 / 84, C-62 passed (1.07 GB in 11.8 s, longest gap
  67 ms).** The machine was still slow (in that run the 225 MB file took 18.9 s, gap 233 ms, a NOTE and not a check), so
  the same 225 MB file was read alternately on this build and on Live (`58aaf5d` = `main`), three times each: 5.1 / 5.7 /
  5.4 s against 5.9 / 5.7 / 5.7 s, longest gap 42–45 ms against 35–42 ms. No difference large enough to blame the branch;
  both are slower than the recorded 1.0 s. Why the machine is slow is not known (2.7 GB of RAM free, paging, C: nearly full).
  Record: `assets/fix-usage-4/2026-12-02_result/c62_rerun_2026-12-03.txt`.

- C-23 "after V the marked view is exactly the one under the pointer" ran with the pointer over the
  TOP view, so the case "the hovered side view is removed by V" was covered only by the code path
  (Case 4), not by a check that ended with the pointer over a side view.
- The user's browser, a real GPU, a touch device, tooltips as they look on hover.

## Known limits

- **While Width is lit, the sky (front) edge is under the amber one** — the tooltip says "as long as
  the sky (front) edge", and that sky colour is what is covered while pointing. Before pointing it
  is sky, and the rotate knob is still on the front.
- **The size name can sit next to another edge** when the edge's own places are blocked (bus, 1536
  split: behind is the legend, in front the knob — "Width 2.88 m" is beside the long side). The lit
  edges still say which edges are meant.
- The arrow keys follow the view under the POINTER. With the pointer over the panel or outside the
  views they are the top view's, as before. A keyboard-only user has only the top view's keys.
- "Left" counts the current scope only (real annotations); an edited box stays `rejected` in the
  export (`review@3` unchanged) — "done" is derived from "has an edit", not stored.

<!-- KO (move to a localized file)
# 엣지 케이스 기록 — 사용법 세션에서 찾은 것 고치기, 네 번째 (박스 수정: 24, 28, 25, 26)

> 2026-12-02 ~ 03, 사용법 세션에서 찾은 박스 수정 네 가지를 고치며 찾은 것: 24번(고친 박스가 반려로 남고 끝났다는 표시가 없다),
> 28번(연습 모드의 답이 편집 화면을 열 때마다 다시 가려진다), 25번(화살표 키가 박스가 아니라 화면의 방향으로 옮긴다), 26번(Length /
> Width가 어느 변인지 말하지 않는다). 체크리스트의 "Usage findings fixed — fourth round", 구조 문서의 "Box editing, fourth
> round of usage fixes", `docs/plan-feature/assets/fix-usage-4/`. 기능이 아니라 F 번호가 없다.

## 맥락
- 배포용 빌드(3100번), 헤드리스 크로미움(소프트웨어 그리기). 확인 `a` 59(24번), `b` 35(28번), `c` 54(25번), `d` 66(26번) = 214, 창 다섯 가지.

## Case 1 — 1536px 나란히 보기에서 크기 이름표가 범례 위에 놓였다 (새 확인이 찾음, 고침)
- 증상: `d`의 첫 실행에서 2개 실패. 1536×700 나란히 보기에서 `Length 1.34 m`(거치대)와 `Width 2.88 m`(비스듬한 버스)가 위에서 본 화면 왼쪽 아래의 범례를 덮었다.
- 원인: 이름표의 자리가 하나로 정해져 있었다(Width는 박스 뒤, Length는 오른쪽을 보는 옆). 나란히 보기에서는 위에서 본 화면이 315px로 낮아 박스가 화면을 거의 채우고, "박스 뒤"가 화면 맨 아래 = 범례 자리였다. 이름표 크기도 어림값이었다.
- 고침: 후보 자리 넷(그 변의 둘, 그다음 다른 변 둘) 가운데 화면 안이고, 화면의 다른 글자(매번 잰 자리)·회전 손잡이와 겹치지 않고, 박스에 닿지 않는 첫 자리(`placeSizeLabel`, 테스트 5개). 다 막히면 첫 자리. 이름표 크기는 그린 뒤 잰다.

## Case 2 — 시안의 앞 화면 안내가 방향이 거꾸로였다 (만들기 전에 고침)
- 시안: 옆 "↑ ↓ down / up", 앞 "← → left / right". 앞 화면은 박스의 앞을 마주 보므로 화면의 →는 박스의 왼쪽이다.
- 고침: 키는 포인터 아래 화면의 방향을 따른다. 앞 화면 안내는 "← → right / left · ↑ ↓ up / down", 툴팁에 이유. 25번을 보일 때 사용자에게 알렸다.

## Case 3 — 0.4초 안의 키 확인이 아무것도 안 보고 통과할 수 있었다 (스크립트 실수, 고침)
- C-27은 "움직이지 않음"만 본다. 키가 아예 전달되지 않아도 통과한다. C-27b로 0.4초 뒤의 같은 키가 움직이는 것까지 본다.

## Case 4 — 포인터가 올라가 있거나 커서가 든 요소가 사라지면 "떠났다"를 말하지 않는다 (설계에 넣음)
- `V`, `Done`이 화면과 패널을 지운다. 지워지는 요소는 `pointerleave`, `blur`를 내지 않는다. 마지막으로 알린 값을 ref에 두고 언마운트 정리에서 "떠났다"를 알린다. 편집기를 닫으면 상태 셋을 비운다(D-16, C-23, C-25).

## Case 5 — 반려의 뜻을 바꾸지 않고 고친 박스를 건너뛰게 했다 (설계에 넣음)
- 판정은 `rejected` 그대로(라벨이 틀렸던 사실은 남는다. 저장소를 건드리지 않는다: A-08). 새 숫자 "left" = 반려했고 아직 고치지 않은 박스. N / P, ‹ ›, 맨 위 줄 버튼은 left만 넘긴다. 0이면 초록, 버튼은 글자가 되고 ‹ ›는 꺼진다. `Revert to label`이면 다시 left.

## 확인했고 고칠 것이 없던 것
- 맨 위 줄로 건너뛴 직후 0.4초 안의 키는 받지 않는다(A-15) / 반려하지 않은 박스를 고쳐도 left는 그대로(A-21) / 연습 모드에는 left가 없다(A-22) / `Reveal answers` 더블 클릭은 두 번 바뀜, 다른 프레임에 가면 가려짐(전과 같다) / 옆 화면의 빠른 → 네 번은 실행 취소 한 번(C-19) / 키는 방향을 바꾸지 않는다(C-13) / Length를 치는 동안 변과 이름표가 미리보기를 따른다, 저장은 Enter(D-13) / 칸에서 Esc는 숫자를 되돌리고 편집기는 열린 채(D-14) / 높이·방향·위아래는 아무것도 켜지 않는다(D-15) / 창 다섯에서 줄이 한 줄이고 잘리지 않는다.

## 스크립트와 절차의 실수
- `TaskStop`으로 끈 배포 서버의 node가 3100번에 남는다(이번 세션에 여러 번). 포트 주인과 시작 시각을 보고 내 것일 때만 바깥 bash를 `taskkill /T /F`.
- 확인 스크립트를 PowerShell에서 돌리면 Playwright를 못 찾는다. Bash에서 `"$(pwd -W)"`로.
- 24 · 28번 뒤에 옛 스크립트 다섯이 낡았다(회귀 실패 12개 가운데 11개): `· 1 left`가 없는 맨 위 줄, `(N not edited yet)`가 없는 툴팁, 편집 뒤 다시 숨는 답, 고친 차로 돌아오는 F8 걸음(`f.js`는 화면에 없는 줄을 기다리다 시간 초과). 기대값만 고쳤다(목록: `assets/fix-usage-4/README.md`). 걸음이 무엇을 지나는지 바꾸면 편집 뒤에 걷는 스크립트가 깨진다.

## 확인하지 못한 것
- **F10 C-62(1.07GB 파일을 읽는 동안 100ms 넘게 멈추지 않음)가 두 번 실패(133ms, 150ms).** 그날 밤 파일 읽기가 모두 약 13배 느렸다(225MB 1.0초 → 13~14초, 1.07GB 4.3초 → 60~66초, 남은 메모리 2GB / 16GB, 사용자의 브라우저가 약 5GB). 읽는 코드는 이번 변경에 없다. 컴퓨터 탓으로 보았지만 같은 컴퓨터에서 `main`의 빌드와 견주지는 않았다. **2026-12-03 10:21에 다시 돌림(`33aab07`): `c.js` 84 / 84, C-62 통과(1.07GB 11.8초, 가장 긴 간격 67ms).** 컴퓨터는 여전히 느렸다(같은 실행의 225MB가 18.9초, 간격 233ms. 확인 항목이 아니라 메모). 그래서 225MB 파일을 이 빌드와 Live(`58aaf5d` = `main`)에서 번갈아 세 번씩 쟀다: 5.1 / 5.7 / 5.4초 대 5.9 / 5.7 / 5.7초, 가장 긴 간격 42 ~ 45ms 대 35 ~ 42ms. 브랜치 탓이라고 볼 차이가 없다. 둘 다 기록(1.0초)보다 느리고, 컴퓨터가 왜 느린지는 모른다.
- C-23은 포인터가 위에서 본 화면 위에 있는 채로 돌았다. "포인터가 올라간 옆 화면이 `V`로 지워지는 경우"는 코드(Case 4)로만 막혀 있다.
- 사용자의 브라우저, 실제 GPU, 터치, 툴팁이 뜨는 모습.

## 알려진 한계
- Width가 켜진 동안 하늘색 앞 모서리가 호박색에 덮인다(툴팁은 "하늘색 변의 길이"라고 하는데).
- 그 변의 자리가 막히면 이름표가 다른 변 옆에 붙는다(버스 · 1536 나란히 보기).
- 화살표 키는 포인터 아래 화면을 따른다. 키보드만 쓰면 위에서 본 화면의 키뿐이다.
- left는 지금 범위(실제 라벨)만 센다. 내보내기에서 고친 박스는 여전히 `rejected`다(`review@3` 그대로). "끝남"은 저장하지 않고 "수정이 있다"에서 계산한다.
-->
