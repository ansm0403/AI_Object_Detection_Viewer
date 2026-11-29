# Edge Case Log — usage findings fixed, second round (wording, display, small behaviours)

> Cases found on 2026-11-29 / 30 while fixing 25 of the remaining 43 usage findings (text and
> display: #1, #2, #3, #7, #12, #21, #22, #27, #31, #32, #34, #37, #39, #40, #43, #47; small
> behaviours: #4, #8, #9, #10, #15, #17, #30, #33, #41). See `post-mvp-checklist.md` → "Usage
> findings fixed — second round", `architecture.md` → "Wording as data, Escape, Reset view", and
> `docs/plan-feature/assets/fix-usage-2/` (`compare.html`, `checks/`). Not a feature, so the file
> has no F number.

## Context

- Affected modules: `lib/review/` (`progress`, `queue-text`, `export-text`, `escape`, `shortcuts`),
  `lib/evaluation/describe`, `lib/search/` (`conditions`, `search`), `lib/sampling/`
  (`sample-check`, `describe`), `lib/ui/distance`, and the components that show them
  (`header`, `filters`, `timeline`, `object-list`, `review`, `evaluation`, `explore`,
  `sample-check`, `viewer-2d`, `viewer-3d`), `app/page.tsx`.
- Everything was run on the **production build** (`npm run build`, `npx next start -p 3100`),
  headless Chromium (Playwright, software GL), in a browser context of the script's own.
- Bundle checks: `a` 32, `b` 32, `c` 32, `d` 32, `e` 37 items. The edge script `f` (14 items) holds
  the conditions none of those tried: "Reset view" while the view glides, a double click on it,
  playback, a held Escape, the Korean input method, the condition form open with a box selected, an
  edit made and reverted, Escape the moment the sample check opens, prediction files that fail to
  load, a browser that refuses storage, two tabs, 390 px.

---

## Case 1 — "Reset view" pressed while the view was still gliding did nothing (fixed)

**Symptom.** A fast drag, then "Reset view" at once: three seconds later the camera stood where the
drag had been heading (`[-47.8, 0.5, 30.9]`), not at the first view (`[11.6, 25.1, 61.9]`). Pressed
after the view had come to rest it worked.

**Root cause.** OrbitControls with damping does not apply a drag when it happens: it keeps the
rotation as a pending amount and applies a twentieth of what is left on each frame. Right after a
fast drag almost all of it is still pending. The reset set the camera's position — and the pending
rotation was then applied to THAT position over the next frames.

**Fix.** `CameraPlacement` (in `Scene.tsx`) first lets go of the remainder: one `update()` with
damping switched off applies it at once and clears it, then the camera and the look-at point are
set. It does the same when a new scene is framed (the same thing could happen there).

**How it was found.** Edge script `f`, F-01. The bundle check `e` waits 2.6 s after its drags.

## Case 2 — Leaving the sample check came back to another photo of the same object (fixed)

**Symptom.** In Evaluate a car that the FR photo MISSED was selected, then the sample check was
entered and left again. Scene, frame and the car were back — but shown in the BR photo, where the
same car is FOUND. The row and the panel therefore said something else than before.

**Root cause.** Selecting a box picks the camera that shows it best (`useActiveCamera`). "Go back
to where the reviewer was" restored the scene, the frame and the selection, and the selection then
chose the camera.

**Fix.** The origin remembers the camera on screen, and an effect puts it back once the origin's
scene, frame and selection are all on screen (it gives up after three seconds, so a reviewer who
has moved on is not pulled back).

**How it was found.** Edge script `f`, F-09 ("the same row selected" compared the row's text, which
differs between the two photos). A probe then showed scene, frame and box were right at every delay
and only the camera differed.

## Case 3 — A click on the camera name in the photo's note also dropped the selection (fixed)

**Symptom.** "Selected box is outside CAM_BACK_RIGHT · seen by **FR**": clicking FR went to the FR
photo — with nothing selected any more.

**Root cause.** The note is drawn over the photo, and a click on the photo's background deselects.
The button's click bubbled to that handler.

**Fix.** `stopPropagation()` in the button's click. Found by bundle check `e`, E-11.

## Case 4 — A hook below an early return (fixed before it was built)

**Symptom.** None on screen: found while re-reading the diff. `outsideCameras` was a `useMemo`
placed after the page's early return for "nothing to show yet". The first render (loading) would
run fewer hooks than the next one, which React reports as an error and the page would not come up.

**Fix.** A plain `map` instead of a hook. The lint in this repository does not have the
rules-of-hooks rule (an `eslint-disable` comment naming it failed lint as "rule not found"), so this
kind of mistake is caught by reading, by the type check not at all, and by the first page load.

## Case 5 — Wider text cut what was next to it (four places; fixed; three found by eye)

| Where | What happened | Fix |
|---|---|---|
| Object list, every width | the distance column widened for "22.5 m" cut "person" to "pers…" | the column is 36 px — the text measures 34.1 px; "person" needs 43.5 px and now gets 45 |
| Queue bar under 1400 px | "5 to review · 35 hidden" squeezed the Order dropdown to 55 px ("Scene") | below 1400 px the word "Order" gives way while the hidden count is shown (dropdown 90 px) |
| Result list footer under 1400 px | "+ 29 boxes not in this pho…" next to "J / K to step" | below 1400 px the noun gives way: "+ 29 not in this photo" |
| 3D view at 1024 px, practice set with an edit | "Reset view" ran 40 px into the name tag | below 1280 px the button is the arrow alone |

The first three passed the scripts and were seen in the captures. The third passed because the
script skipped elements with `truncate` — the mistake the handoff already warns about. The checks
now measure "the name is not cut", "the dropdown is at least 80 px" and "the footer is not cut, also
not by an ellipsis".

---

## Checked, no change needed

- **A double click on "Reset view"**: the same as one click (`f`, F-02).
- **Playback**: "Reset view" puts the camera back and the frames keep running; Escape deselects and
  does not stop the playback (`f`, F-03 / F-04).
- **A held Escape**: acts once; auto-repeats that arrive after a new selection do not drop it
  (`f`, F-05).
- **One press, one thing**: with the Export menu, the scene list, the condition form, the import
  dialog, the report or the box editor open, Escape closes that and the selection stays; while
  typing a note it only leaves the field (`e`, E-17 … E-23; `f`, F-07).
- **An edit made and reverted**: the "original labels · …" note of Evaluate goes away (`f`, F-08).
- **Prediction files that fail to load (HTTP 500)**: Evaluate shows `PREDICTIONS UNAVAILABLE`, the
  slider's floor falls back to 0, no page error (`f`, F-11).
- **A browser that refuses storage**: the new wording is there with `NOT SAVED`; Escape deselects
  and leaves the sample check; no page error (`f`, F-12).
- **Two tabs**: a box that tab A's filter hides is reviewed in tab B — tab A's "N hidden" drops by
  one without a reload (`f`, F-13).
- **390 px (stacked layout)**: no sideways page scroll in Review (with the "outside" note and the
  hidden count), Evaluate with a class filter, Explore with the longest value wording, the sample
  check (`f`, F-14).
- **The widest top bar** (four-digit counts, "88 edited", "Not saved"; real annotations and
  practice set): one line at 13 widths from 1024 to 1536 px, at least 54 px to spare (`a`, A-28 /
  A-29).
- **The list's distance and the distance filter**: at eight filter settings × 40 rows a row is shown
  exactly when its printed distance is within the filter (`b`, B-03).

## Script and process mistakes (so the next session does not repeat them)

- **Three stale scripts were missed in bundle A.** The plan listed "F7.5 (6 lines) and F8 `f2`";
  the earlier `fix-usage` scripts were not run. They failed in bundle B: two items compared the top
  bar's text as a whole (no "· this scene"), two lines found the timeline button by the text
  "Reset". **After renaming a text, run every folder's scripts that touch that screen, not only the
  ones a search for the old text turned up.**
- **Searching scripts for a word over-counted.** "66 places read a list distance" was said from a
  pattern count; read line by line, nearly all were the editor's "moved 0.50 m" and the report's
  "0–10 m". "Scripts read `other camera` and `Show`" was the same. Counts from a pattern are a
  place to start reading, not a fact to report.
- **`innerText` drops the space between two elements** (again): "MATCHES404", "photos(needs ≥ 3)",
  "Exit sample checkEsc". Ten of the first-run failures of bundle D were this or a too-greedy
  element lookup. Read the element, or normalise.
- **A heading that changes with the state.** The sample panel's "Estimate so far" becomes
  "Estimate" once every item is judged; a script that found it by the first text returned nothing
  for exactly the case under test.
- **The Git Bash heredoc again** — and `GROUPS` is a reserved variable of bash (an environment
  variable of that name never reached the script). Multi-file edits were written to a Python file
  with the Write tool and run from there, each replacement asserted to match exactly once.
- **`sed -i` on an expectation with a regular expression in it** wrote the pattern without its
  backslashes once (`\s*\d+` → `s*d+`). Such lines are edited with the editor tool.

## Could not be verified

- The user's own browser (never read or written) and a real GPU.
- The tooltips as they look on hover (their `title` text was read).
- "4 of 10 scenes" on the download items while scenes are still loading (unit-tested only).
- The note of Evaluate with more than one edit (unit-tested only).
- A press of Escape that the Korean input method swallows while composing (key `Process`): it does
  not deselect, like every key that is not a letter or a digit (`f`, F-06, noted).

## Known limits

- "Reset view" goes to the first view of the SCENE (the framing taken from its first frame), not to
  a view fitted to the frame on screen.
- The printed list distance is rounded UP to 0.1 m, so it can overstate the distance by less than
  0.1 m. That is what makes it agree with the filter.
- Leaving the sample check through the mode switch (clicking Review / Explore) stays on the sample's
  scene, as before: only "Exit sample check" and Escape go back.
- The preset's "replaces the conditions" is in its tooltip only; the click still replaces without
  asking (the behaviour was left alone on purpose).

<!-- KO (move to a localized file)
# 엣지 케이스 기록 — 사용법 세션에서 찾은 것 고치기, 두 번째 (글자와 표시, 작은 동작)

2026-11-29 ~ 30에 남은 43가지 가운데 25가지를 고치며 찾은 것이다. 전부 배포용 빌드(3100번), 스크립트가 띄운 새 브라우저에서 봤다.
묶음 확인은 `a` 32, `b` 32, `c` 32, `d` 32, `e` 37항목이고 엣지 스크립트 `f`(14항목)는 그 다섯이 해 보지 않은 조건이다.

- Case 1: 3D 화면이 아직 미끄러지는 중에 `Reset view`를 누르면 되돌아가지 않았다. 조작기(OrbitControls)는 감속(damping)이 켜져
  있으면 끈 만큼을 바로 적용하지 않고 "남은 회전"으로 들고 있다가 프레임마다 조금씩 적용한다. 되돌린 위치에 그 남은 회전이
  다시 적용됐다. 되돌리기 전에 감속을 끈 채 한 번 갱신해 남은 것을 비운다. 엣지 스크립트 F-01이 찾았다.
- Case 2: 표본 검수에서 나오면 장면, 프레임, 고른 박스는 돌아오는데 보던 카메라가 달랐다(FR 사진에서 놓친 차가 BR 사진의
  "찾음"으로 보였다). 박스를 고르면 가장 잘 보이는 카메라가 자동으로 골라지기 때문이다. 들어갈 때의 카메라를 기억했다가, 자리와
  선택이 다 돌아온 뒤에 되돌린다(3초가 지나면 포기한다). F-09가 찾았다.
- Case 3: 사진 아래 안내의 카메라 이름을 누르면 그 카메라로 가면서 선택이 풀렸다. 클릭이 사진 바탕("빈 곳 = 선택 풀기")까지
  전달됐다. 버튼에서 전달을 끊었다. E-11이 찾았다.
- Case 4: 훅(`useMemo`)을 "아직 보여 줄 것이 없음"으로 일찍 끝나는 줄 아래에 썼다. 첫 화면이 뜰 때 오류가 났을 코드다. 빌드
  전에 다시 읽다 찾았다. 이 저장소의 린트에는 훅 규칙이 없어 읽어서만 잡힌다.
- Case 5: 글자가 길어져 옆 칸이 잘린 곳 넷. 목록의 `person` → `pers…`(거리 칸을 잰 값 36px로) / 좁은 폭에서 순서 고르는 칸이
  `Scene`(숨은 수가 보일 때 `Order` 낱말을 뺌) / 결과 목록 맨 아래 줄의 말줄임(`boxes`를 뺌) / 1024px 연습 모드에서 `Reset view`가
  이름표와 겹침(화살표만). 앞의 셋은 스크립트가 통과시켰고 캡처에서 찾았다. 셋째는 스크립트가 말줄임 칸을 빼고 검사한 탓이다.
- 확인했고 고칠 것이 없던 것: `Reset view` 더블 클릭 / 재생 중 / 꾹 누른 `Esc` / 한 번에 한 가지(메뉴, 장면 목록, 조건 창,
  불러오기 창, 보고서, 편집 화면, 메모 칸) / 수정을 되돌린 뒤의 안내 / 예측 파일이 안 올 때 / 저장이 막힌 브라우저 / 탭 두 개 /
  390px / 맨 위 줄이 가장 빡빡한 경우(13개 폭, 여유 최소 54px) / 목록의 거리와 필터(8가지 × 40줄).
- 스크립트와 절차의 실수: 묶음 A에서 낡은 스크립트 셋을 놓쳤다(옛 fix-usage 폴더를 돌리지 않았다. 묶음 B에서 나왔다) / 글자를
  세어 "스크립트 66곳"이라고 말한 것이 틀렸다(읽어 보니 거의 다 다른 글자였다) / `innerText`가 칸 사이의 띄어쓰기를 잃는다(묶음
  D의 첫 실행 실패 열 개) / 상태에 따라 바뀌는 제목(`Estimate so far` → `Estimate`) / Git Bash의 heredoc과 예약 변수 `GROUPS` /
  정규식이 든 줄을 `sed`로 고치다 역슬래시를 잃음.
- 확인하지 못한 것: 사용자의 실제 브라우저와 실제 GPU / 툴팁이 뜨는 모습 / 장면이 덜 받아졌을 때의 `4 of 10 scenes`(단위
  테스트만) / 수정이 여럿일 때의 안내(단위 테스트만) / 한글 조합 중에 입력기가 삼킨 `Esc`.
- 알려진 한계: `Reset view`는 그 장면의 처음 모습으로 간다(지금 프레임에 맞춘 모습이 아니다) / 목록의 거리는 0.1m 단위로
  올림한 값이다 / 모드 버튼으로 표본 검수를 떠나면 전처럼 그 자리에 남는다 / 프리셋이 조건을 바꾼다는 말은 툴팁에만 있다.
-->
