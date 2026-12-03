# Edge Case Log — F12, the language button (English ↔ Korean sentences)

> Cases found on 2026-12-03 – 04 while building F12. See `post-mvp-checklist.md` → F12,
> `architecture.md` → "The language of the sentences (F12)", the design doc
> `docs/plan-feature/F12_korean_sentences.md` and `docs/plan-feature/assets/F12/` (`compare.html`,
> `sentences.html`, `checks/`).

## Context

- Affected modules: `lib/i18n`, `store/language-store`, `components/language`, and every component
  and `lib/` wording function that puts a sentence on screen.
- Everything was run on the **production build** (`npx next start -p 3100`), headless Chromium
  (Playwright, software GL), in browser contexts of the scripts' own.

---

## Case 1 — The timeline's controls grew by 34 px while a scene was loading (found by the check; fixed)

**Symptom.** With the new button in the scene row, opening a scene that was not in memory widened the
timeline's controls from 324 to 358 px for as long as it loaded; the frame cells jumped.

**Root cause.** While loading, the picker reads "scene-0916 → scene-1077…", about 50 px more than
"scene-0916 7 / 10". The row had that room before the button took it.

**Fix.** The button is not rendered while a scene is loading (`app/page.tsx`, `scenePicker`). It stays
when a scene FAILED, so the language can be changed on the error screen.

**The check nearly missed it.** The first version of A-5 pressed "Next scene" with all ten scenes already in
memory: the loading text never appeared and the item passed without testing anything. It now holds the
scene's files back for seven seconds and first checks that the loading text IS on screen.

## Case 2 — Korean broke in the middle of a word (seen in the capture; fixed)

**Symptom.** "이유를 고르세 / 요" in the review panel.

**Root cause.** The CSS default lets a line break between any two Korean syllables.

**Fix.** `html:lang(ko) body { word-break: keep-all }` in `global.css`. English is untouched; elements with
their own `break-all` (file names, ids) keep it.

## Case 3 — Playwright opens a KOREAN browser on this machine (found before building; scripts changed)

**Symptom.** None yet — measured in the design session: `navigator.language` is `ko` in a default context.
With "follow the browser's language" every older check script, which finds elements by English text, would
have failed.

**Fix.** `--lang=en-US` in the 15 places that call `chromium.launch` (one line each).

## Case 4 — The sentence for a refused 3D result file is built in a Worker (handled)

The Worker has no React and no store, so it cannot read the language. The page sends it with the request
(`ReadRequest.lang`). It is held in a ref: a language switch during a read must not restart the read.
A file that was refused keeps the language it was refused in until it is dismissed.

## Case 5 — An English sentence counted records and called them boxes (old; fixed)

The import dialog said "On the 2 boxes that are in both" for ONE box that carried a review and an edit: the
number is records. Seen while translating. The English now says "records"; its unit test and
`fix-usage/checks/c.js` were updated.

## Case 6 — The list of sentences showed code, so nobody could judge it (found by the user; fixed)

**Symptom.** `sentences.html` printed `${photos > 1 ? …}` and `<span className=…>`. The user could not tell
what would be on screen. The second half of the same remark: many of the sentences themselves were long
and used unusual words.

**Fix.** `checks/sentences.js` renders each text with sample values; parts that appear only sometimes are in
[brackets]. Every Korean sentence was reviewed and most of the long ones rewritten: the conclusion first,
one idea per sentence, common words. The caveats (sample, range, "not the model's performance") were kept.

**Lesson.** A page made for reading is checked by reading it, not by "every image loads".

## Case 7 — Four regression failures that were not F12's (checked against the base commit)

The full regression ended with F10 A-11, B-01, C-62 (no drawing gap of 100 ms or more while a big file is read) and
F8 `h` (the panel still empty 0.1 s after typing; the preview comes after 0.2 s) failing on the F12 build, again when
rerun alone. A build of `6dab3fa` — the commit before F12 — was made in a `git worktree` and the same scripts were run
against it: A-11 and B-01 failed there too, F8 `h` failed in 2 of 4 runs, C-62 had failed before F12 on 2026-12-02.
Every script ran about twice as long as two days earlier. Not F12; nothing was changed. The fifth failure, F8 `f`, was a
script pressing A 0.3 s after a selection while the app ignores a verdict for 0.4 s: its wait is now 0.6 s.

## Not a product case, but it cost time

- **vitest does not start from a lower-case drive** (`c:` instead of `C:`): all 120 files fail with
  "failed to find the runner". Run it from `C:/…`.
- **Git Bash heredocs change backslashes.** Scripts with regular expressions or `\n` are written with the
  editor's Write tool.
- **`TaskStop` leaves the children running** (the `next start` server, the browser of a check). They were found by
  their start time and command line and stopped by PID.

## Could not be verified

- The user's own browser and a real GPU; a touch device; the Vercel deployment; how the native tooltips look
  on hover (they cannot be captured; the list was read instead).
- A flash of English before Korean appears: the page is rendered on the server in English and the language
  is set after mount. The first screen is the loading skeleton, which holds almost no text. Not measured.

<!-- KO (move to a localized file)
# 경계 사례 — F12 한/영 전환 버튼

- **사례 1. 장면을 불러오는 동안 타임라인 조작부가 34px 넓어졌다(확인 스크립트가 찾음, 고침).** 불러오는 동안 글자가 길어지는데("scene-0916 → scene-1077…") 새 버튼이 그 자리를 차지했다. 불러오는 동안에는 버튼을 그리지 않는다(실패했을 때는 그린다). 첫 확인은 장면이 이미 다 올라와 있어 아무것도 시험하지 않고 통과했다: 지금은 파일을 7초 붙잡아 두고, 불러오는 글자가 정말 보이는지부터 확인한다.
- **사례 2. 한글이 단어 중간에서 꺾였다("고르세 / 요", 캡처에서 봄, 고침).** `html:lang(ko) body { word-break: keep-all }`. 영어는 그대로다.
- **사례 3. 이 컴퓨터의 Playwright는 한국어 브라우저로 열린다(만들기 전에 잼).** 옛 확인 스크립트는 영어 글자로 요소를 찾으므로 `chromium.launch` 15곳에 `--lang=en-US`를 넣었다.
- **사례 4. 3D 결과 파일을 거절하는 문장은 Worker가 만든다.** 언어를 `ReadRequest.lang`으로 넘기고, ref로 들고 있어 읽는 도중에 언어를 바꿔도 다시 읽지 않는다. 이미 거절된 파일의 문장은 닫을 때까지 그때의 언어로 남는다.
- **사례 5. 영어 문장이 기록의 수를 박스의 수라고 했다(예전부터, 고침).** 박스 하나에 검수와 수정이 다 있으면 2였다. `boxes` → `records`.
- **사례 6. 문장 목록이 코드를 보여 줘서 판단할 수 없었다(사용자가 찾음, 고침).** 예시 값을 넣어 화면에 나오는 모양으로 보여 준다. 문장도 전부 검토해 긴 것을 다시 썼다: 결론 먼저, 한 문장에 한 가지, 흔한 말. 주의 문구는 빼지 않았다. **배운 것:** 읽으라고 만든 페이지는 읽어서 확인한다. "그림이 모두 열린다"는 확인이 아니다.
- **제품 문제는 아니지만 시간을 쓴 것:** vitest는 대문자 드라이브(`C:/…`)에서 돌린다. Git Bash의 heredoc은 역슬래시를 바꾼다.
- **사례 7. 회귀의 실패 넷은 F12 탓이 아니었다(F12 전 커밋으로 확인).** F10 A-11 · B-01 · C-62와 F8 `h`의 0.1초 항목. `6dab3fa`를 `git worktree`에 빌드해 같은 스크립트를 돌렸더니 A-11 · B-01은 거기서도 실패, F8 `h`는 네 번 중 두 번 실패, C-62는 2026-12-02에도 실패했다. 모든 스크립트가 이틀 전보다 두 배쯤 오래 걸렸다. 다섯째 F8 `f`는 스크립트가 A를 0.3초 뒤에 눌렀다(앱은 0.4초 동안 판정을 무시) → 0.6초.
- **확인하지 못한 것:** 사용자의 브라우저와 실제 GPU, 터치 기기, Vercel 배포, 마우스를 올렸을 때의 툴팁 모양(목록으로 읽었다), 한글이 나오기 전에 영어가 잠깐 보이는지(첫 화면은 거의 글자가 없는 뼈대다. 재지 않았다).
-->
