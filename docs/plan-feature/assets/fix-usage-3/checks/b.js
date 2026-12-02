// Bundle B (2026-11-30): three smaller findings.
//   #42  "Largest value first" listed near-identical neighbouring frames one after another
//        → one row per moment (frames within 4 frames of a better frame of the same scene are folded)
//   #5   the 3D view did not draw our own car → a marker at the origin and its legend
//   #38  the report did not say where its two thresholds are set → a one-line pointer
// Drives the production build on :3100 in a fresh browser.
//   usage: node b.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, check, note, finish, path, INIT, bind } = require('../../F10/checks/lib10');

// ---- in the page ---------------------------------------------------------------
/** The Explore list as the screen shows it. */
const LIST = () => {
  const clean = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null);
  const sec = document.querySelector('section[aria-label="Objects"]');
  const list = sec.querySelector('ul[aria-label="Matching frames"]');
  const noteEl = sec.querySelector('[data-part="moments-note"]');
  const rows = list ? [...list.querySelectorAll(':scope > li > button')].map((b) => {
    const head = clean(b.querySelector('span.font-semibold'));
    const m = /#(\d+)\s*(scene-\d+)?/.exec(head);
    const folded = b.querySelector('[data-part="folded"]');
    const value = b.querySelector('span.text-amber-300');
    return { frame: Number(m[1]), scene: m[2] || null, value: value ? Number(value.innerText.trim()) : null, folded: folded ? clean(folded) : null, foldedTitle: folded ? folded.getAttribute('title') : null, current: b.getAttribute('aria-current') === 'true' };
  }) : [];
  const box = sec.getBoundingClientRect();
  const cut = list ? [...list.querySelectorAll('span')].filter((el) => el.children.length === 0 && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !/truncate/.test(el.className)).map((el) => clean(el).slice(0, 20)) : [];
  const out = list ? [...list.querySelectorAll('span, img')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > box.right + 0.5; }).length : 0;
  const select = sec.querySelector('select');
  return {
    title: clean(sec.querySelector('h2')),
    note: clean(noteEl), noteTitle: noteEl ? noteEl.getAttribute('title') : null, noteLines: noteEl ? Math.round(noteEl.getBoundingClientRect().height) : 0,
    order: select ? select.value : null,
    options: select ? [...select.options].map((o) => `${o.disabled ? '(off) ' : ''}${o.innerText}`) : [],
    rows, sceneHeaders: list ? list.querySelectorAll(':scope > li > div').length : 0,
    cut, out,
    header: clean(document.querySelector('header')),
  };
};
/** Scene name and frame number on screen. */
const WHERE = () => {
  const scene = document.querySelector('button[aria-label^="Scene:"]').innerText.replace(/\s+/g, ' ').trim().split(' ')[0];
  const m = /Frame (\d+)\/(\d+)/.exec(document.querySelector('header').innerText.replace(/\s+/g, ' '));
  return `${scene}#${m ? m[1] : '?'}`;
};
/** The car's marker in the 3D scene, and its legend. */
const EGO = () => {
  const scene = window.__scenes[window.__scenes.length - 1];
  const found = [];
  scene.traverse((o) => { if (o.name === 'ego-marker') found.push(o); });
  const o = found[0];
  const view = document.querySelector('section[aria-label="3D view"]');
  const host = view.querySelector('canvas').closest('.relative').getBoundingClientRect();
  const legend = view.querySelector('[data-part="ego-legend"]');
  const lr = legend ? legend.getBoundingClientRect() : null;
  const hintBox = [...view.querySelectorAll('div')].find((el) => /^Drag/.test((el.innerText || '').trim()) && el.className.includes('absolute'));
  const hr = hintBox ? hintBox.getBoundingClientRect() : null;
  const world = o ? o.getWorldPosition(o.position.clone()) : null;
  return {
    objects: found.length,
    kind: o ? (o.isLineLoop ? 'LineLoop' : o.isLineSegments ? 'LineSegments' : o.type) : null,
    vertices: o ? Array.from(o.geometry.attributes.position.array).map((n) => Math.round(n * 1000) / 1000) : null,
    world: world ? [world.x, world.y, world.z] : null,
    visible: o ? o.visible : null,
    marked: o ? o.userData.mark === 'same' : null,
    legend: legend ? legend.innerText.replace(/\s+/g, ' ').trim() : null,
    legendInside: lr ? lr.left >= host.left && lr.right <= host.right && lr.bottom <= host.bottom && lr.top >= host.top : null,
    legendWidth: lr ? Math.round(lr.width) : null,
    viewWidth: Math.round(host.width),
    gapToKeyHints: lr && hr ? Math.round(hr.left - lr.right) : null,
    legendBottomLeft: lr ? Math.round(lr.left - host.left) <= 10 && Math.round(host.bottom - lr.bottom) <= 10 : null,
  };
};
const MARK_EGO = () => { const scene = window.__scenes[window.__scenes.length - 1]; scene.traverse((o) => { if (o.name === 'ego-marker') o.userData.mark = 'same'; }); };
/** The report's conditions row and totals. */
const REPORT = () => {
  const clean = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null);
  const report = document.querySelector('[role="dialog"][aria-label="Evaluation report"]');
  if (!report) return null;
  const row = report.querySelector('[aria-label="Measured with"]');
  const hint = report.querySelector('[data-part="rules-hint"]');
  const titleRow = report.firstElementChild;
  const h2 = titleRow.querySelector('h2');
  const close = [...titleRow.querySelectorAll('button')].find((b) => /Close/.test(b.innerText));
  const box = report.getBoundingClientRect();
  const hr = hint ? hint.getBoundingClientRect() : null;
  const cut = [...report.querySelectorAll('p, span, dt, dd, h2, h3, td, th, button')].filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !/truncate/.test(el.className) && getComputedStyle(el).overflowX !== 'visible').map((el) => clean(el).slice(0, 24));
  // the height of the two rows with the pointer and with the pointer taken out
  const heights = () => [Math.round(titleRow.getBoundingClientRect().height), Math.round(row.getBoundingClientRect().height)];
  const withPointer = heights();
  let without = withPointer;
  if (hint) { const keep = hint.style.display; hint.style.display = 'none'; without = heights(); hint.style.display = keep; }
  return {
    hint: clean(hint),
    hintTitle: hint ? hint.getAttribute('title') : null,
    hintShown: !!hr && hr.width > 0,
    inTitleRow: !!hint && titleRow.contains(hint),
    inConditionsRow: !!hint && row.contains(hint),
    betweenTitleAndClose: !!hr && hr.left >= h2.getBoundingClientRect().right - 0.5 && hr.right <= close.getBoundingClientRect().left + 0.5,
    hintInside: hr ? hr.left >= box.left && hr.right <= box.right : null,
    titleOneLine: h2.getBoundingClientRect().height <= 20,
    rowsWith: withPointer, rowsWithout: without,
    chips: clean(row),
    total: clean(report.querySelector('[aria-label="Total"] dl')),
    cut,
  };
};

(async () => {
  const browser = await launch();
  const start = async (width, height) => {
    const s = bind(await open(browser, { width, height, init: INIT }));
    await s.load();
    const shot = async (name) => { await s.parkMouse(); await s.wait(300); await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 80 }); };
    const list = () => s.page.evaluate(LIST);
    const where = () => s.page.evaluate(WHERE);
    const ego = () => s.page.evaluate(EGO);
    const report = () => s.page.evaluate(REPORT);
    const order = async (value) => { await s.page.locator(`${SEL.list} select`).selectOption(value); await s.wait(1200); };
    const preset = async (name) => { await s.page.locator('button', { hasText: name }).first().click(); await s.wait(2500); };
    return { ...s, shot, list, where, ego, report, order, preset };
  };
  /** What the value-ordered list should be, computed here from the scene-ordered rows (not with the app's code). */
  const expectMoments = (rows, gap = 4) => {
    const sorted = rows.map((r, i) => ({ ...r, i })).sort((a, b) => b.value - a.value || a.i - b.i);
    const kept = [];
    for (const r of sorted) {
      const home = kept.find((k) => k.scene === r.scene && Math.abs(k.frame - r.frame) <= gap);
      if (home) { home.near.push(r.frame); } else kept.push({ ...r, near: [] });
    }
    return kept.map((k) => ({ key: `${k.scene}#${k.frame}`, folded: k.near.length ? `+${k.near.length} · #${Math.min(k.frame, ...k.near)}–${Math.max(k.frame, ...k.near)}` : null }));
  };

  // ============================================================ #42 one row per moment
  {
    const s = await start(1536, 700);
    const { page, wait } = s;
    await s.mark();
    await s.mode('Explore'); await wait(1500);
    await s.preset('Crowded');
    const scene = await s.list();
    // scene order names the scene in a header above its rows: carry it down to the rows
    const sceneRows = await page.evaluate(() => { const out = []; let scene = null; for (const li of document.querySelectorAll('ul[aria-label="Matching frames"] > li')) { const head = li.querySelector(':scope > div span'); if (head) scene = head.innerText.trim(); const b = li.querySelector('button'); const m = /#(\d+)/.exec(b.querySelector('span.font-semibold').innerText); out.push({ scene, frame: Number(m[1]), value: Number(b.querySelector('span.text-amber-300').innerText.trim()) }); } return out; });
    check('B-01 #42 scene order: one row per matching frame (177), grouped under scene headers, and no "moments" line', scene.rows.length === 177 && scene.sceneHeaders === 7 && scene.note === null && scene.order === 'scene' && /^MATCHES\s*177$/.test(scene.title), { rows: scene.rows.length, headers: scene.sceneHeaders, note: scene.note, title: scene.title });
    await s.order('value');
    const value = await s.list();
    const expected = expectMoments(sceneRows);
    check('B-02 #42 "Largest value first": 36 rows for the 177 frames; the line above says "36 moments · ±4 frames (~2 s) each"', value.rows.length === 36 && expected.length === 36 && value.note === '36 moments · ±4 frames (~2 s) each', { rows: value.rows.length, note: value.note });
    check('B-03 #42 the tooltip of that line says the rule and that scene order lists every frame', /within 4 frames \(about 2 s\) of a better frame of the same scene/.test(value.noteTitle) && /Scene order lists every frame/.test(value.noteTitle), value.noteTitle);
    const got = value.rows.map((r) => ({ key: `${r.scene}#${r.frame}`, folded: r.folded }));
    check('B-04 #42 every row — which frame is shown, how many it folds, the frames it covers — is what this script computes from the scene-ordered list', JSON.stringify(got) === JSON.stringify(expected), { first: got.slice(0, 4), expectedFirst: expected.slice(0, 4) });
    check('B-05 #42 the first row is scene-0916 #7 with "+8 · #3–11", and its tooltip says what is folded', got[0].key === 'scene-0916#7' && got[0].folded === '+8 · #3–11' && /8 more matching frames of this moment \(frames #3–#11\) are folded into this row/.test(value.rows[0].foldedTitle), value.rows[0]);
    check('B-06 #42 the counts of FRAMES are unchanged: the title says 177 and the top bar "177 of 404 frames match"', /^MATCHES\s*177$/.test(value.title) && /177 of 404 frames match/.test(value.header), `${value.title} | ${value.header.slice(-60)}`);
    const top12 = new Set(value.rows.slice(0, 12).map((r) => r.scene)).size;
    check('B-07 #42 the 12 rows on top come from 5 scenes (before: the 20 on top from 3)', top12 === 5, top12);
    check('B-08 #42 nothing in the list is cut or reaches past the panel', value.cut.length === 0 && value.out === 0, { cut: value.cut, out: value.out });
    await s.shot('B1_moments_crowded_1536');
    // stepping: J / K walk the rows
    await page.locator('ul[aria-label="Matching frames"] > li > button').nth(1).click(); await wait(3500);
    const at1 = await s.where();
    check('B-09 #42 a click on the second row opens its frame (scene-0103 #7), and that row is the highlighted one', at1 === 'scene-0103#7' && (await s.list()).rows.findIndex((r) => r.current) === 1, at1);
    await page.keyboard.press('j'); await wait(3500);
    const at2 = await s.where();
    await page.keyboard.press('k'); await wait(3500);
    const at3 = await s.where();
    check('B-10 #42 J goes to the next ROW (scene-0916 #12), K back (scene-0103 #7)', at2 === 'scene-0916#12' && at3 === 'scene-0103#7', `${at2} → ${at3}`);
    // a folded frame counts as being on its row
    await page.locator('ul[aria-label="Matching frames"] > li > button').first().click(); await wait(3500);
    await s.frame(9); await wait(1500);
    const l9 = await s.list();
    check('B-11 #42 frame 9 of scene-0916 is folded into the row of #7: with it on screen that row is highlighted', (await s.where()) === 'scene-0916#9' && l9.rows.findIndex((r) => r.current) === 0, { where: await s.where(), current: l9.rows.findIndex((r) => r.current) });
    await page.keyboard.press('j'); await wait(3500);
    check('B-12 #42 … and J from the folded frame goes to the row after it (scene-0103 #7), not to its own row\'s frame', (await s.where()) === 'scene-0103#7', await s.where());
    await page.locator('ul[aria-label="Matching frames"] > li > button').last().click(); await wait(3500);
    const last = await s.where();
    await page.keyboard.press('j'); await wait(1200);
    check('B-13 #42 J on the last row stays', (await s.where()) === last, `${last} → ${await s.where()}`);
    // another condition, and the kinds that have no value
    await s.preset('Model missed');
    const missed = await s.list();
    check('B-14 #42 "Model missed ≥ 15", still in value order: 30 rows for 135 frames; scene-1094 #14 folds its eight neighbours (the finding\'s own example)', missed.rows.length === 30 && missed.note === '30 moments · ±4 frames (~2 s) each' && `${missed.rows[0].scene}#${missed.rows[0].frame}` === 'scene-1094#14' && missed.rows[0].folded === '+8 · #10–18' && /^MATCHES\s*135$/.test(missed.title), { rows: missed.rows.length, first: missed.rows[0], note: missed.note });
    await s.shot('B2_moments_missed_1536');
    await s.preset('Night');
    const night = await s.list();
    check('B-15 #42 "Night" has no value to order by: every frame is listed (121), no "moments" line, and the value order is offered as unavailable', night.rows.length === 121 && night.note === null && night.options.some((o) => /^\(off\) Largest value first/.test(o)) && night.rows.every((r) => r.folded === null), { rows: night.rows.length, note: night.note, options: night.options });
    await s.preset('Crowded');
    await s.order('scene');
    const again = await s.list();
    check('B-16 #42 back in scene order every frame is a row again (177)', again.rows.length === 177 && again.note === null && again.rows.every((r) => r.folded === null), again.rows.length);
    check('B-17 the same canvas; no page error', (await s.sameCanvas()) && s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }
  for (const [w, hgt] of [[1280, 720], [1024, 768]]) {
    const s = await start(w, hgt);
    await s.mode('Explore'); await s.wait(1500);
    await s.preset('Crowded'); await s.order('value');
    const l = await s.list();
    check(`B-${w} #42 the 240 px list: 36 rows, the "moments" line is one line (24 px), nothing cut or out`, l.rows.length === 36 && l.noteLines === 25 && l.cut.length === 0 && l.out === 0, { rows: l.rows.length, noteHeight: l.noteLines, cut: l.cut, out: l.out });
    await s.shot(`B3_moments_crowded_${w}`);
    await s.context.close();
  }

  // ============================================================ #5 our own car
  const VERTICES = [0, 0.02, -2.6, 1.1, 0.02, 1.4, 0, 0.02, 0.7, -1.1, 0.02, 1.4];
  for (const [w, hgt, floor] of [[1440, 900, 42], [1536, 700, 43]]) {
    const s = await start(w, hgt);
    const { page, wait } = s;
    await s.mark();
    const e = await s.ego();
    const calls = await s.drawCalls();
    check(`B-20 #5 ${w}×${hgt}: ONE object named "ego-marker" in the 3D scene — a line loop of four points at the origin, tip forward (−z)`, e.objects === 1 && e.kind === 'LineLoop' && JSON.stringify(e.vertices) === JSON.stringify(VERTICES) && e.world.every((n) => n === 0) && e.visible === true, e);
    check(`B-21 #5 ${w}×${hgt}: the frame draws in ${floor} calls — one more than before the marker (${floor - 1})`, calls === floor, calls);
    check(`B-22 #5 ${w}×${hgt}: the legend "ego vehicle · a marker, not its size" sits in the bottom-left corner, inside the view, clear of the key hints`, e.legend === 'ego vehicle · a marker, not its size' && e.legendInside && e.legendBottomLeft && e.gapToKeyHints > 20, { legend: e.legend, width: e.legendWidth, view: e.viewWidth, gap: e.gapToKeyHints });
    if (w === 1536) {
      await s.shot('B4_ego_marker_1536');
      await page.evaluate(MARK_EGO);
      // a click on the marker is a click on empty space: the selection is dropped, nothing new is selected
      await s.rows().first().click(); await wait(700);
      const spot = await s.project([0, 0.02, 0.2]);
      await page.mouse.click(spot.x, spot.y); await wait(600);
      check('B-23 #5 the marker takes no clicks: clicking on it drops the selection like any empty spot', (await s.selectedId()) === null, await s.selectedId());
      await s.frame(20); await wait(2500);
      const e20 = await s.ego();
      check('B-24 #5 another frame: the same marker object, the same four points (the car is the origin of every frame)', e20.objects === 1 && e20.marked === true && JSON.stringify(e20.vertices) === JSON.stringify(VERTICES), { marked: e20.marked });
      await s.scene('scene-0061');
      const e61 = await s.ego();
      check('B-25 #5 another scene: still one marker, the same object, the same canvas', e61.objects === 1 && e61.marked === true && (await s.sameCanvas()), { objects: e61.objects, marked: e61.marked });
      await s.scene('scene-0916');
      await s.mode('Evaluate'); await wait(2500);
      const ee = await s.ego();
      await s.mode('Explore'); await wait(1500);
      const ex = await s.ego();
      check('B-26 #5 Evaluate and Explore: the marker and its legend are there too', ee.objects === 1 && ex.objects === 1 && ee.legend !== null && ex.legend !== null && ee.legendInside && ex.legendInside, { evaluate: ee.objects, explore: ex.objects });
      // with the path on, the floor is +2 as before
      await s.mode('Review'); await wait(1200);
      const base = await s.drawCalls();
      await s.pathSwitch().click(); await wait(300);
      await s.row('8a26f7').click(); await wait(1200);
      const withPath = await s.drawCalls();
      check('B-27 #5 the path of F9 still costs two calls on top of the new floor', withPath === base + 2, `${base} → ${withPath}`);
      await s.shot('B5_ego_marker_and_path_1536');
      // editing in split view: the 3D view is at its narrowest next to the editor
      await page.keyboard.press('e'); await wait(1800);
      const split = page.locator('button[aria-label="3D view next to the top view"]');
      if ((await split.getAttribute('aria-pressed')) !== 'true') { await split.click(); await wait(1200); }
      const ed = await s.ego();
      check('B-28 #5 a box edited with the 3D view next to the editor (552 px): the legend is inside the view and clear of the key hints', (await split.getAttribute('aria-pressed')) === 'true' && ed.viewWidth === 552 && ed.legendInside === true && ed.gapToKeyHints > 8, { view: ed.viewWidth, legend: ed.legendWidth, gap: ed.gapToKeyHints });
    }
    check(`B-${w === 1440 ? '29a' : '29b'} #5 ${w}×${hgt}: no page error`, s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }
  for (const [w, hgt] of [[1280, 720], [1024, 768], [390, 844]]) {
    const s = await start(w, hgt);
    const e = await s.ego();
    check(`B-${w} #5 the legend is inside the 3D view (${e.viewWidth} px wide) and does not touch the key hints`, e.objects === 1 && e.legendInside && e.gapToKeyHints > 8, { view: e.viewWidth, legend: e.legendWidth, gap: e.gapToKeyHints });
    if (w === 1024) {
      // the narrowest 3D view there is: 1024 px, a box being edited in split view
      await s.rows().first().click(); await s.wait(700);
      await s.page.keyboard.press('e'); await s.wait(1800);
      const split = s.page.locator('button[aria-label="3D view next to the top view"]');
      if ((await split.getAttribute('aria-pressed')) !== 'true') { await split.click(); await s.wait(1200); }
      const ed = await s.ego();
      check('B-1024 #5 … also in the narrowest 3D view there is (316 px: 1024 px wide, a box edited with the 3D view next to the editor)', (await split.getAttribute('aria-pressed')) === 'true' && ed.viewWidth === 316 && ed.legendInside === true && ed.gapToKeyHints > 8, { view: ed.viewWidth, legend: ed.legendWidth, gap: ed.gapToKeyHints });
      await s.shot('B6_ego_marker_editing_1024');
    }
    await s.context.close();
  }

  // ============================================================ #38 the report's pointer
  // 1200 px is where the conditions row has the least room to spare: a pointer at ITS end added a line there.
  for (const [w, hgt, text] of [[1536, 700, '↑ score and IoU: set in the bar above'], [1280, 720, '↑ score and IoU: set in the bar above'], [1200, 720, '↑ set above'], [1024, 768, '↑ set above']]) {
    const s = await start(w, hgt);
    const { page, wait } = s;
    await s.mode('Evaluate'); await wait(2500);
    await page.locator('header button', { hasText: 'Report' }).first().click(); await wait(2500);
    const r0 = await s.report();
    check(`B-30 #38 ${w}×${hgt}: the report's title row says "${text}" between the title and "Close" (tooltip: the filter bar above stays usable while the report is open)`, r0.hint === text && r0.hintShown && r0.inTitleRow && !r0.inConditionsRow && r0.betweenTitleAndClose && r0.hintInside && /filter bar above/.test(r0.hintTitle) && /while the report is open/.test(r0.hintTitle), r0);
    check(`B-31 #38 ${w}×${hgt}: the pointer adds no height: the title row and the conditions row are as tall with it as without it; the title stays one line; nothing in the report is cut`, JSON.stringify(r0.rowsWith) === JSON.stringify(r0.rowsWithout) && r0.titleOneLine && r0.cut.length === 0, { withPointer: r0.rowsWith, without: r0.rowsWithout, cut: r0.cut });
    if (w === 1536) {
      check('B-32 #38 the totals at the default rules: Precision 65.7%, Recall 56.0%', /Precision 65\.7%/.test(r0.total) && /Recall 56\.0%/.test(r0.total), r0.total);
      await s.setScore(0.5); await wait(2500);
      const r1 = await s.report();
      check('B-33 #38 what the pointer says is true: MIN SCORE moved to 0.50 in the bar above → the open report reads 83.5% / 42.7% and "score ≥ 0.50"', r1 !== null && /Precision 83\.5%/.test(r1.total) && /Recall 42\.7%/.test(r1.total) && /score ≥ 0\.50/.test(r1.chips), r1 && r1.total);
      await page.locator('[aria-label="Minimum overlap (IoU)"] button', { hasText: '0.5' }).click(); await wait(2500);
      const r2 = await s.report();
      check('B-34 #38 … and IoU 0.5 → 69.5% / 36.2% and "IoU ≥ 0.5"; the report stayed open throughout', r2 !== null && /Precision 69\.5%/.test(r2.total) && /Recall 36\.2%/.test(r2.total) && /IoU ≥ 0\.5/.test(r2.chips), r2 && r2.total);
    }
    await s.shot(`B7_report_hint_${w}`);
    check(`B-35 #38 ${w}×${hgt}: no page error`, s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }

  await browser.close();
  process.exit(finish('b') ? 1 : 0);
})();
