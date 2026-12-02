# Edge Case Log — usage findings fixed, third round (the short panel, the car's marker, moments, the report's pointer)

> Cases found on 2026-11-30 while fixing five of the usage findings that needed layout or design:
> #16 and #29 (the details panel is too short on a 1536×700 window), #5 (the 3D view does not draw
> our own car), #38 (the report and its two thresholds), #42 ("Largest value first" lists
> near-identical frames). See `post-mvp-checklist.md` → "Usage findings fixed — third round",
> `architecture.md` → "The short panel, the car's marker, moments", and
> `docs/plan-feature/assets/fix-usage-3/` (`compare.html`, `checks/`). Not a feature, so the file
> has no F number.

## Context

- Affected modules: `components/workspace` (`WorkspaceShell`, `Panel`), `components/analytics`,
  `components/inspector`, `components/review` (`ReviewControls`, new `ReviewReasons`),
  `components/explore` (`ExploreResults`), `components/viewer-3d` (new `EgoMarker`, `Scene`,
  `Viewer3D`), `components/evaluation` (`EvaluationReport`), `lib/search/moments` (new),
  `lib/geometry/ego-marker` (new), `lib/evaluation/describe`, `app/page.tsx`.
- Everything was run on the **production build** (`npm run build`, `npx next start -p 3100`),
  headless Chromium (Playwright, software GL), in a browser context of the script's own.
- Checks: `a` 52 items (the panel), `b` 52 (#42, #5, #38), `c` 22 (edge conditions neither tried: a
  double click on the photo switch, a window made narrow and wide again, the camera keys with the
  photo folded away, the keyboard alone, a browser that refuses storage, a load that fails, the
  practice set, an edited box, a verdict changed while scrolled down, playback, a search cleared in
  value order, a frame that is no hit, a scene that arrives late, 390 px).

---

## Case 1 — A rejected box left the scrolling part of the panel 0 px tall (found while reproducing; fixed)

**Symptom.** At 1536×700, rejecting a box put the six reason chips and the note field under the
verdict buttons — in the PINNED part of the panel. The pinned part became 231 px of a 232 px panel:
the scrolling part was **0 px**, so the "Selected" facts of a rejected box could not be reached by
any amount of scrolling (32 px at 1280×720, 80 px at 1024×768). The finding as written (#16) only
knew "97 px with a box selected".

**Root cause.** Everything the review needs was pinned "so it never scrolls out of reach" (F4). On
a window 700 px tall the right column is 508 px: photo 225, thumbnails 35, two gaps, panel 232.

**Fix.** The reasons and the note are `ReviewReasons`, the first thing INSIDE the scrolling part
(`AnalyticsPanel`'s `bodyFirst`). Pinned stay the verdict buttons, the status line, "Edit box" and
prev / next / clear. The panel scrolls to its top when the reasons appear for a box
(`bodyFirstKey`), so a reviewer who had scrolled down sees them. Paddings were measured: two rows
of chips and the note are 93 px, the scrolling part 97. The number keys 1 – 6 work wherever the
chips are.

**How it was found.** The reproduction script measured every state at three window sizes instead of
the one state the finding named.

## Case 2 — A double click on "Hide photo" clicked into the panel (fixed)

**Symptom.** A double click folded the photo (one press) and the second click landed 233 px below
the switch — on whatever the panel had put there.

**Root cause.** A press MOVES the switch: the panel grows upward by the photo's height, so its
title row jumps from y ≈ 385 to y ≈ 152 (and back down when the photo is shown). The pointer stays
where it was. Under it then: a row of "All scenes" (which opens that scene), a class bar (a
filter), or — the other way — the photo (whose background click deselects).

**Fix.** For 0.4 s after a MOUSE press a transparent shield over the window takes the click
(`PhotoToggle` in `WorkspaceShell.tsx`; set in the click handler, not in an effect, so it is in the
same paint as the moved panel). A keyboard press needs none — the focus travels with the button.

**How it was found.** Edge script `c`, C-01. The check records what each click hits (a capturing
listener on `document`): `['photo-toggle', 'click-shield']`.

## Case 3 — The report's pointer added a line at 1280 px (fixed before it was shown)

**Symptom.** The mock-up put "↑ score and IoU: set in the bar above" at the end of the report's
"Measured with" row and was looked at at 1536 and 1024 px, where the row's last line has 309 and
303 px to spare. At 1280 px it has 93 px; the pointer is 192 px: the row grew from 36 to 58 px.

**Fix.** The pointer is in the report's TITLE row, next to "Close", where there is room at every
width of the fixed layout; below 1280 px it is "↑ set above" with the sentence as a tooltip; not
shown on a phone (the title already wraps there). The check compares both rows' heights with the
pointer and with it taken out, at 1536, 1280, 1200 and 1024 px.

**How it was found.** The bundle check passed with "2 lines, as before" — an expectation written
from the mock-up, not from a measurement of "before". A probe then hid the pointer and measured the
row again. **A check that says "as before" must measure the "before".**

## Case 4 — The sample check: a question about a folded photo, and a title cut by the switch (fixed)

**Symptom, first half.** With the photo folded away, entering the sample check showed "Is the
object really there?" with no photo to answer it from. Seen by eye in the capture of a check that
had passed ("the switch is in the SAMPLE CHECK title row").

**Symptom, second half.** The first fix showed the photo on entering and kept the switch. The full
regression then failed four items of F7.5 `b.js` — "no text in the panel is cut": the sample
panel's title row reads "box 1 of 100 · scene-0757 · frame 31 · F" (201 px), and with the switch
(71 px) next to it the text got 198 px at 1536 px and 158 px at 1280 / 1024 px — the camera, then
the frame, were behind an ellipsis.

**Fix.** The sample check has no switch and always shows the photo: the page passes
`photoHidden && !sampleCheckOn` and no `onTogglePhoto` there. The flag is untouched, so the choice
made before is back on leaving. The other five panels' title texts fit with the switch at all three
sizes (measured: 73 – 130 px needed, all given).

**How it was found.** An OLD script found the second half; the new one could not: its cut-text
check skipped elements with `truncate` — the mistake the handoff names ("do not leave out the cells
with `truncate`: that is where the cut is"), made again. The new script now measures the title
row's own text against the room it gets (`HEAD().textCutBy`).

---

## Checked, no change needed

- **The photo is not loaded again**: its cell is `display: none` on the wide layout, still mounted
  (`a`, A-25). The 3D canvas is the same one throughout (`a` A-21, `b` B-17 / B-25, `c` C-02 / C-08).
- **A window made narrow and wide again** with the photo folded: stacked → the photo is shown and
  the switch is gone; wide again → folded again (`c`, C-02).
- **The camera keys** `[`, `]`, `Z` with the photo folded: the thumbnails follow (`c`, C-03).
- **The keyboard alone**: Tab reaches the switch (the 82nd stop from the top of the page), Space
  presses it, the focus stays (`c`, C-04).
- **Escape** with the photo folded drops the selection; the switch is not a dialog (`a`, A-24).
- **A browser that refuses storage**: the switch stores nothing; a reject shows its reasons (`c`, C-20).
- **A failed load**: no switch and no car legend in the error state (`c`, C-21).
- **The practice set**: reasons first, then the practice score, then the facts (`c`, C-10 / C-11).
- **An edited box**: "Edited" is the first row under the title line (`c`, C-05).
- **Playback**: the reasons cannot be used while frames change, as before (`c`, C-07).
- **The marker takes no clicks**: clicking on it drops the selection like any empty spot (`b`, B-23);
  it is the same object across frames and scenes (`b`, B-24 / B-25).
- **The narrowest 3D view** (316 px: 1024 px wide, a box edited with the 3D view next to the
  editor): the car legend (182 px) and the key hints are 39 px apart (`b`, B-1024).
- **Value order with nothing to order by** (the search cleared, or a day / night condition): every
  frame is listed, nothing is folded (`b` B-15, `c` C-31).
- **A frame folded into a moment** counts as being on that row: the row is highlighted and J / K go
  to the neighbouring rows; past either end nothing happens (`b`, B-11 … B-13).
- **A scene that arrives late**: "Loading 1 more scene" and "28 moments" together, then 36 (`c`, C-34).
- **390 px**: no switch, the legend inside the 3D view, moments in the list, no pointer in the
  report, no sideways scroll (`c`, C-40 / C-41).

## Script and process mistakes (so the next session does not repeat them)

- **The cut-text check skipped `truncate` again** — Case 4. A text that is ALLOWED to give way must
  still be measured where giving way loses information.
- **"As before" without a "before"** — Case 3. The same mistake in the mock-up page: "the row's
  height stays 60 px" was said of 1024 px only and read as a general fact.
- **Scrolling to the END of the panel shows the class chart, not the facts.** The first run's
  "scroll down and the Id row is on screen" failed for that reason; scroll to the block instead.
- **`sr-only` text was counted as cut** ("not scored" in the frame line): hidden text overflows by
  design. The cut-text check now skips `sr-only` as it skips `truncate`.
- **A stored value was guessed**: the script expected the reason `wrong-size`; the store writes
  `wrong_size`.
- **80 Tab presses did not reach the details panel** (40 list rows come first): 300.
- **A view switch that was never pressed**: the first "editing in split view" check looked for a
  button called "Split" (there is none — it is "3D view", `aria-label="3D view next to the top
  view"`), found nothing, and passed because its condition allowed "no key hints found". **A check
  whose condition has an "or nothing was found" branch passes when the thing is not there.**
- **A timing item failed because this session ran something beside it.** While eight scripts were
  re-run, captures were being re-encoded (Pillow): F10 `a.js` A-11 (the longest gap between two
  frames while a 225 MB file is read, under 100 ms) measured 433 ms and the script took 246 s
  instead of 110. Alone: 82 / 82, 17 ms. Nothing but writing documents while checks run.
- **The Git Bash heredoc again** (a Python patch with `\'` in it lost its backslashes). Multi-file
  edits were written to a file with the Write tool; one-line edits with the editor tool.
- **Six builds.** Each of Cases 2 – 4 was found after a build, Case 4's second half after the full
  regression (so the regression ran on the build before the last fix; the two scripts that failed
  and every script that enters the sample check were run again on the final build). The mock-ups were made at
  three widths, and two of the three later finds were at a width or in a state not among them.

## Could not be verified

- The user's own browser (never read or written) and a real GPU.
- The tooltips as they look on hover (their `title` text was read).
- A touch device: the shield is set on `event.detail > 0`, which a tap also gives; not tried.
- Whether the user's own 1536×700 window has the same 508 px for the right column (the browser's
  own bars differ; the measurements are of a 1536×700 VIEWPORT).

## Known limits

- **A box that is rejected AND edited, before a reason is chosen**, at 1536×700: the status line
  ("Rejected · add a reason" next to "Edited · edit") wraps to two lines, as it did before this
  round; the pinned part is 13 px taller and the note field is cut by 4 px. Gone once a reason is
  chosen (the status becomes "Rejected"). Not fixed.
- **"Hide photo" is not stored**: a reload opens with the photo shown, like every other view flag
  (finding #11 is not part of this round).
- **With the photo folded away the Evaluate panel still scrolls**: 344 px for 1,347 px of content at
  1536×700. Each table fits when scrolled to; "All scenes" (381 px) is 37 px taller than the panel's
  scrolling part — its ten scene rows are visible, its closing paragraph is not. The wide "sheet"
  that shows every table at once was drawn (`compare.html`, "나. 넓은 창으로 펼치기") and not built.
- **A moment is ±4 frames around its best frame**, not "this stretch of the drive": a crowd that
  lasts 15 s is several rows. Frames are counted, not seconds — the keyframes are 0.40 – 0.60 s apart.
- **J / K in value order skip the folded frames**; they are reached through the timeline or by
  switching to scene order.
- **The marker's place is the ego frame's origin** — in nuScenes the middle of the rear axle on the
  ground — not the middle of the car body, and its size is not the car's. The legend says the second.
- **The marker is drawn over everything near it** (`depthTest` off, like the path): a box between
  the camera and the car does not hide it.
- **The draw-call floor is one higher**: 42 at 1440×900 and 43 at 1536×700 (were 41 and 42).

<!-- KO (move to a localized file)
# 엣지 케이스 기록 — 사용법 세션에서 찾은 것 고치기, 세 번째 (좁은 패널, 차 표시, 순간, 보고서 안내)

2026-11-30에 배치나 설계가 필요하던 다섯 가지(16, 29, 5, 38, 42번)를 고치며 찾은 것이다. 전부 배포용 빌드(3100번), 스크립트가
띄운 새 브라우저에서 봤다. 확인은 `a` 52, `b` 52, `c` 22항목이다.

- Case 1: 1536×700에서 박스를 반려하면 사유 칩과 메모 칸이 고정된 부분에 생겨 굴러가는 부분이 **0px**이 됐다(반려한 박스의
  SELECTED 칸은 굴려도 볼 수 없었다. 1280×720에서 32px, 1024×768에서 80px). 10장의 글은 "박스를 고르면 97px"만 알고 있었다.
  사유와 메모를 굴러가는 부분의 맨 앞으로 옮기고, 그것이 나타나면 패널을 맨 위로 되돌린다. 재현 스크립트가 세 가지 창 크기에서
  상태마다 재다가 찾았다.
- Case 2: `Hide photo`를 더블 클릭하면 사진이 접히고(한 번), 두 번째 클릭이 233px 아래의 패널 안에 떨어졌다. 누르면 버튼 자신이
  움직이기 때문이다(패널이 사진 높이만큼 위로 자란다). 그 자리에 올 수 있는 것: `All scenes`의 줄(그 장면을 연다), 클래스
  막대(필터), 반대로 누르면 사진(선택이 풀린다). 마우스로 누른 뒤 0.4초 동안 투명한 막이 클릭을 받는다. 엣지 스크립트 C-01이
  찾았다(클릭이 무엇에 떨어졌는지를 기록한다).
- Case 3: 보고서의 안내 한 줄을 조건 줄 끝에 두면 1280px에서 줄이 하나 늘었다(36 → 58px). 시안은 1536과 1024에서만 봤다(그
  줄의 마지막 줄에 309px, 303px이 남는다. 1280px에서는 93px이고 안내는 192px이다). 안내를 제목 줄의 `Close` 옆으로 옮겼고,
  1280px보다 좁으면 `↑ set above`만 보인다. 묶음 확인은 "전과 같은 두 줄"이라는 기대로 통과했는데, 그 "전"을 잰 적이 없었다.
- Case 4: 사진을 접은 채 표본 검수에 들어가면 "이 물체가 정말 있는가?"를 사진 없이 물었다(통과한 확인의 캡처를 눈으로 보다
  찾았다). 처음에는 들어갈 때 사진을 펴고 버튼은 두었는데, 전체 회귀에서 F7.5 `b.js`의 네 항목이 실패했다: 표본 검수 패널의 제목 줄
  글자(`box 1 of 100 · scene-0757 · frame 31 · F`, 201px)가 버튼 옆에서 잘렸다(1280px에서 43px). **표본 검수에는 버튼을 두지 않고
  사진을 늘 보인다.** 새 스크립트는 말줄임 칸을 빼고 검사해서 이것을 못 봤다(인수인계가 이름까지 붙여 둔 실수를 다시 했다).
- 확인했고 고칠 것이 없던 것: 사진을 다시 받지 않는다 / 같은 3D 캔버스 / 창을 좁혔다 넓히기 / 사진을 접은 채 카메라 키 /
  키보드만으로 / `Esc` / 저장이 막힌 브라우저 / 못 받은 데이터 / 연습 모드 / 고친 박스 / 재생 중 / 차 표시는 클릭을 받지 않고
  프레임과 장면이 바뀌어도 같은 물체 / 가장 좁은 3D 화면(316px)에서 이름과 키 안내 사이 39px / 줄 세울 값이 없을 때는 접지
  않는다 / 접힌 프레임은 그 줄 위에 있는 것으로 친다 / 늦게 오는 장면 / 390px.
- 스크립트와 절차의 실수: "전과 같다"고 쓰고 "전"을 재지 않음 / 패널의 끝까지 굴리면 클래스 막대가 보인다 / 화면 낭독용 숨은
  글자를 잘린 것으로 셈 / 저장된 사유의 철자를 짐작함 / Tab 80번으로는 패널에 닿지 않음 / **"못 찾았으면 통과"가 든 조건은
  그것이 없을 때 통과한다**(나란히 보기 버튼을 못 찾고 통과했다) / 확인 스크립트가 도는 동안 그림을 다시 저장하는 일을 같이 돌려 시간을 재는 항목 하나를 흔들었다(혼자 돌리니 통과) / Git Bash heredoc / 빌드 여섯 번(마지막 고침은 전체 회귀 뒤라, 실패한 둘과 표본 검수를 지나는 스크립트를 마지막 빌드에서 다시 돌렸다).
- 확인하지 못한 것: 사용자의 실제 브라우저와 실제 GPU / 툴팁이 뜨는 모습 / 터치 기기 / 사용자의 창에서 오른쪽 칸이 정말
  508px인지(잰 것은 1536×700 크기의 화면이다).
- 알려진 한계: 고치고 반려했는데 사유를 아직 고르지 않은 박스에서 메모 칸의 아래 4px가 걸린다 / 사진 접기는 저장하지 않는다 /
  사진을 접어도 Evaluate 패널은 굴려야 한다(344px에 1,347px. 표 하나씩은 들어온다. 한눈에 보이는 넓은 창은 그리기만 했다) /
  순간은 가장 좋은 프레임의 앞뒤 4프레임이다(초가 아니라 프레임 수) / 값 순서의 `J` / `K`는 접힌 프레임을 건너뛴다 / 차 표시의
  자리는 뒷바퀴 축의 가운데이고 크기는 차의 크기가 아니다 / 차 표시는 가까운 것 위에 그려진다 / 그리기 호출의 바닥이 1 올랐다
  (42 / 43).
-->
