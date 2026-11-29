// Bundle A (2026-11-29/30): the top bar, the filter bar, the timeline —
// findings #1 (what "Reviewed n / total" counts), #2 ("detections" → "boxes"),
// #3 (three buttons called "Reset"), #37 (which Precision the top bar shows).
// Drives the production build on :3100 in a fresh browser.
//   usage: node a.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, check, note, finish, path } = require('../../fix-usage/checks/lib');

const WIDTHS = [1024, 1040, 1100, 1180, 1279, 1280, 1300, 1320, 1366, 1399, 1400, 1440, 1536];

(async () => {
  const browser = await launch();

  // ------------------------------------------------------------------ Review
  {
    const s = await open(browser);
    const { page, wait } = s;
    await s.load();
    const header = () => s.text('header', 400);
    const progress = () => page.evaluate(() => { const d = document.querySelector('header [title^="Reviewed boxes"]'); return { text: d.innerText.replace(/\s+/g, ' ').trim(), title: d.title }; });
    const buttons = (re) => page.evaluate((src) => [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0 && new RegExp(src, 'i').test(b.innerText)).map((b) => b.innerText.replace(/\s+/g, ' ').trim()), re.source);
    const frameNow = async () => ((await header()).match(/Frame (\d+)\/\d+/) || [])[1];

    check('A-01 #2 Review: the top bar says "Frame 1/41 · 40 boxes"', /Frame 1\/41 · 40 boxes/.test(await header()), (await header()).slice(40, 130));
    check('A-02 #2 … and nowhere "detections"', !/detections/i.test(await page.evaluate(() => document.body.innerText)));
    const p0 = await progress();
    check('A-03 #1 the progress reads "Reviewed 0 / 2424 · this scene"', /^Reviewed 0 \/ 2424 · this scene/.test(p0.text), p0.text);
    check('A-04 #1 its tooltip says "in this scene", not "across all frames"', /^Reviewed boxes in this scene \(all its frames\): 0 of 2424 — 0 approved, 0 rejected, 0 unsure$/.test(p0.title), p0.title);
    // (bundle E, later the same session) The 3D view got its own "↺ Reset view". The point of these
    // three items is unchanged: no two buttons share the bare word "Reset" any more — each says what.
    check('A-05 #3 Review: the buttons with "reset" in their text each say what they reset — "Reset filters" and the 3D view\'s "↺ Reset view"', JSON.stringify(await buttons(/reset/)) === '["Reset filters","↺ Reset view"]', await buttons(/reset/));
    check('A-06 #3 the timeline button reads "↺ First frame"', JSON.stringify(await buttons(/first frame/)) === '["↺ First frame"]', await buttons(/first frame/));
    const resetFilters = page.getByRole('button', { name: 'Reset filters', exact: true });
    check('A-07 #3 "Reset filters" is disabled while nothing is filtered', await resetFilters.isDisabled());
    await page.locator('button[aria-label="person"]').first().click(); await wait(600);
    const visibleBefore = (await page.evaluate(() => document.body.innerText.match(/\d+\/\d+ visible/) || [null]))[0];
    check('A-08 #3 a class filter enables it', !(await resetFilters.isDisabled()), visibleBefore);
    await s.frame(5); await wait(900);
    await resetFilters.click(); await wait(600);
    const visibleAfter = (await page.evaluate(() => document.body.innerText.match(/\d+\/\d+ visible/) || [null]))[0];
    check('A-09 #3 "Reset filters" clears the filter and does NOT move the frame', /^(\d+)\/\1 visible$/.test(visibleAfter) && (await frameNow()) === '5', `${visibleAfter} · frame ${await frameNow()}`);
    await page.locator('button[aria-label="person"]').first().click(); await wait(500);
    const filtered = (await page.evaluate(() => document.body.innerText.match(/\d+\/\d+ visible/) || [null]))[0];
    await page.locator('button[aria-label="Reset to first frame"]').click(); await wait(900);
    const still = (await page.evaluate(() => document.body.innerText.match(/\d+\/\d+ visible/) || [null]))[0];
    check('A-10 #3 "First frame" goes to frame 1 and does NOT clear the filter', (await frameNow()) === '1' && !/^(\d+)\/\1 visible$/.test(still), `frame ${await frameNow()} · ${filtered} → ${still}`);
    await resetFilters.click(); await wait(500);
    await s.shot('a01_review');

    // another scene: the denominator follows the scene on screen
    await s.scene('scene-1077');
    const p1 = await progress();
    check('A-11 #1 scene-1077: "Reviewed 0 / 909 · this scene"', /^Reviewed 0 \/ 909 · this scene/.test(p1.text), p1.text);
    await s.rows().first().click(); await wait(700); await page.keyboard.press('a'); await wait(600);
    const p2 = await progress();
    check('A-12 #1 one approval: text and tooltip follow', /^Reviewed 1 \/ 909 · this scene/.test(p2.text) && /: 1 of 909 — 1 approved, 0 rejected, 0 unsure$/.test(p2.title), `${p2.text} | ${p2.title}`);
    await page.locator('header button', { hasText: /^Export/ }).click(); await wait(400);
    const menu = await s.text('[role="menu"]', 200);
    check('A-13 #1 the Export menu beside it still counts "in all scenes"', /1 reviewed box in all scenes/.test(menu), menu.slice(0, 80));
    await s.shot('a02_scene1077_menu');
    await page.keyboard.press('Escape'); await wait(300);

    // practice
    await s.practiceBtn().click(); await wait(4500);
    const p3 = await progress();
    check('A-14 #1 practice mode: the same wording', /^Reviewed \d+ \/ 909 · this scene/.test(p3.text) && /^Reviewed boxes in this scene/.test(p3.title), p3.text);
    check('A-15 #2 practice mode: "boxes" too', /Frame 1\/41 · \d+ boxes/.test(await header()), (await header()).slice(60, 150));
    await s.shot('a03_practice');
    await s.practiceBtn().click(); await wait(4500);

    // ---------------------------------------------------------------- Evaluate
    await s.mode('Evaluate'); await wait(1500);
    const headline = () => page.evaluate(() => { const d = [...document.querySelectorAll('header div[title]')].find((x) => /Precision/.test(x.innerText)); return d ? d.innerText.replace(/\s+/g, ' ').trim() : null; });
    const h0 = await headline();
    check('A-16 #37 Evaluate: the top bar reads "yolov8n This scene Precision NN% Recall NN%"', /^yolov8n This scene Precision \d+% Recall \d+%$/.test(h0), h0);
    check('A-17 #2 Evaluate: "boxes" in the top bar', /Frame 1\/41 · \d+ boxes/.test(await header()));
    check('A-18 #3 Evaluate: the filter bar button is "Reset filters" (the only other "reset" is the 3D view\'s "↺ Reset view")', JSON.stringify(await buttons(/reset/)) === '["Reset filters","↺ Reset view"]', await buttons(/reset/));
    await page.locator('header button', { hasText: /^Report$/ }).click(); await wait(1500);
    const precisions = await page.evaluate(() => (document.querySelector('header').innerText + ' || ' + document.querySelector('[role="dialog"], section[aria-label="Evaluation report"], main').innerText).replace(/\s+/g, ' '));
    check('A-19 #37 with the report open, the top bar still names its scope', /This scene Precision \d+%/.test(await headline()) && /Precision 65\.7%/.test(precisions), `${await headline()} · report has 65.7%: ${/Precision 65\.7%/.test(precisions)}`);
    await s.shot('a04_report');
    await page.keyboard.press('Escape'); await wait(500);
    await page.locator('button[aria-label="car"]').first().click(); await wait(600);
    await page.getByRole('button', { name: 'Reset filters', exact: true }).click(); await wait(600);
    check('A-20 #3 Evaluate: "Reset filters" turns every class back on', await page.evaluate(() => [...document.querySelectorAll('button[aria-pressed][aria-label]')].filter((b) => /^(car|person|bicycle|truck|bus|motorcycle)$/.test(b.getAttribute('aria-label'))).every((b) => b.getAttribute('aria-pressed') === 'true')));
    await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
    check('A-21 #37 sample check: the top bar keeps "This scene"', /This scene Precision/.test(await headline()), await headline());
    await page.locator('button', { hasText: /^Exit sample check/ }).click(); await wait(2500);

    // ---------------------------------------------------------------- Explore
    await s.mode('Explore'); await wait(1500);
    check('A-22 #3 Explore: the bar button is "Clear search"; no button reads just "Reset" (the 3D view\'s is "↺ Reset view")', JSON.stringify(await buttons(/reset|clear/)) === '["Clear search","↺ Reset view"]', await buttons(/reset|clear/));
    const clear = page.getByRole('button', { name: 'Clear search', exact: true });
    check('A-23 #3 "Clear search" is disabled without a condition', await clear.isDisabled());
    await page.locator('button[aria-pressed]', { hasText: /^Crowded$/ }).click(); await wait(1200);
    const matched = await s.text('header', 400);
    check('A-24 #3 … enabled with one', !(await clear.isDisabled()), matched.slice(-60));
    await s.shot('a05_explore');
    await clear.click(); await wait(900);
    check('A-25 #3 … and it removes the conditions', /no condition — every frame is listed/.test(await page.evaluate(() => document.body.innerText)) && (await clear.isDisabled()));
    check('A-26 #2 Explore: "boxes" in the top bar', /Frame \d+\/\d+ · \d+ boxes/.test(await header()));
    check('A-27 no page error', s.errors.length === 0, s.errors.slice(0, 2));
    await s.context.close();
  }

  // ------------------------------------------------------------------ one line at every width
  // The widest content the bar can hold: four-digit counts, "N edited", the
  // "Not saved" warning — on the real annotations and on the practice set.
  const widen = () => {
    const box = document.querySelector('header [title^="Reviewed boxes"]');
    box.querySelector('span span').textContent = '2424';
    for (const el of box.querySelectorAll('*')) {
      if (/^\d+ rejected$/.test(el.innerText || '') && el.children.length === 0) el.textContent = '888 rejected';
      if (/^\d+ unsure$/.test(el.innerText || '') && el.children.length === 0) el.textContent = '888 unsure';
      if (/^\d+ edited$/.test(el.innerText || '') && el.children.length === 0) el.textContent = '88 edited';
    }
  };
  const measure = () => {
    const header = document.querySelector('header');
    const groups = [...header.children].map((c) => c.getBoundingClientRect());
    const kids = [...header.querySelectorAll(':scope > div > *')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect());
    const mids = kids.map((r) => Math.round((r.top + r.bottom) / 2));
    const scope = document.querySelector('[data-part="progress-scope"]');
    return {
      oneLine: Math.max(...mids) - Math.min(...mids) < 8 && header.getBoundingClientRect().height <= 46,
      spare: groups.length === 2 ? Math.round(groups[1].left - groups[0].right) : null,
      scopeShown: !!scope && scope.getBoundingClientRect().width > 0,
      notSaved: /not saved/i.test(header.innerText),
      sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  };
  for (const practice of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce' });
    await context.addInitScript(() => { Storage.prototype.setItem = function () { throw new Error('blocked'); }; });
    const s = await open(browser, { context });
    const { page, wait } = s;
    await s.load();
    if (practice) { await s.practiceBtn().click(); await wait(4500); }
    await s.rows().first().click(); await wait(700); await page.keyboard.press('r'); await wait(600);
    await page.keyboard.press('e'); await wait(1300); await page.keyboard.press('ArrowUp'); await wait(1300); await page.keyboard.press('Escape'); await wait(900);
    const out = []; let bad = 0; let anyScope = false;
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 720 }); await wait(350);
      await page.evaluate(widen);
      const m = await page.evaluate(measure);
      if (!m.oneLine || m.sideways || !m.notSaved || (m.spare !== null && m.spare < 8)) bad += 1;
      anyScope = anyScope || m.scopeShown;
      out.push(`${w}:${m.oneLine ? m.spare : 'WRAPS'}${m.scopeShown ? '' : '(no scope)'}`);
    }
    const tag = practice ? 'practice set' : 'real annotations';
    check(`A-${practice ? 29 : 28} ${tag}, widest content ("2424 / N", "888 rejected", "888 unsure", "88 edited", "Not saved"): the top bar is one line at ${WIDTHS.length} widths, ≥ 8 px to spare`, bad === 0, out.join(' '));
    note(`   … "· this scene" is shown at`, out.filter((x) => !/no scope/.test(x)).map((x) => x.split(':')[0]).join(' ') || 'no width');
    await page.setViewportSize({ width: 1280, height: 720 }); await wait(300); await page.evaluate(widen);
    await s.shot(practice ? 'a07_widest_practice_1280' : 'a06_widest_real_1280');
    await s.context.close();
  }

  // the ordinary content, the three modes, the three reference widths
  for (const [w, h] of [[1536, 700], [1280, 720], [1024, 768]]) {
    const s = await open(browser, { width: w, height: h });
    const { page, wait } = s;
    await s.load();
    const r = await page.evaluate(measure);
    await s.shot(`a08_review_${w}`);
    await s.mode('Evaluate'); await wait(1200);
    const e = await page.evaluate(measure);
    const cut = await page.evaluate(() => [...document.querySelectorAll('header *, header + * *')].filter((el) => el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0).map((el) => (el.innerText || '').slice(0, 30)));
    const bar = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Reset filters'); const r = b.getBoundingClientRect(); return { right: Math.round(r.right), height: Math.round(r.height), inside: r.right <= innerWidth }; });
    await s.shot(`a09_evaluate_${w}`);
    await s.mode('Explore'); await wait(1200);
    const x = await page.evaluate(measure);
    const clear = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((y) => y.innerText.trim() === 'Clear search'); const r = b.getBoundingClientRect(); return { height: Math.round(r.height), inside: r.right <= innerWidth }; });
    await s.shot(`a10_explore_${w}`);
    check(`A-3${[1536, 1280, 1024].indexOf(w)} ${w}px: one line in Review / Evaluate / Explore; "Reset filters" and "Clear search" on one line inside the window; nothing cut`, r.oneLine && e.oneLine && x.oneLine && !r.sideways && !e.sideways && !x.sideways && bar.inside && bar.height <= 26 && clear.inside && clear.height <= 26 && cut.length === 0, `spare review ${r.spare} · evaluate ${e.spare} · explore ${x.spare} · reset ${JSON.stringify(bar)} · cut ${JSON.stringify(cut)}`);
    await s.context.close();
  }

  await browser.close();
  process.exit(finish('a') ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
