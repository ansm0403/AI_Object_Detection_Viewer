# Edge Case Log — usage findings fixed (the nine that came first)

> Cases found on 2026-11-29 while fixing the first nine findings of the usage session (#19, #20,
> #45, #44, #35 / #46 and three document sentences). See `post-mvp-checklist.md` → "Usage findings
> fixed", `architecture.md` → "Records in and out", and `docs/plan-feature/assets/fix-usage/`
> (`compare.html`, `checks/`, `2026-11-29_e/` for the edge script's captures). Not a feature, so the
> file has no F number.

## Context

- Affected modules: `lib/review/` (`look`, `practice-flag`, `reset-text`, `import`, `import-text`),
  `lib/sampling/` (`import`, `import-text`, `clear-text`), `store/review-store`, `store/edit-store`
  (`replaceScope`), `components/review/` (`RecordsMenu`, `ExportMenu`, `ImportDialog`,
  `useReviewImport`, `usePracticeMode`), `components/sample-check/` (`SampleBar`,
  `useSampleCheckController`, `useSampleImport`, `useSampleCheck`), `app/page.tsx`.
- Everything was run on the **production build** (`npm run build`, `npx next start -p 3100`),
  headless Chromium (Playwright, software GL), 1536×700 unless a size is given, in a browser
  context of the script's own (empty storage).
- Step checks: `a` 41, `b` 26, `c` 53, `d` 43 items. The edge script `e` (13 items) holds conditions
  none of those tried: the box editor open during an import, two tabs, a double click on "Import",
  the Enter key, a click outside the dialog, 390 px, a 420 px high window.

---

## Case 1 — A double click on "Import" closed the dialog before its result could be read (fixed)

**Symptom.** In the import dialog a double click on `Import` imported the file and the dialog was
gone. The records were right; the sentence that says what was imported was never seen.

**Root cause — two, found one after the other.**
1. After the import the footer shows `Close` where `Import` was, so the second click of the pair
   could land on it. A guard was added that ignores `Close` for 0.4 s after the import, with the
   time recorded in an effect that runs when the result arrives. It did nothing: the second click
   is delivered before that effect runs.
2. With the time recorded in the click itself the dialog STILL closed. After the import the dialog
   is shorter (the two choices give way to one sentence) and is centred again, so the footer moves
   up — the second click lands below the dialog, on the backdrop, and a pointer-down on the backdrop
   closes the dialog.

**Fix.** `ImportDialog` records the time in the `Import` click and every close BY POINTER (the
`Close` button, the ✕, the backdrop) waits `lookedLongEnough` (0.4 s, the verdict rule). `Escape`
closes at once — it is not what a double click produces.

**How it was found.** Edge script `e`, item E2 — failed twice, once per cause. The step checks click
once and wait.

## Case 2 — The dialog's column heads wrapped to two lines (fixed; found by eye)

**Symptom.** "IN THIS / BROWSER" and "IN THE / FILE" each broke into two lines above the count
table. The check script had passed: its "nothing is cut" test compares `scrollWidth` with
`clientWidth`, and a wrapped line is not cut.

**Fix.** `whitespace-nowrap` on the two heads.

**Lesson (again — F7.5 and F8 each had one of these).** A script that passes says nothing about
what it does not measure. The capture of every new screen is looked at.

## Case 3 — A literal byte-order mark in the source failed lint (fixed before it was built)

**Symptom.** `no-irregular-whitespace` at the line that strips a leading BOM from a file's text.
The regular expression had been written as `/^﻿/` and reached the file as the character itself.

**Fix.** No such character in source: `text.charCodeAt(0) === 0xfeff ? text.slice(1) : text`, and
`String.fromCharCode(0xfeff)` in the test.

---

## Checked, no change needed

- **Practice restored on a reload: are the real boxes on screen for a moment?** No. The flag is read
  in an effect right after mount, before the catalog has arrived, and `useScenes` shows nothing until
  the practice set is built. The badge was polled every 40 ms through a reload: `(no badge)` → `PRACTICE
  · LABELS MODIFIED`, never `MEASURED` with rows on screen (`a`, 19-06).
- **sessionStorage blocked** (the getter throws): the page works, Practice turns on, a reload falls
  back to the real mode — the behaviour from before the fix (`a`, 19-19 / 19-20).
- **An unknown stored value** (`"true"`): read as off (`a`, 19-18).
- **A second tab of the same browser:** starts on the real annotations and sees the same records
  (`a`, 19-10 / 19-11).
- **The look rule and things that must not be held back:** a reject reason typed right after "R", "C"
  on a reviewed box, deliberate verdicts half a second apart, the Korean input method, the buttons
  (`a`, 20-03 … 20-12). A frame switch with the same object selected counts as a new box (20-10).
- **The box editor open on the box whose edit an import replaces:** the dialog opens over the editor,
  arrow keys and Ctrl+Z typed meanwhile do not reach the box, the stored edit becomes the file's, no
  page error (`e`, E1). The editor stays open afterwards.
- **Two tabs:** a delete and an import in one tab show in the other without a reload, and a verdict
  given there afterwards keeps the imported records (`e`, E4) — the existing `storage` listener.
- **Enter on the freshly opened dialog:** imports with "Add what is missing", the safe default; the
  browser's own verdict on a shared box stays (`e`, E5).
- **A click outside the dialog:** closes it, nothing imported (`e`, E3).
- **390 px and a 420 px high window:** the dialog stays inside the window, no sideways page scroll,
  `Import` reachable (its middle scrolls) (`e`, E6 / E7).
- **Scenes still loading:** the import waits ("The scenes are still loading …") and the same dialog
  becomes usable when the last scene arrives (`c`, C-47 / C-48). The sample check's menu is disabled
  until the sample can be drawn (`d`, D-38).
- **The browser refuses to save:** the imported records are on screen and the bar says `NOT SAVED`
  (`c`, C-49).
- **Files that are not ours:** CSV, another program's JSON, a cut-off file, an unknown version, the
  other screen's export — each refused with its reason, storage untouched (`c`, C-30 … C-35; `d`,
  D-30 … D-33).
- **1024 px:** the wider menu (300 px) and the sample bar with the menu button are inside the
  window; the top bar is one line (`b`, B-24; `d`, D-37).

## Script and process mistakes (so the next session does not repeat them)

- **A check script was edited while a batch was running.** F8 `e.js` was changed for the new menu
  wording during the step-A regression; the batch reached it afterwards and ran the new script
  against the old build, which stopped at the first locator (19 items passed, then a timeout).
  Scripts are not touched while a batch runs.
- **"No existing script presses a verdict key within 0.4 s" was said without checking, and was
  wrong.** After adding the look rule to the review screen (#20) the step-A regression passed, and
  the conclusion was that the old scripts already waited long enough. On the final build F8 `g.js`
  failed one item (G7: two of three rejects were set up after a 0.3 s wait, and one was not taken —
  "Rejected 1 / 2" instead of "… / 3"). Searching then found five places that wait less than 0.4 s
  between selecting a row and a verdict key (F8 `f.js` ×2, `f2.js`, `g.js` ×2) and five that wait
  exactly 0.4 s (`f.js` ×2, `e.js` ×2, `g.js`). They had passed only because the click itself takes
  time; such a script passes or fails by the load of the machine. All ten now wait 0.6 s. **A rule
  with a time in it makes every script that waits near that time flaky — search for the waits, do
  not infer from one green run.**
- **A step's check went stale within the session.** Step B's script expected three menu items;
  step C added "Import JSON…". The same change made four items of F8 `e.js` fail (they compare the
  enabled / disabled state of the items as a list of three). Neither showed until everything was
  run again on the final build. Expectations corrected to four items.
- **Unit tests failed while the browser batch ran** (1 – 3 failures, different each time): the
  heavy shipped-data tests took 7 s against the 5 s limit under load. With the machine idle all
  pass. Tests are counted with nothing else running.
- **The Git Bash heredoc again:** a Python snippet with `\\'` inside a heredoc lost the backslash
  and wrote two broken test titles; a longer one failed to parse at all. Multi-line edits are
  written to a file and run from there.
- **First-run failures of the new scripts:** two, both in the script (the scene picker was not
  opened before clicking a scene; the timeline's button reads "↺ Reset", not "Reset").

## Could not be verified

- The user's own browser (its records were never read or written) and a real GPU.
- A tab running an OLDER build beside this one. (It rewrites the whole stored value like any tab;
  the format is the same, so nothing new is at risk — but it was not run.)
- An import of thousands of rows. The largest file tried holds 100 verdicts.
- Ctrl+Z in the box editor after a "replace" that changed the very box being edited.

## Known limits

- Focus is not trapped inside the dialog: Tab can reach controls behind it (keys typed there are
  still stopped before the shortcuts).
- "Add" decides per box, not per field and not by time: when both sides have a record, the
  browser's stays even if the file's is newer. The dialog says how many boxes that is.
- A real export made while scenes were still loading covers fewer than ten scenes; "replace" with
  such a file leaves the other scenes' records alone (the dialog says "N of 10 scenes").
- The practice flag is per tab: a duplicated tab inherits it (the browser copies sessionStorage),
  a new tab does not.

<!-- KO (move to a localized file)
# 엣지 케이스 기록 — 사용법 세션에서 찾은 것 고치기 (먼저 고친 아홉 가지)

2026-11-29에 아홉 가지(19, 20, 45, 44, 35 · 46번과 문서 3건)를 고치며 찾은 것이다. 기능이 아니라서 F 번호가 없다.
전부 배포용 빌드(3100번), 스크립트가 띄운 새 브라우저(빈 저장소), 1536×700에서 봤다. 단계 확인은 `a` 41, `b` 26, `c` 53,
`d` 43항목이고, 엣지 스크립트 `e`(13항목)는 그 넷이 해 보지 않은 조건이다: 편집 화면이 열린 채 불러오기, 탭 두 개, `Import`
더블 클릭, Enter, 창 밖 클릭, 390px, 높이 420px.

- Case 1: `Import`를 더블 클릭하면 결과 문장을 읽기도 전에 창이 닫혔다. 원인이 둘이었다. ① 불러온 뒤 `Import` 자리에
  `Close`가 놓여 두 번째 클릭이 거기 떨어질 수 있다. 결과가 온 뒤의 효과(effect)에서 시각을 재는 지킴을 넣었지만 소용없었다:
  두 번째 클릭이 그 효과보다 먼저 도착한다. ② 클릭 순간에 시각을 재도 닫혔다. 불러온 뒤 창이 짧아지며 가운데로 다시 놓여
  아래쪽 버튼 줄이 위로 올라가고, 두 번째 클릭은 창 아래의 바깥(누르면 닫히는 자리)에 떨어진다. 고침: `Import`를 누른 순간의
  시각을 적고, **마우스로 닫는 모든 길**(`Close`, ✕, 창 밖)이 0.4초(판정과 같은 규칙)를 기다린다. `Esc`는 바로 닫는다.
  엣지 스크립트의 E2가 원인마다 한 번씩, 두 번 실패하며 찾았다.
- Case 2: 창의 표 머리글("IN THIS BROWSER", "IN THE FILE")이 두 줄로 꺾였다. 스크립트는 통과했다("잘리지 않음" 검사는 넘침만
  보고, 꺾인 줄은 넘친 것이 아니다). **캡처에서 눈으로 찾았다.** 머리글을 한 줄로 고정했다. F7.5, F8에서도 한 번씩 있었던
  종류다: 스크립트가 통과해도 캡처를 본다.
- Case 3: 파일 맨 앞의 BOM을 걷어내는 줄에 `﻿`가 글자 그대로(보이지 않는 문자로) 들어가 린트가 실패했다. 소스에 그
  문자를 두지 않고 문자 코드(`0xfeff`)로 쓴다. 빌드하기 전에 고쳤다.
- 확인했고 고칠 것이 없던 것: 새로 고칠 때 실제 박스가 잠깐이라도 뜨는가(뜨지 않는다. 배지를 40ms마다 읽었다) / sessionStorage가
  막혔을 때(동작하고, 새로 고침하면 전처럼 꺼진다) / 알 수 없는 저장값 / 다른 탭 / 0.4초 규칙이 막으면 안 되는 것(`R` 직후의
  사유, `C`, 0.5초 간격의 판정, 한글 입력, 버튼) / 고치던 박스의 수정이 불러오기로 바뀔 때(창이 편집 화면 위에 뜨고, 그동안
  누른 화살표와 Ctrl+Z는 박스에 닿지 않고, 오류 없음) / 탭 두 개(지우기와 불러오기가 새로 고침 없이 다른 탭에 보인다) /
  Enter(안전한 기본값인 "없는 것만 채우기"로 불러온다) / 창 밖 클릭 / 390px과 높이 420px / 장면이 덜 받아졌을 때(기다린다) /
  저장이 막혔을 때(`NOT SAVED`) / 우리 것이 아닌 파일들(이유와 함께 거절, 저장소 그대로) / 1024px.
- 스크립트와 절차의 실수: **회귀가 도는 도중에 확인 스크립트를 고쳤다**(F8 `e.js`가 새 글자로 옛 빌드를 검사하다 19항목 뒤
  멈춤. 도는 동안에는 건드리지 않는다) / **"기존 스크립트는 0.4초 안에 판정 키를 누르지 않는다"를 확인 없이 말했고 틀렸다**
  (단계 A의 회귀가 통과한 것만 보고 그렇게 결론지었다. 마지막 빌드에서 F8 `g.js`의 한 항목이 실패했고, 찾아보니 줄을 고른 뒤
  0.4초보다 짧게 기다리는 곳이 다섯, 정확히 0.4초인 곳이 다섯이었다. 클릭에 걸리는 시간 덕에 통과했을 뿐이라 컴퓨터가
  바쁘면 결과가 바뀐다. 열 곳 모두 0.6초로 고쳤다. **시간이 든 규칙을 넣으면 그 시간 근처에서 기다리는 스크립트가 흔들린다.
  한 번 통과한 것으로 짐작하지 말고 기다림을 찾아본다**) / 단계 B의 "메뉴 항목이 셋"이 단계 C에서 낡았다(F8 `e.js`의 네 항목도
  같은 이유. 마지막 빌드에서 전부 다시 돌려서야 나왔다. 넷으로 고침) / 브라우저 회귀가 도는 동안 단위 테스트가 1 ~ 3개 실패(무거운 테스트가 5초 제한을
  넘김. 조용할 때는 전부 통과) / Git Bash의 heredoc이 역슬래시와 따옴표를 또 깨뜨림(여러 줄 수정은 파일로 써서 실행) /
  새 스크립트의 첫 실행 실패 둘은 스크립트 쪽(장면 고르기를 먼저 열지 않음, 타임라인 버튼의 글자가 "↺ Reset").
- 확인하지 못한 것: 사용자의 실제 브라우저와 실제 GPU / 옛 빌드가 떠 있는 탭과 함께 쓸 때 / 수천 줄짜리 파일(가장 큰 것이
  판정 100개) / 고치던 박스가 "바꾸기"로 바뀐 뒤의 Ctrl+Z.
- 알려진 한계: 창 안에 포커스를 가두지 않는다(Tab으로 뒤의 버튼에 닿을 수 있다. 거기서 친 키는 단축키에 닿기 전에 막힌다) /
  "없는 것만 채우기"는 박스 단위다(양쪽에 기록이 있으면 파일의 것이 더 새것이어도 브라우저의 것이 남는다. 창이 그런 박스의
  수를 말한다) / 장면이 덜 받아졌을 때 내보낸 파일은 열 장면보다 적게 다루고, "바꾸기"는 나머지 장면을 건드리지 않는다 /
  연습 모드 기억은 탭 단위라, 탭을 복제하면 따라가고 새 탭은 따라가지 않는다.
-->
