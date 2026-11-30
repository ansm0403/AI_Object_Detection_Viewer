# Edge Case Log — F10: 3D detection results (upload, draw, score)

> F10 is in progress. This file is written step by step; cases of a later step are added below.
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

<!-- KO (move to a localized file)
# 엣지 케이스 기록 — F10: 3D 탐지 결과 (올리기, 그리기, 채점)

> F10은 진행 중이다. 이 파일은 단계마다 쓴다. 뒤 단계의 사례는 아래에 더한다.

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
-->
