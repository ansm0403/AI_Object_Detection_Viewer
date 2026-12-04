# Edge Case Log — F13, the usage guide (`/guide`, opened by the `?` in a new tab)

> Cases found on 2026-12-04 while building F13. See `post-mvp-checklist.md` → F13,
> `architecture.md` → "The usage guide (F13)", the design doc `docs/plan-feature/F13_usage_guide.md`,
> `docs/plan-feature/assets/F13/` (`compare.html`, `checks/a.js`, `checks/edge.js`) and `scripts/guide/`.

## Context

- Affected modules: `components/header` (`GuideLink`, the right-hand group), `app/guide/`,
  `public/guide/`, `scripts/guide/`.
- Everything was run on the **production build** (`npx next start -p 3100`), headless Chromium
  (Playwright, software GL), in browser contexts whose `locale` the script sets.

---

## Case 1 — The widest top bar wraps at 1400 px with or without the `?` (found while measuring; not F13's; not fixed)

**Symptom.** With every count at four digits (2,424 reviewed, 1,000 rejected · 1,000 left, 1,000 unsure) and
`NOT SAVED`, the top bar breaks into two lines at 1400 px and the second line is drawn over the filter bar. The `?`
is then covered too (`edge.js` E-02, E-03; picture `assets/F13/2026-12-04_mockup/place_1400_worst_Aq.jpg`).

**Root cause.** Not the `?`: hiding it (`display: none`) leaves the same wrap. At 1024 px the bar keeps one line
because the app hides the rejected / unsure counts below 1280 px; from 1400 px the counts are back and the bar
is still too short. F12's measurement ("wraps at 1024 and 1400 px") was taken with a 47 px button and had no row
without a button; the 1024 px wrap was the button's.

**Not fixed.** The state needs a thousand rejected and a thousand unsure boxes in one scene and a full storage.
Recorded in HANDOFF section 10 for a later decision.

## Case 2 — `next/link` would fetch the other page ahead (prevented)

**Symptom (avoided).** A `Link` in view prefetches its target in a production build: the app's `?` would fetch
the guide on every app load, and the guide's "앱 열기" would fetch the app's code (three.js) while someone reads.

**Fix.** `prefetch={false}` on both. `edge.js` E-08: loading the app makes no request for `/guide`.

## Case 3 — The report is taller than the 700 px window (capture; documented)

**Symptom.** Cutting the report dialog by rows mixed its three columns, and its first column (TOTAL and
FALSE ALARMS) is cut off at 1536×700.

**Fix.** The report alone is captured in a 1536×1000 window, one picture per column; the guide says so under
the pictures. Every other picture is 1536×700.

## Case 4 — The guide said `P` goes to the previous rejected box; it skips edited ones (found by the capture's fact; text fixed)

**Symptom.** The first text of section 7 said "`N` 다음, `P` 앞 반려 박스". The capture script pressed `P` after
editing a99167 and stayed on 44ee4e: `다름`.

**Root cause.** The app is right: since usage fix #24 the walk visits only rejected boxes **not yet edited**.
The text was written from memory of the older behaviour.

**Fix.** The text now says so, and the fact checks it. This is the reason every sentence about behaviour is a
checked fact.

## Case 5 — Pictures counted as broken by the check (check fixed)

**Symptom.** `a.js` reported every picture at 1536 px as broken on its first run.

**Root cause.** `next/image` loads pictures lazily; the check read them without scrolling.

**Fix.** The check brings each picture into view and waits for it before counting. Without JavaScript the
pictures are plain `<img loading="lazy">` and still load (`edge.js` E-10).

## Case 6 — The `?` made the top bar wrap at 1280 px with "2 edited" (found by the full regression; fixed)

**Symptom.** The first full regression (2026-12-04 15:54–17:20, 2,396 passed / 15 failed) failed 8 top-bar
items: fix-usage-2 `a.js` A-28 / A-29, F8 `d.js` (three), `e.js`, `f2.js` (two). With the `?` the bar wrapped at
1280 px with two boxes edited, at 1280 / 1300 px with the widest texts, at 1400 / 1440 px with "Not saved", and at
1536 px in practice mode.

**Root cause.** The `?` takes 38 px (24 px + the group's 14 px gap). The bar's content was tuned by measurement
to the pixel (`ReviewProgress.tsx`: which counts show from which width), with only a few px to spare in several
states. **The design's measurement missed them**: its "widest bar" had four-digit review counts and "Not saved",
but not the "N edited" count, the practice badge, or three-digit counts at the widths where they first show.
The design doc's claim "the bar keeps its line count in every measured case" was true only of the cases measured.

**Fix.** The review progress bar is 40 px instead of 80 px (`ReviewProgress.tsx`): +2 px at every width compared
with before F13, so every measured breakpoint holds. Rerun: fix-usage-2 `a.js` 32 / 32, F8 `d.js` 85 / 85,
`e.js` 68 / 68; `f2.js`'s pinned room values updated (+2 px, with the reason in the script). The second full regression
(17:44–19:33) had no top-bar failure: 2,408 passed / 3 failed, the three timing items that also failed in F12's
regression, and they passed rerun alone (`assets/F13/2026-12-04_result/rerun_timing.txt`).

**Also stale, not wrong:** seven F10 items read the top bar's text up to its end (`…Recall 68%$`); the text now
ends with "?". `lib10.js` reads the text before the link.

## Could not be verified

- A screen reader, a real GPU, a touch device, browsers other than Chromium.
- The Vercel deployment of `/guide` (after the merge).
- At 390 px the number badges keep their size and cover more of a shrunken picture. The app itself is built for
  1024 px and wider; left as it is.
