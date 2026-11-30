# Edge Case Log — F10: 3D detection results (upload, draw, score)

> F10 is done (steps 0, A, B, C; 2026-11-30). This file was written step by step: A, then B, then C.
> See `post-mvp-checklist.md` → F10, `architecture.md` → "3D detection results (F10)", the design
> doc `docs/plan-feature/F10_3d_detection_results.md` and `docs/plan-feature/assets/F10/`
> (`compare.html`, `checks/`).

## Context (step A — reading and drawing, 2026-11-30)

- Affected modules: `lib/detection3d/`, `lib/nuscenes/results/`, `lib/geometry/box-wire`,
  `components/detection-results/`, `components/viewer-3d/` (`ModelBoxes`, `Scene`, `Viewer3D`),
  `components/evaluation/EvaluationHeadline`, `lib/tracks/describe`, `app/page.tsx`.
- Everything on screen was run on the **production build** (`npm run build`, `npx next start -p
  3100`), headless Chromium (Playwright, software GL), in a browser context of the script's own.
- Step check: `assets/F10/checks/a.js`, 82 items. Its first run: 76 passed, 6 failed — all six were
  the script reading the screen wrongly (Case 6), none an app problem.
- The files used: the public Megvii validation result (`megvii_val.json`, 224,899,254 bytes, 6,019
  frames) unchanged, its 162-frame cut, and the shipped synthetic file. The two Megvii files are
  outside the repository.
- The full edge pass of the feature (cut-off files, wrong files of every kind, a 1 GB file, other
  browsers, 390 px) belongs to step C. What follows are the cases that came up while building A.

---

## Case 1 — A class filter that crosses a vocabulary (prevented by design, checked)

**The trap.** While 3D results are on screen the class chips are the ten DETECTION classes
(`pedestrian`); everywhere else they are the label classes (`person`). The filter itself is one
set of names in the store (`visibleClasses`). Carried across, a chosen `pedestrian` would hide
EVERY label in Review — under a chip row that has no `pedestrian` chip to switch it off with —
and a chosen `person` would hide every model box.

**What is done.** The class filter is dropped at each crossing: when the model on screen changes
(`applyModelFilters`: menu, upload accepted, remove), and when Evaluate is entered or left while
the uploaded results are the active model (`handleSelectMode`). The distance filter is put back
both times (it is Review's, and a reset here must not undo it — Edge_F#5 Case 1). Labels follow a
detection-class chip through the class table (`selectLabelIdsOfClasses`): a label is kept by the
class it COUNTS as, and a label of a category the task leaves out belongs to no chip.

**Checked.** `a.js` A-45 … A-49: `pedestrian` on → 11 model boxes and the 15 labels that count as
pedestrian; Review after that → label chips, none off, all 72 labels; back in Evaluate → 0.30,
every class.

## Case 2 — The Worker must not import the folder's index (found before the first build)

`lib/nuscenes/results/index.ts` also exports `placeModelBoxes`, which reaches `lib/geometry` and
through it **three.js**. Imported through the index, the Worker's chunk would carry three.js to
read a JSON file. The Worker imports `…/results/read-file` by file. Its chunk in the production
build is 7,770 bytes. (Webpack does bundle `new Worker(new URL('./result-file.worker.ts',
import.meta.url))` — the design had this as unverified.)

## Case 3 — `NaN` written by Python (handled; no real file with it was tried)

Python's `json` writes a not-a-number as the bare word `NaN`, which is not JSON; the devkit's own
loader allows a NaN velocity. `JSON.parse` refuses the whole text. The scanner parses each frame's
bytes on its own, and on a failure tries again with bare `NaN` / `Infinity` / `-Infinity` (outside
strings) replaced by `null`. So a NaN velocity makes that box's velocity "none", a NaN position
costs that one box (`position`), and the rest of the frame is kept. Unit-tested
(`scanner.test.ts`); the Megvii files contain no NaN, so this was not seen on a real file.

## Case 4 — One of this app's own files, cut off (order of the checks)

A review export has `"format": "ai-detection-viewer/review@3"` as its first member. A cut-off
export is both "incomplete" and "one of this app's files". The verdict checks the format BEFORE
completeness, so the message names what the file is instead of saying "the file ends in the
middle" (`read-file.test.ts`).

## Case 5 — A box before it was left out: the id keeps the file's position

A model box's id is its POSITION in the file's list for its frame. If the reader renumbered after
leaving out an unreadable box, the same box would get another id depending on what was wrong with
its neighbours — and the position shown in the list (`#17`) would not be the position in the file.
The index is the raw one (`read-file.test.ts`: the second box of a list whose first is unusable is
`det3d:f1:1`).

## Case 6 — Six wrong readings by the step script (not app problems)

- Menu items read as `(•) ` : the script took the first nested `span`, which is the radio dot.
- `MODEL BOXES50`, `synthetic_3d_results.jsonSYNTHETIC`: `innerText` drops the space between two
  cells that are separated by a margin (the trap recorded in F7 and again in fix-usage-2).
- The top bar's text with the menu open contains the menu's text; removing it left two spaces.
Fixed in the script; the second run was 82 / 82.

## Case 7 — Things seen in the captures and changed

- The list title wrapped onto two lines in the 272 px column (`MODEL` / `BOXES 50`) because
  "frame · 3D" and "distance · score" stood next to it. Only the scope tag stays; the two column
  names are in each cell's tooltip. Checked at 1536, 1280 and 1024 px (title row 32 px).
- The list footer `145 of 145 in the file · score ≥ 0.10` was cut with an ellipsis next to the
  step hint. The score is in the panel's conditions line; the footer keeps the count.

## Not fixed, recorded (step A)

- **A model box drawn over a label takes the click that hits it first.** Where a model box and a
  label overlap (which is where a detector is right), the nearer surface wins. Step B decides
  this with the matching: a matched pair is ONE result.
- **Model boxes do not glide during playback**; the labels do. A model box of one frame has no
  link to a box of the next, so there is nothing to glide to (the same reasoning as the path,
  Edge_F#9 Case 2).
- **At 1024 px six of the ten class chips are visible**; the row scrolls sideways as it did with
  seven label chips. The four that only the detection task names are at the end.
- **The file is used as soon as it is accepted.** The confirm dialog ("Use these results?") is
  step C; until then an upload replaces the results on screen without a question.
- **Scores outside 0 … 1 are accepted** (the devkit does not check them either). The slider runs
  0 … 1, so such a file would be only partly reachable with it. Step C.
- **A frame with more than 500 boxes** is refused by the devkit; here the count is only recorded
  (`maxBoxesInFrame`). Step C decides what the screen says.
- **A size that is not positive, or a rotation of length zero**, leaves the box out here; the
  devkit would load it (and compute nonsense from it). Counted under "left out".

## Context (step B — scoring, 2026-11-30)

Step B compares the uploaded boxes with the labels by the benchmark's rules. The cases below are
what was found while building and checking it. Numbers: the public Megvii file on the four
validation scenes, production build on :3100.

## Case 8 — A false alarm of a class that has no label (the reference was wrong, not the app)

- **Found:** the app counted 649 false alarms at 2 m / 0.30; the reference calculation of the
  design phase said 625 (the figure quoted in the design doc).
- **Cause:** the reference returned early for a class with no scored label ("nothing to score"),
  dropping that class's model boxes from the COUNTS too. 24 `construction_vehicle` boxes scoring
  ≥ 0.30 sit in scenes where no construction vehicle is labelled.
- **Decision:** 649. A box that says "there is a construction vehicle here" where the labels have
  none is a false alarm — it must lower precision. (AP for such a class is 0 by the official rule
  either way; this is about the counts.) `reference_eval2.js` counts them; the design doc's 625
  stays as written (it is the record of what was planned) and is corrected in "단계 B의 결과".

## Case 9 — Matching on the page's thread stopped the screen for 0.2 s

- **Found:** right after an upload the longest gap between two frames was ~200 ms (limit 100).
  Reading runs in the Worker; the MATCHING (140 ms for 162 frames) ran in a `useMemo`.
- **Fix:** `matchFramesInSteps` — a generator that yields after each class at each distance — run
  in 8 ms slices from an effect. Longest gap after: 17 ms. Until it is done the hook returns
  `null` and the panes say `scoring…` / `Comparing the file with the labels…`.
- **Not chosen:** moving the matching into the Worker. It would have to receive the labels of all
  frames (copied) and return the matching (copied); 140 ms in slices does not need that.

## Case 10 — The check script read colours that are stored linear

- `ModelBoxes` writes one colour per vertex; three.js stores them LINEAR. The script turned the
  stored numbers into a hex code and got `#09a651` for `#34d399`. Script fixed (linear → sRGB
  before comparing); the labels' colours were never affected (read through `getHexString`).

## Case 11 — Text cut at 1024 px that the "cut text" check could not see

- **Found by eye in the capture**, with the script green: the notes next to the scores ended in
  "…matched a…", "…were…", "AOE 0.523 · AV…", and the sentence of a found pair lost its last
  measurement ("· attribute" and nothing after).
- **Why the check missed it:** it skips elements that carry `truncate` (deliberate ellipsis), and
  it measures width only — a paragraph of fixed height that hides its third line is not "wide".
- **Fix:** the notes wrap (no `truncate`); the sentence has three lines (`h-12`). New check
  `CLIPPED` in `b.js` (the sentence's `scrollHeight`, the notes' `scrollWidth`) at 1536, 1280, 1024.

## Case 12 — A pair is one result (closes step A's first "not fixed" item)

- In step A a model box drawn over a label took whichever click hit first, and the two were two
  selections. Now a found label and its model box are ONE row (id = the label's id);
  `rowOfSelection` maps either id to it, both boxes are highlighted, the panel describes the pair.

## Case 13 — Step A's script went stale, as expected

- 30 of its 82 items described the step A screen (a list of model boxes, "not scored", `N model
  boxes` in the bar and on the timeline). Each was decided as "the screen changed on purpose" and
  rewritten for the scored screen — the reading, drawing, menu and draw-call items needed nothing.
  The shared reader also counted the four MATCH WITHIN buttons as class chips (2 items).

## Case 14 — The read time went to 14 – 17 s for a while (the machine, not the code)

- **Seen:** during step B the 214 MB upload took 14 – 17 s instead of 1.0 – 1.1 s.
- **Ruled out, by measuring:** the disk (reading the file in Node: normal), the scanner (Node:
  normal), the page's thread (idle), step B's code — an A/B against the step A build (a copy of
  `HEAD` served on :3101) was just as slow. A bare Worker reading the file took 5 – 9 s on the app
  page and 0.12 s on a blank page at that time.
- **Then:** Windows stopped with `KERNEL_SECURITY_CHECK_FAILURE` during a measurement run. After
  the reboot: 1.0 – 1.1 s, longest gap 17 ms, three runs. Repository checked after the crash
  (`git fsck`, no empty or zero-filled files, types 0, all tests pass).
- **Kept as a rule:** when a timing is off by 10×, measure the SAME build of an earlier commit
  before suspecting the new code. Also noted: `.next/cache` had grown to 966 MB (webpack's cache
  grows with every build; safe to delete).

## Not fixed, recorded (step B)

- **Not compared with the official tool — the user's decision.** The app equals the reference
  calculation. nuscenes-devkit 1.2.0 pins `numpy < 2`, and numpy 1.26 has no wheel for this
  machine's Python 3.13, so it would likely not run; told so, the user chose not to install it.
  The devkit only recomputes scores; reading an uploaded file does not depend on it.
- **The name tag of a box near the edge of the 3D view is cut by the view's edge** (seen at
  1024 px: "mode…"). The tag is anchored to the box (F1's `BBoxLabel`); labels' tags behave the
  same. Not new, not touched.
- **The photo keeps class colours** for the labels' boxes while the 3D view uses outcome colours.
  The photo is the supporting view (Rule 5) and shows what Review shows, plus the selected model box.
- **At 1536×700 the panel scrolls** to reach NDS and the class table (its own scroll, not the
  page's) once a result's sentence takes three lines.
- **MATCH WITHIN changes the counts only.** The errors are always measured at 2 m and AP over all
  four distances, as the benchmark does; the tooltip of the conditions line says so.
- **A label's velocity at the first or last frame of a scene** uses the one neighbour it has; with
  none (an object seen once) it is unknown and its pair is left out of AVE — the devkit's rule.
- Still open from step A: no confirm dialog, scores outside 0 … 1, more than 500 boxes in a frame.
  (All three were closed in step C — below.)

## Context (step C — the way in and its edges, 2026-11-30)

Step C puts a question between reading a file and using it, turns the refusal into a dialog, marks
the dataset split of the scenes, hands out the practice file, and settles the two limits step A
left open (the user's decisions: a frame over 500 boxes is accepted and warned; scores outside
0 … 1 are accepted, warned, and the slider follows the file).

- Step check: `assets/F10/checks/c.js`, 84 items, production build on :3100. It makes its own
  files in the system's temp folder: nine that must be refused (one per reason), a partly right
  one, one over the box limit, one with scores outside 0 … 1, one that covers all ten scenes
  (`make_all_scenes_file.py`: the repository's own practice-file maker run over every scene), one
  with everything odd at once, and a 1.07 GB file (`make_big.js`).
- Its first run: 72 passed, 3 failed — one a wrong expectation of the script, two an app problem
  (Case 15). Three more problems were found by looking (Cases 16, 17) and two by probing (18, 19).
  The script now checks each of them.

## Case 15 — The slider followed the file; the threshold did not (found by the script)

- **Found:** with a file scoring −0.10 … 3.46 the MIN SCORE slider ran −0.1 … 3.46, as decided.
  Dragged to its low end it read `0.00`; to its high end, `1.00`. Boxes below 0 never came in.
- **Cause:** the slider's range was widened in the component, but the value lives in the viewer
  store, whose `setConfidenceThreshold` clamps to 0 … 1 (a store rule since the MVP).
- **Fix:** the action takes optional `bounds`. Without them it clamps to 0 … 1 exactly as before;
  the page passes the range of the file on screen. Bounds that are not a range (non-finite, low
  above high) are not trusted — 0 … 1 is used. A value outside 0 … 1 cannot leak into another
  screen: every change of mode or of model resets the threshold (it did already).
- **Checked:** at the low end all 33 boxes of the frame are listed, 3 of them below 0; at 0.00
  exactly those 3 are gone; at 3.46 the one box scoring that much is left (C-49 … C-51).

## Case 16 — A name parted from its number, then a line that could not break (found by eye, then by measuring)

- **First:** at 1024 px the totals line wrapped between "mAP" and "0.591". The check for cut text
  was green — nothing was cut, it was only unreadable. Seen in the capture.
- **The fix made it worse:** each name-and-number became one unbreakable piece — and with no
  space between the pieces the whole line became unbreakable. It ran 30 px out of the 334 px
  panel. The capture did not show it clearly (the last words were simply gone); reading the
  pieces' rectangles did (`scrollWidth` 364 > `clientWidth` 334).
- **Fix:** a real space between the pieces. `c.js` now checks both: no piece sits at two heights,
  and nothing in the panel reaches past its right edge.
- **A trap in the check itself:** "a piece that wraps has more than one client rectangle" is
  wrong — an inline element has one rectangle per text run, so `NDS 0.644` had three on ONE line.
  The test is whether the rectangles sit at more than one height.

## Case 17 — An address broken in the middle of a word (found by eye)

- The menu's line about public result files showed `nus` / `cenes.org/data/…` (`break-all`).
  The address is now on a line of its own and never breaks. Also by eye: "1 of the 13,110 boxes
  … were left out" → "was".

## Case 18 — Tab walked out of the dialog (found with a probe)

- **Found:** with the question open, Tab moved the focus to the page behind the backdrop —
  `Explore`, `Review`, `Evaluate`, `Report`, the model chip. Enter would then have pressed one of
  them under the open dialog (the dialog stops KEYDOWN from reaching the window's shortcuts, not a
  button's own activation).
- **Fix:** Tab and Shift+Tab move between the dialog's buttons only. (`ImportDialog`, which this
  dialog was modelled on, has the same gap; not touched here — recorded below.)

## Case 19 — The model menu off the left edge at 390 px (there since step A)

- **Found with a probe:** in a phone-sized window the chip sits at the left, and the menu,
  right-aligned to it, started at x = −249. Step A checked 1024 px as the narrowest width.
- **Fix:** the menu's left edge is measured when it opens and kept inside the window; it closes on
  a resize (as the scene list does).

## Not fixed, recorded (step C)

- **The real training result file (1.1 GB) was not downloaded.** Large files were checked with a
  1.07 GB file made of five copies of the validation file; scenes of the training split with a
  ten-scene file made from the labels.
- **Only Chromium.** No other browser was tried (a Worker reading `File.stream()` is standard, but
  it was not seen running elsewhere).
- **The upload is gone after a reload** — step D (IndexedDB) was decided against. The dialog, the
  menu and the panel say so.
- **`ImportDialog` (Review's and the sample check's import) lets Tab leave it too.** Same gap as
  Case 18, not part of this feature.
- **A file whose scores are all outside 0 … 1** (raw network outputs, say 5 … 12) opens with MIN
  SCORE at 0.30 in the store while the slider shows its low end: every box is counted, which is
  what "0.30 or more" means for such a file. The resting value is not adapted to the file.
  (Read from the code; such a file was not uploaded.)
- **The warning about scores outside 0 … 1 names the MIN SCORE slider**, which only exists while
  the file is on screen; in the dialog the sentence describes what will happen.
- **Scores per split are computed only when a training scene is covered**; a file that covers
  scenes whose split the data does not say gets the one total and a sentence saying so.
- From step B, unchanged: the name tag at the view's edge, the photo's class colours, the panel
  scrolling at 1536×700.

<!-- KO (move to a localized file)
# 엣지 케이스 기록 — F10: 3D 탐지 결과 (올리기, 그리기, 채점)

> F10은 끝났다(단계 0, A, B, C. 2026-11-30). 이 파일은 단계마다 썼다: A, B, C의 순서다.

## 배경 (단계 A — 읽기와 보기, 2026-11-30)
- 화면은 전부 **배포용 빌드**(3100번), 창 없는 Chromium(Playwright, 소프트웨어 렌더링), 스크립트 자신의 브라우저 저장소에서 확인했다.
- 단계 확인: `assets/F10/checks/a.js` 82항목. 첫 실행은 76 통과 / 6 실패였고, 여섯 개 모두 스크립트가 화면을 잘못 읽은 것이다(Case 6).
- 쓴 파일: 공개된 Megvii 검증용 결과(`megvii_val.json`, 224,899,254바이트, 6,019프레임) 그대로, 그 162프레임 조각, 실려 있는 연습용 파일.
  Megvii 파일 둘은 저장소 밖에 있다.
- 기능 전체의 엣지 검증(끊긴 파일, 온갖 틀린 파일, 1GB 파일, 다른 브라우저, 390px)은 단계 C의 일이다. 아래는 A를 만들다 나온 것이다.

## Case 1 — 낱말 묶음을 넘어가는 클래스 필터 (설계로 막고 확인함)
3D 결과를 보는 동안 클래스 칩은 탐지 클래스 10개(`pedestrian`)이고, 다른 곳에서는 라벨의 클래스(`person`)다. 필터는 store의 이름 집합
하나(`visibleClasses`)다. 그대로 넘어가면 `pedestrian`을 고른 채 Review로 갔을 때 **모든 라벨이 가려지고**, 끌 칩도 없다. 그래서 넘어갈
때마다 클래스 필터를 비운다: 화면의 모델이 바뀔 때(`applyModelFilters`), 3D 결과가 화면의 모델인 채 Evaluate에 들어가거나 나올 때
(`handleSelectMode`). 거리 필터는 두 번 다 되돌려 놓는다(Review의 것이다: Edge_F#5 Case 1). 라벨은 클래스 표를 거쳐 탐지 클래스의 칩을
따른다(`selectLabelIdsOfClasses`). 확인: `a.js` A-45 ~ A-49.

## Case 2 — Worker는 폴더의 index를 가져오면 안 된다 (첫 빌드 전에 찾음)
`lib/nuscenes/results/index.ts`는 `placeModelBoxes`도 내보내는데, 그것이 `lib/geometry`를 거쳐 **three.js**에 닿는다. index로 가져오면
JSON을 읽는 Worker 조각에 three.js가 실린다. Worker는 `read-file`을 파일로 가져온다. 배포용 빌드의 Worker 조각은 7,770바이트다.
(webpack이 `new Worker(new URL(...))`를 묶는다: 설계에서 "확인 필요"였던 것.)

## Case 3 — Python이 쓴 `NaN` (처리함. 실제 파일로는 보지 못했다)
Python의 `json`은 NaN을 낱말 `NaN`으로 쓰는데 이것은 JSON이 아니고, `JSON.parse`는 글 전체를 거절한다. 스캐너는 프레임의 바이트를 따로
파싱하고, 실패하면 따옴표 밖의 `NaN` / `Infinity` / `-Infinity`를 `null`로 바꿔 다시 한다. NaN 속도는 그 박스의 속도가 "없음"이 되고,
NaN 위치는 그 박스 하나만 잃는다. 단위 테스트가 있다. Megvii 파일에는 NaN이 없다.

## Case 4 — 끊긴, 이 앱의 판정 파일 (검사의 순서)
판정 파일은 맨 앞에 `"format": "ai-detection-viewer/review@3"`가 있다. 끊긴 판정 파일은 "끝나지 않았다"이면서 "이 앱의 파일"이다. 형식을
**먼저** 봐서, "파일이 중간에 끝난다"가 아니라 무슨 파일인지를 말한다.

## Case 5 — 앞의 박스가 빠져도 ID는 파일에서의 순서다
모델 박스의 ID는 그 프레임 목록에서의 **순서**다. 읽지 못한 박스를 빼고 다시 번호를 매기면 같은 박스의 ID가 이웃의 상태에 따라 달라지고,
목록의 `#17`이 파일에서의 자리가 아니게 된다. 원래 순서를 그대로 쓴다.

## Case 6 — 단계 스크립트의 틀린 읽기 여섯 (앱 문제가 아니다)
메뉴 항목에서 라디오의 점을 읽음 / `innerText`가 여백으로 떨어진 칸 사이의 띄어쓰기를 잃음(`MODEL BOXES50`) / 메뉴가 열린 맨 위 줄의
글자에서 메뉴 글자를 빼니 띄어쓰기가 둘 남음. 스크립트를 고쳤고 두 번째 실행은 82 / 82였다.

## Case 7 — 캡처에서 보고 바꾼 것
목록 제목이 272px 칸에서 두 줄로 꺾였다(옆에 "frame · 3D"와 "distance · score"가 있었다): 범위 표시만 남겼다. 목록 아래의
`… · score ≥ 0.10`이 말줄임표로 잘렸다: 개수만 남겼다(점수는 패널의 조건 줄에 있다).

## 고치지 않고 적어 둔 것 (단계 A)
- 라벨 위에 겹쳐 그려진 모델 박스는 먼저 맞는 쪽이 눌린다. 단계 B의 짝짓기가 정한다(짝이 된 쌍은 결과 하나다).
- 모델 박스는 재생 중에 미끄러지지 않는다(프레임 사이를 잇는 것이 없다).
- 1024px에서 클래스 칩 10개 가운데 6개가 보인다(지금처럼 옆으로 밀어 본다).
- 받아들여진 파일은 바로 쓰인다. 확인 창은 단계 C다.
- 0 ~ 1 밖의 점수도 받는다(devkit도 검사하지 않는다). 슬라이더는 0 ~ 1이다. 단계 C.
- 박스가 500개를 넘는 프레임은 devkit이 거절한다. 여기서는 세기만 한다. 단계 C.
- 크기가 0 이하이거나 방향의 길이가 0인 박스는 뺀다(devkit은 읽는다). "left out"으로 센다.

## 배경 (단계 B — 채점, 2026-11-30)

단계 B는 올린 박스를 벤치마크의 규칙으로 라벨과 견준다. 아래는 만들고 확인하면서 찾은 것이다. 숫자는 공개된 Megvii 파일과 네 검증 장면,
배포용 빌드(3100번)에서 잰 값이다.

## Case 8 — 라벨이 없는 클래스의 잘못 찾음 (틀린 쪽은 앱이 아니라 참조 계산)

- **찾은 것:** 앱은 2m / 0.30에서 잘못 찾음을 649개로 셌고, 설계 단계의 참조 계산은 625개였다(설계 문서에 적힌 숫자).
- **원인:** 참조 계산이 채점되는 라벨이 없는 클래스를 "채점할 것이 없다"며 일찍 끝내면서, 그 클래스의 모델 박스를 **수**에서도 빼 버렸다.
  0.30 이상의 `construction_vehicle` 박스 24개가, 공사 차량 라벨이 없는 장면에 있다.
- **결정:** 649. 라벨에 공사 차량이 없는 곳에 "공사 차량이 있다"고 한 박스는 잘못 찾음이다. 정밀도를 낮춰야 한다(그 클래스의 AP는 공식
  규칙으로 어차피 0이다. 이것은 수의 문제다). `reference_eval2.js`가 이것을 센다. 설계 문서의 625는 쓴 그대로 두고(계획의 기록이다)
  "단계 B의 결과"에서 바로잡는다.

## Case 9 — 페이지의 스레드에서 짝지으니 화면이 0.2초 멈췄다

- **찾은 것:** 올린 직후 화면 사이의 가장 긴 간격이 약 200ms였다(한도 100). 읽기는 Worker에서 돌지만 **짝짓기**(162프레임에 140ms)가
  `useMemo`에서 돌았다.
- **고침:** `matchFramesInSteps`(클래스의 거리마다 멈추는 제너레이터)를 effect에서 8ms 토막으로 돌린다. 그 뒤 가장 긴 간격 17ms. 끝나기 전에는
  훅이 `null`을 돌려주고 칸들이 `scoring…` / `Comparing the file with the labels…`라고 적는다.
- **고르지 않은 것:** 짝짓기를 Worker로 옮기기. 모든 프레임의 라벨을 복사해 보내고 결과를 복사해 받아야 한다. 140ms를 토막 내는 데는 필요 없다.

## Case 10 — 확인 스크립트가 선형으로 저장된 색을 읽었다

- `ModelBoxes`는 꼭짓점마다 색을 쓰고 three.js는 그것을 **선형**으로 저장한다. 스크립트가 저장된 숫자를 16진수로 바꿔 `#34d399`를 `#09a651`로
  읽었다. 스크립트를 고쳤다(견주기 전에 선형 → sRGB). 라벨의 색은 처음부터 문제없었다(`getHexString`으로 읽는다).

## Case 11 — 1024px에서 잘린 글자를 "잘린 글자" 검사가 보지 못했다

- **스크립트는 통과했는데 캡처에서 눈으로 찾았다:** 점수 옆의 설명이 "…matched a…", "…were…", "AOE 0.523 · AV…"로 끝났고, 찾은 짝의 문장은
  마지막 측정값을 잃었다("· attribute" 뒤가 없다).
- **검사가 놓친 까닭:** `truncate`가 붙은 요소는 건너뛰고(일부러 줄인 것으로 본다), 너비만 잰다. 높이가 고정돼 셋째 줄을 감추는 문단은
  "넓지" 않다.
- **고침:** 설명이 줄바꿈된다(`truncate` 없음). 문장은 세 줄을 쓴다(`h-12`). `b.js`에 새 검사 `CLIPPED`(문장의 `scrollHeight`, 설명의
  `scrollWidth`)를 1536, 1280, 1024에서.

## Case 12 — 짝은 결과 하나다 (단계 A의 첫 "고치지 않은 것"을 닫는다)

- 단계 A에서는 라벨 위에 그려진 모델 박스가 먼저 닿는 쪽이 눌렸고 둘은 서로 다른 선택이었다. 이제 찾은 라벨과 그 모델 박스는 **한 줄**이고
  (ID = 라벨의 ID) `rowOfSelection`이 어느 ID든 그 줄로 바꾼다. 두 박스가 함께 강조되고 패널은 짝을 설명한다.

## Case 13 — 단계 A의 스크립트가 낡았다 (예상한 대로)

- 82항목 가운데 30개가 단계 A의 화면을 말하고 있었다(모델 박스의 목록, "not scored", 맨 위 줄과 타임라인의 `N model boxes`). 하나씩 "화면이
  일부러 바뀐 것"으로 판단하고 채점된 화면에 맞게 다시 썼다. 읽기, 그리기, 메뉴, 그리기 호출 항목은 손댈 것이 없었다. 함께 쓰는 읽기 함수가
  MATCH WITHIN 버튼 넷을 클래스 칩으로 세기도 했다(2항목).

## Case 14 — 읽는 시간이 한동안 14 ~ 17초였다 (코드가 아니라 기계)

- **본 것:** 단계 B 도중 214MB 올리기가 1.0 ~ 1.1초가 아니라 14 ~ 17초 걸렸다.
- **재서 지운 것:** 디스크(Node로 파일 읽기: 정상), 스캐너(Node: 정상), 페이지의 스레드(한가함), 단계 B의 코드. 단계 A 빌드(`HEAD`의 복사본을
  3101번에 띄움)와 A/B로 견주니 똑같이 느렸다. 그때 Worker만으로 파일을 읽으면 앱 페이지에서 5 ~ 9초, 빈 페이지에서 0.12초였다.
- **그 뒤:** 측정 중에 Windows가 `KERNEL_SECURITY_CHECK_FAILURE`로 멈췄다. 다시 켠 뒤: 1.0 ~ 1.1초, 가장 긴 간격 17ms, 세 번. 저장소를
  확인했다(`git fsck`, 비었거나 0으로 채워진 파일 없음, 타입 오류 0, 테스트 전부 통과).
- **남긴 규칙:** 시간이 10배 어긋나면 새 코드를 의심하기 전에 **앞 커밋의 같은 빌드**를 잰다. 함께 적어 둠: `.next/cache`가 966MB까지 커져
  있었다(webpack의 캐시는 빌드마다 커진다. 지워도 된다).

## 고치지 않고 적어 둔 것 (단계 B)

- **공식 도구와는 견주지 않았다 — 사용자의 결정.** 앱은 참조 계산과 같다. nuscenes-devkit 1.2.0은 `numpy < 2`를 요구하는데 numpy 1.26은
  이 기계의 Python 3.13용 설치 파일이 없어 돌지 않을 가능성이 크다. 그렇게 말했고 사용자가 설치하지 않기로 했다. devkit은 점수를 다시
  계산해 볼 뿐이고, 올린 파일을 읽는 일은 거기에 기대지 않는다.
- **3D 화면의 가장자리 가까운 박스의 이름표가 화면 가장자리에서 잘린다**(1024px에서 "mode…"). 이름표는 박스에 붙어 있다(F1의 `BBoxLabel`).
  라벨의 이름표도 똑같다. 새로 생긴 것이 아니고 건드리지 않았다.
- **사진은 라벨 박스를 클래스 색으로 둔다.** 3D 화면은 결과 색이다. 사진은 보조 화면이고(규칙 5) Review가 보이는 것에 고른 모델 박스를 더해 보인다.
- **1536×700에서 패널을 스크롤해야** NDS와 클래스 표가 보인다(페이지가 아니라 패널 안의 스크롤). 결과의 문장이 세 줄을 쓰게 된 뒤다.
- **MATCH WITHIN은 수만 바꾼다.** 오차는 늘 2m에서, AP는 네 거리 전부로 잰다(벤치마크가 그렇다). 조건 줄의 툴팁이 그렇게 말한다.
- **장면의 첫 프레임이나 끝 프레임에서 라벨의 속도**는 있는 이웃 하나로 계산한다. 이웃이 없으면(한 번만 보인 물체) 모름이고 그 짝은 AVE에서
  빠진다. devkit의 규칙이다.
- 단계 A에서 그대로 열려 있는 것: 확인 창 없음, 0 … 1 밖의 점수, 한 프레임에 박스 500개 초과. (셋 다 단계 C에서 닫았다: 아래.)

## 배경 (단계 C — 입구와 경계, 2026-11-30)

단계 C는 파일을 읽는 것과 쓰는 것 사이에 질문을 두고, 거절을 창으로 바꾸고, 장면의 묶음을 표시하고, 연습용 파일을 건네고, 단계 A가 열어 둔
경계 둘을 정한다(사용자의 결정: 500개를 넘는 프레임은 받고 경고한다 / 0 ~ 1 밖의 점수는 받고 경고하고 슬라이더가 파일을 따른다).

- 단계 확인: `assets/F10/checks/c.js` 84항목, 배포용 빌드(3100번). 파일을 임시 폴더에 직접 만든다: 거절돼야 하는 것 아홉(이유마다 하나),
  일부만 맞는 것, 박스 한도를 넘는 것, 점수가 0 ~ 1 밖인 것, 열 장면을 다 다루는 것(`make_all_scenes_file.py`: 저장소의 연습용 파일 만들기를
  모든 장면에 돌린다), 이상한 것이 전부 든 것, 1.07GB 파일(`make_big.js`).
- 첫 실행: 72 통과 / 3 실패. 하나는 스크립트의 틀린 기대, 둘은 앱 문제(Case 15). 눈으로 봐서 셋을 더 찾았고(Case 16, 17) 조사 스크립트로 둘을
  더 찾았다(18, 19). 지금 스크립트는 그 하나하나를 본다.

## Case 15 — 슬라이더는 파일을 따랐는데 기준값은 따르지 않았다 (스크립트가 찾음)

- **찾은 것:** 점수가 −0.10 ~ 3.46인 파일에서 MIN SCORE 슬라이더는 정한 대로 −0.1 ~ 3.46으로 움직였다. 아래 끝으로 끌면 `0.00`, 위 끝으로
  끌면 `1.00`이 찍혔다. 0 아래의 박스는 끝내 들어오지 않았다.
- **원인:** 슬라이더의 범위는 컴포넌트에서 넓혔지만 값은 viewer store에 있고, 그 `setConfidenceThreshold`가 0 ~ 1로 자른다(MVP 때부터의 규칙).
- **고침:** 그 함수가 선택 인자 `bounds`를 받는다. 주지 않으면 전과 똑같이 0 ~ 1로 자르고, 페이지가 화면의 파일의 범위를 건넨다. 범위가 아닌
  값(유한하지 않음, 아래가 위보다 큼)은 믿지 않고 0 ~ 1을 쓴다. 0 ~ 1 밖의 값이 다른 화면으로 새지는 않는다: 모드나 모델이 바뀔 때마다 기준값을
  다시 놓는다(전부터 그랬다).
- **확인:** 아래 끝에서 그 프레임의 33개가 전부 나오고 3개가 0 아래다. 0.00에서는 딱 그 3개가 빠진다. 3.46에서는 그 점수의 박스 하나가 남는다.

## Case 16 — 이름과 숫자가 갈라졌고, 고치자 줄이 끊기지 않게 됐다 (눈으로, 그다음 재서 찾음)

- **먼저:** 1024px에서 합계 줄이 "mAP"와 "0.591" 사이에서 꺾였다. 잘린 글자 검사는 통과였다: 잘린 것은 없고 읽기 나쁠 뿐이었다. 캡처에서 봤다.
- **고친 것이 더 나빴다:** 이름과 숫자를 끊기지 않는 한 조각으로 만들었는데, 조각 사이에 띄어쓰기가 없어 줄 전체가 끊기지 않게 됐다. 334px
  패널 밖으로 30px 나갔다. 캡처로는 잘 보이지 않았고(마지막 낱말이 그냥 없었다) 조각들의 사각형을 읽어서 알았다(`scrollWidth` 364 > 334).
- **고침:** 조각 사이에 진짜 띄어쓰기. `c.js`가 둘 다 본다: 두 높이에 걸친 조각이 없는가, 패널의 오른쪽 끝을 넘는 것이 없는가.
- **검사 자체의 함정:** "꺾인 조각은 사각형이 둘 이상이다"는 틀렸다. 인라인 요소는 글자 토막마다 사각형이 하나라서 `NDS 0.644`는 **한 줄에서**
  셋이었다. 사각형들의 높이가 둘 이상인지를 봐야 한다.

## Case 17 — 낱말 중간에서 끊긴 주소 (눈으로 찾음)

- 메뉴의 공개 결과 파일 안내가 `nus` / `cenes.org/data/…`로 끊겼다(`break-all`). 주소를 따로 한 줄에 두고 끊기지 않게 했다. 함께 눈으로 찾은
  것: "1 of the 13,110 boxes … were left out" → "was".

## Case 18 — Tab이 창 밖으로 걸어 나갔다 (조사 스크립트로 찾음)

- **찾은 것:** 질문 창이 열린 채 Tab을 누르면 포커스가 창 뒤의 페이지로 갔다: `Explore`, `Review`, `Evaluate`, `Report`, 모델 칩. 그 상태의
  Enter는 열린 창 아래에서 그 버튼을 눌렀을 것이다(창이 막는 것은 창문 단축키로 가는 keydown이지, 버튼 자신의 눌림이 아니다).
- **고침:** Tab과 Shift+Tab이 창의 버튼 사이만 오간다. (본보기로 삼은 `ImportDialog`에도 같은 빈틈이 있다. 여기서는 건드리지 않았다: 아래.)

## Case 19 — 390px에서 모델 메뉴가 왼쪽 밖으로 (단계 A부터 있던 것)

- **조사 스크립트로 찾음:** 전화기 크기의 창에서는 칩이 왼쪽에 있는데 메뉴가 칩의 오른쪽에 맞춰 열려 x = −249에서 시작했다. 단계 A는 1024px를
  가장 좁은 폭으로 확인했다.
- **고침:** 메뉴의 왼쪽 끝을 열 때 재서 창 안에 둔다. 창 크기가 바뀌면 닫는다(장면 목록처럼).

## 고치지 않고 적어 둔 것 (단계 C)

- **실제 학습용 결과 파일(1.1GB)은 받지 않았다.** 큰 파일은 검증용 파일을 다섯 번 이어 붙인 1.07GB로, 학습용 묶음의 장면은 라벨에서 만든
  열 장면짜리 파일로 확인했다.
- **Chromium만.** 다른 브라우저는 보지 않았다(Worker에서 `File.stream()`을 읽는 것은 표준이지만 다른 곳에서 도는 것을 보지 않았다).
- **올린 것은 새로 고치면 사라진다.** 단계 D(IndexedDB)는 하지 않기로 했다. 창, 메뉴, 패널이 그렇게 말한다.
- **`ImportDialog`(Review와 표본 검수의 불러오기)도 Tab이 밖으로 나간다.** Case 18과 같은 빈틈이고 이 기능의 일이 아니다.
- **점수가 전부 0 ~ 1 밖인 파일**(가공하지 않은 출력, 예: 5 ~ 12)은 store의 MIN SCORE가 0.30인 채로 열리고 슬라이더는 아래 끝을 보인다. 모든
  박스가 세어진다(그런 파일에서 "0.30 이상"의 뜻 그대로다). 쉬는 값을 파일에 맞추지는 않는다. (코드에서 읽은 것이다. 그런 파일을 올려 보지는 않았다.)
- **0 ~ 1 밖 점수의 경고가 MIN SCORE 슬라이더를 말한다.** 슬라이더는 그 파일이 화면에 있을 때만 있다. 창에서는 그 문장이 "이렇게 된다"는 뜻이다.
- **묶음별 점수는 학습용 장면이 들어 있을 때만 계산한다.** 데이터가 묶음을 말하지 않는 장면을 다루는 파일은 합계 한 줄과 그렇다는 문장을 받는다.
- 단계 B에서 그대로: 화면 가장자리의 이름표, 사진의 클래스 색, 1536×700에서 패널 스크롤.
-->
