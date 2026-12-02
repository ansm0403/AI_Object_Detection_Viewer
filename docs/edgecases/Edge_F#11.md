# Edge Case Log F#11 — The side view and the front view of the box editor

Feature: `post-mvp-checklist.md` → F11. Design: `docs/plan-feature/F11_side_front_editor.md`.
Structure: `architecture.md` → "Side and front views (F11)". Checks:
`docs/plan-feature/assets/F11/checks/` (`a.js` 99, `b.js` 27, `edge.js` 20 items).

## Context

F11 (2026-12-02) puts two more views next to the top-view editor — the box seen from its side and
from its front — so that its height and how high it sits are dragged instead of typed. The cases
below came from three places: the mock-ups drawn on the running app before anything was built, a
reading of the code before the edge script was written, and the edge script itself (conditions
the step checks had not tried).

**(Later the same day the full regression WAS run — Case 4 and Case 5 below, and the checklist.
The paragraph that follows is what was true when the first part of this log was written.)**

**Not run when this was written: the full regression (36 older scripts, about 67 minutes) and the
eight F8 scripts on the new layout.** The user asked to hold the regression ("회귀는 우선 기다리고
문서까지만"). Until it is run, "nothing older broke" is not a checked statement — see "Could not be
verified".

## Case 1 — `V` pressed while a handle is held would have left the drag without an end (fixed before it was shown)

**Symptom (not observed on screen; found by reading).** Hold the top edge of the side view, press
`V`. The editor switches between "column on the right" and "strip below", and F11 re-creates the
three views when that arrangement flips. The view the pointer was captured by is gone, so its
`pointerup` never arrives: the editor keeps waiting for the release, the draft stays on the box,
and every later drag is refused ("one gesture at a time").

**Root cause.** Before F11 the switch only resized the top view; F11 keys the views by the
arrangement so that each fits itself to the box in its new cell. A remount during a drag was a
case the old code could not have.

**Found by.** Reading `EditViews` against `useBoxEditor`'s gesture refs while listing what the
edge script should try — before the script existed.

**Fix.** Two guards, either of which is enough: `useBoxEditor.toggleView` does nothing while a
handle is held, and a view that unmounts while its handle is held calls `onDragCancel`
(`BevEditor`, `ElevationView`). The second covers a window resized across the 600 px threshold.

**Locked by.** `edge.js` E-01 … E-03 (V during a drag: not switched, stored once on release, the
next drag works), E-04 / E-05 (Esc during a drag: closed, nothing stored, a drag works after
reopening), E-50 / E-51 (the arrangement flipped by resizing the window).

## Case 2 — Two things the mock-ups showed before anything was built (designed around)

- **The name tag and the note lay on top of each other in a narrow view.** At 1024×768 and at
  1152×720 with the 3D view next to the editor the side view is 154 / 186 px wide; "Side view" and
  "front of the box →" overlapped, and "length 12.09 × height 3.42 m" touched the edge. A view
  under 200 px has no note (the sky edge says which end is the front) and writes "12.09 × 3.42 m"
  (`ELEVATION_NOTE_MIN_WIDTH`, `elevationSizeLine`).
- **The 12 m bus ran out of the top view** when the views went below it: the top view had been
  fitted for the cell it had before. The views are re-created on a flip of the arrangement and fit
  themselves again (`a.js` A-50 … A-52).

The width BETWEEN the three reference sizes (1152×720) was where the overlap showed a second time;
1024 alone would have looked like a one-off.

## Case 3 — A box too thin to grab by its edges (handled)

**Symptom.** A box 0.10 m high is two pixels tall in a fitted view. Its top and bottom edge cannot
be told apart, and a press meant for one would take the other.

**Handling.** Below 18 px on screen only the box itself is offered (`lift`), and the view says
"Zoom in for the edges"; zoomed in, both edges come back (`edge.js` E-07 / E-08). The same idea
as the top view's "Zoom in to resize or turn the box". The hint was not in the design.

## Case 4 — The scale bar ran into the legend of the top view (fixed; found by the full regression)

**Symptom.** 1440×900 (and 1920×1080) with the 3D view next to the editor: the scale bar in the
bottom right corner of the top view lay 2–10 px over the legend in the bottom left.

**Root cause.** The legend with its two operating lines is 386 px wide and leaves 120 px for the
scale bar, whose length follows the zoom (68–121 px). Before F11 the top view at that size was
504×708 and its fit gave an 89 px bar. With the side / front views below it the top view is
504×480, fitted to a different zoom — a 112–114 px bar. The margin had always been thin; F11 used
it up.

**Found by.** An F8 check written three features ago ("the legend and the scale bar do not
overlap", `F8/checks/b.js`) — the only failure of the full regression. None of F11's own checks
looked at the top view's legend. **An old script caught a new fault again** (as in the third
round of usage fixes).

**Fix.** The two operating lines are shown from 540 px (`LEGEND_OPERATING_MIN_WIDTH`,
`BevEditor`), where the legend and the longest bar fit side by side. Measured before and after
over 5 windows × 4 boxes × 2 views: 3 overlaps → 0.

## Case 5 — One check failed twice and then never again (open)

`edge.js` E-50 (the window made 1536×700 from 2560×1300 with the editor open) failed in two
consecutive runs on the build with the fix of Case 4, then passed five times; a probe of the same
scene printed every condition six times, all as expected. Which condition had failed is unknown
(the check now prints them). The failing runs were slow — the machine was busy. A possible
mechanism, not reproduced: a view created while the window is still changing size keeps a fit
made for the wrong size. **If it fails again, read the printed conditions first.**

## Checked, no change needed (edge review)

- **A double click on an edge** changes nothing and stores nothing.
- **Playing** (Play pressed with the editor open): both views are locked like the top view, free
  again after Pause.
- **Another frame under the open editor:** the views show the same object's box of that frame,
  fitted, with that frame's points counted. **A frame the object has no box in:** the two views
  stay in place with their names and draw nothing; the top view and the panel say why.
- **The frame's points cannot be fetched:** the box is drawn without points (0, not a guess), the
  views are not locked, the height can still be dragged.
- **The practice set:** a drag is stored with the practice edits only; the outline is the practice
  label's.
- **Window sizes:** 2560×1300 (a column even with the 3D view next to the editor) → 1536×700 (a
  strip) on the same 3D canvas; 1024×600 adds no page scroll to what that window already had;
  390 px lays the views in a strip and nothing runs out sideways.
- **The limits** (step C): a top edge dragged below the bottom stops at 0.10 m; a box dragged
  further than 20 m stops at 20.00, the limit of the "Up/down" field.
- **A number typed and, without Enter, a drag in the side view:** both are kept, as two undo steps
  (the Edge_F#8 Case 11 rule holds for the new views).

## Script mistakes (so the next session does not repeat them)

- **A "drag the background" that pressed on the box.** `a.js` zoomed the side view four wheel
  steps and then pressed near its lower left corner to pan. Zoomed that far the box filled the
  view; the press took the box and LIFTED it. Four items failed, the last three only because the
  box now carried an edit (a chain: only the first failure was real). The check now zooms two
  steps and presses below the box. **The app was right; a zoomed view may have no background.**
- `edge.js` passed on its first run (20 / 20), as did `b.js` (27 / 27). A first-run pass says
  the checks agree with the app, not that they would have caught a fault: E-01 was never run
  against the code before the fix of Case 1.

## Could not be verified

- ~~That nothing older broke.~~ **Checked later the same day: 1,938 / 1,939, see Case 4.** What
  was written before: The full regression was not run (the user's decision, above). The
  top view is narrower now; the F8 scripts find it by `section[aria-label="Top view"]` and
  `svg[aria-label="Top view of the frame"]`, both kept — but any item that reads its width, or the
  operating hints at 1024 px in focus view (the top view is 392 px there, under the 460 px the
  hints need: `F8/checks/d.js` reads `legend-keys`), may fail as a stale expectation.
- **Frame times while dragging.** The design named this as a risk (three canvases repainted per
  move). The per-box computation was measured (0.026 ms median); the frame time on screen was NOT
  measured with and without the new views.
- The user's own browser and GPU; a touch screen (the views use pointer events and
  `touch-action: none`, never tried with a finger).

## Known limits

- **Most boxes have almost no points in these views.** The app carries a thinned copy of the
  sweep: of 18,538 shipped boxes, 67 % have fewer than 5 points inside and 24 % have none. On such
  a box the views are a handle for the height, not a fit against points; the photos stay the
  evidence. Nothing on screen claims otherwise.
- The views change the vertical numbers only. A box that is off along its length is moved in the
  top view.
- The outline of the label is its SILHOUETTE in the view of the edited box: exact in height; once
  the box has been turned, wider than the label's own length or width.
- A view zoomed until the box fills it has no background to pan (the same as the top view).
- The three views zoom separately.

<!-- KO (move to a localized file)
# 엣지 케이스 기록 F#11 — 편집 화면의 옆 / 앞 화면

기능: `post-mvp-checklist.md`의 F11. 설계: `docs/plan-feature/F11_side_front_editor.md`. 구조: `architecture.md`의
"Side and front views (F11)". 확인 스크립트: `docs/plan-feature/assets/F11/checks/`(`a.js` 99, `b.js` 27, `edge.js` 20항목).

## 배경

F11(2026-12-02)은 위에서 본 편집 화면 옆에 박스를 옆과 앞에서 본 화면 둘을 더해, 높이와 위아래 자리를 숫자가 아니라 끌어서
고치게 한다. 아래의 경우들은 세 곳에서 나왔다: 만들기 전에 실제 앱 위에 그린 시안, 엣지 스크립트를 쓰기 전에 코드를 읽은 것,
엣지 스크립트(단계 확인에서 해 보지 않은 조건).

**이 문서를 쓸 때 돌리지 않은 것: 전체 회귀(옛 스크립트 36개, 약 67분)와 새 배치에서의 F8 스크립트 여덟 개.** 사용자가 회귀를
미루라고 했다("회귀는 우선 기다리고 문서까지만"). 돌리기 전에는 "옛것이 깨지지 않았다"는 확인된 말이 아니다("확인하지 못한 것").

## Case 1 — 손잡이를 잡은 채 `V`를 누르면 끌기가 끝나지 않을 뻔했다 (보이기 전에 고침)

**증상(화면에서 본 것이 아니다. 읽어서 찾았다).** 옆 화면의 윗변을 잡은 채 `V`를 누른다. 편집 화면이 "오른쪽 세로"와 "아래 가로"
사이를 오가고, F11은 그 배치가 바뀔 때 세 화면을 새로 만든다. 포인터를 잡고 있던 화면이 사라지므로 놓는 신호가 오지 않는다:
편집 훅은 놓기를 계속 기다리고, 초안이 박스에 남고, 그 뒤의 끌기는 모두 거절된다("한 번에 하나").

**원인.** F11 전에는 보기를 바꿔도 위에서 본 화면의 크기만 바뀌었다. F11은 화면마다 새 칸에서 박스에 다시 맞도록 배치를 열쇠로
삼아 새로 만든다. 끄는 도중에 화면이 새로 만들어지는 경우는 옛 코드에 있을 수 없던 것이다.

**찾은 방법.** 엣지 스크립트가 무엇을 해 볼지 적으면서 `EditViews`와 `useBoxEditor`의 끌기 상태를 맞대어 읽었다(스크립트를
쓰기 전).

**고침.** 지킴 둘(하나만으로도 충분하다): `useBoxEditor.toggleView`는 손잡이를 잡고 있는 동안 아무것도 하지 않는다. 손잡이를
잡은 채 사라지는 화면은 `onDragCancel`을 부른다(`BevEditor`, `ElevationView`). 둘째는 창 크기를 바꿔 600px 문턱을 넘는 경우를 덮는다.

**잠근 확인.** `edge.js` E-01 ~ E-03(끄는 중의 V: 바뀌지 않고, 놓으면 한 번 저장되고, 다음 끌기가 된다), E-04 / E-05(끄는 중의
Esc: 닫히고, 저장되지 않고, 다시 열면 끌기가 된다), E-50 / E-51(창 크기를 바꿔 배치가 뒤집힌 뒤).

## Case 2 — 만들기 전에 시안이 보여 준 둘 (설계에 반영)

- **좁은 화면에서 이름표와 안내가 겹쳤다.** 1024×768과 1152×720의 나란히 보기에서 옆 화면은 154 / 186px다. "Side view"와
  "front of the box →"가 겹쳤고 "length 12.09 × height 3.42 m"가 가장자리에 닿았다. 200px보다 좁은 화면은 안내를 빼고(하늘색 변이
  앞을 말한다) "12.09 × 3.42 m"라고 쓴다.
- **12m 버스가 위에서 본 화면 밖으로 나갔다.** 두 화면이 아래로 내려가면서 위에서 본 화면이 낮아졌는데, 맞춤은 그 전의 칸으로
  계산돼 있었다. 배치가 뒤집히면 화면을 새로 만들어 다시 맞춘다(`a.js` A-50 ~ A-52).

세 기준 크기 **사이**의 폭(1152×720)에서 겹침이 한 번 더 나왔다. 1024만 봤으면 한 번뿐인 일로 보였을 것이다.

## Case 4 — 위에서 본 화면의 축척 막대가 안내 상자 안으로 들어갔다 (고침. 전체 회귀가 찾음)

1440×900(과 1920×1080)의 나란히 보기에서 오른쪽 아래의 축척 막대가 왼쪽 아래의 안내 상자를 2 ~ 10px 덮었다. 조작 안내 두 줄이 든
상자는 386px이고 막대의 자리로 120px을 남기는데, 막대의 길이는 확대를 따라 68 ~ 121px이다. F11 전에는 그 크기에서 위에서 본 화면이
504×708이었고 막대가 89px이었다. 옆 / 앞 화면이 아래에 놓이면서 504×480이 되어 확대가 달라졌고 막대가 112 ~ 114px이 됐다. 여유는
처음부터 얇았고 F11이 그것을 다 썼다. **찾은 것은 기능 셋 전에 쓴 F8의 확인이다**(`F8/checks/b.js`. 전체 회귀의 유일한 실패).
F11의 확인은 위에서 본 화면의 안내 상자를 보지 않았다. 옛 스크립트가 새 실수를 또 잡았다. **고침:** 조작 안내 두 줄은 540px부터
보인다. 창 다섯 × 박스 넷 × 보기 둘에서 겹침 3 → 0.

## Case 5 — 두 번 실패하고 다시는 실패하지 않은 확인 (남아 있다)

`edge.js`의 E-50(편집 화면을 연 채 창을 2560×1300 → 1536×700으로)이 Case 4를 고친 빌드에서 연달아 두 번 실패한 뒤 다섯 번
통과했다. 같은 장면을 조건별로 찍는 조사를 여섯 번 했고 모두 정상이었다. 어느 조건이 깨졌는지는 모른다(지금은 스크립트가 찍는다).
실패한 실행은 느렸다. 재현하지 못한, 있을 수 있는 까닭: 창 크기가 아직 바뀌는 중에 만들어진 화면은 틀린 크기로 맞춘 채 남는다.
**다시 실패하면 찍힌 조건부터 읽는다.**

## Case 3 — 변을 잡기에는 너무 얇은 박스 (다룸)

높이 0.10m인 박스는 맞춘 화면에서 2픽셀이다. 윗변과 아랫변을 가릴 수 없어 한쪽을 누르려다 다른 쪽이 잡힌다. 화면에서 18px보다
낮으면 박스 몸통만 잡히게 하고 "Zoom in for the edges"라고 적는다. 확대하면 두 변이 다시 나온다(`edge.js` E-07 / E-08). 위에서
본 화면의 "Zoom in to resize or turn the box"와 같은 생각이다. 이 안내는 설계에 없던 것이다.

## 확인했고 바꿀 것이 없던 것

변을 더블 클릭 / 재생 중(두 화면이 잠기고 멈추면 풀린다) / 편집 중에 다른 프레임(같은 물체의 그 프레임 박스로, 그 프레임의 점으로) /
물체가 없는 프레임(두 화면은 이름만 남고 아무것도 그리지 않는다) / 점을 받지 못함(박스만 그리고 끌 수 있다) / 연습 모드(연습 구역에만
저장) / 창 크기(2560×1300 → 1536×700에서 같은 3D 캔버스, 1024×600에서 스크롤이 늘지 않음, 390px에서 가로로 넘치지 않음) / 한계
(0.10m, 20.00m) / 숫자를 치고 Enter 없이 끌기(둘 다 남고 실행 취소 두 단계).

## 스크립트의 실수

- **"바탕을 끌기"가 박스를 눌렀다.** `a.js`가 옆 화면을 휠 네 칸 확대한 뒤 왼쪽 아래를 눌러 옮기려 했는데, 그만큼 확대하면 박스가
  화면을 다 채운다. 박스가 잡혀 **들어 올려졌다.** 네 항목이 실패했고 뒤의 셋은 박스에 수정이 남아서 생긴 연쇄였다(첫 실패만
  진짜). 지금은 두 칸만 확대하고 박스 아래를 누른다. **앱이 맞았다.**
- `edge.js`(20 / 20)와 `b.js`(27 / 27)는 첫 실행에 통과했다. 첫 실행의 통과는 "확인이 앱과 같다"는 뜻이지 "잘못을 잡았을 것"이라는
  뜻이 아니다: E-01은 Case 1을 고치기 전의 코드에 돌려 본 적이 없다.

## 확인하지 못한 것

- **옛것이 깨지지 않았는지.** 전체 회귀를 돌리지 않았다. 위에서 본 화면이 좁아졌다. F8 스크립트가 찾는 두 이름은 그대로지만, 폭을
  읽는 항목이나 1024px 모아 보기의 조작 안내를 읽는 항목(`F8/checks/d.js`의 `legend-keys`: 그 화면이 392px이 되어 안내가 나오지
  않는다)은 낡은 기대값으로 실패할 수 있다.
- **끄는 동안의 프레임 시간.** 설계가 위험으로 적은 것이다(움직일 때마다 캔버스 셋을 다시 칠한다). 박스 하나의 계산은 쟀지만
  (가운데 값 0.026ms) 화면의 프레임 시간을 새 화면이 있을 때와 없을 때로 재지는 않았다.
- 사용자의 브라우저와 GPU, 터치 화면.

## 알려진 한계

- **대부분의 박스는 이 화면에 점이 거의 없다.** 앱의 점은 솎아 낸 것이다: 박스 18,538개 가운데 67%가 안의 점이 5개 미만, 24%가
  0개다. 그런 박스에서 이 화면은 높이를 끄는 손잡이이지 점에 맞추는 화면이 아니고, 근거는 여전히 사진이다.
- 이 화면은 세로의 숫자만 바꾼다. 길이 방향으로 어긋난 박스는 위에서 본 화면에서 옮긴다.
- 라벨의 점선은 고친 박스의 화면에서 보이는 **윤곽**이다: 높이는 정확하고, 박스를 돌린 뒤에는 라벨의 길이나 폭보다 넓다.
- 박스가 화면을 다 채울 만큼 확대하면 끌어 옮길 바탕이 없다(위에서 본 화면과 같다). 세 화면의 확대는 따로다.
-->
