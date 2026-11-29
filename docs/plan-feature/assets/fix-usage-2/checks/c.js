// Bundle C (2026-11-30): Evaluate — findings #7 (class chips do not change
// Precision / Recall), #27 (an edited box is drawn as shipped), #30 (the outcome
// chips are a filter), #31 (the list is ONE photo), #32 (what grey means),
// #33 (the score slider went below the value in effect), #34 (the same object
// in another photo), #40 (no "J / K" hint on this list).
// Drives the production build on :3100 in a fresh browser.
//   usage: node c.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, check, note, finish, path } = require('../../fix-usage/checks/lib');

const threeInit = () => {
  window.__scenes = [];
  const t = new EventTarget();
  t.addEventListener('observe', (e) => { if (e.detail && e.detail.isScene) window.__scenes.push(e.detail); });
  window.__THREE_DEVTOOLS__ = t;
};

(async () => {
  const browser = await launch();
  const s = await open(browser, { init: threeInit });
  const { page, wait } = s;
  await s.load();

  const boxes = () => page.evaluate(() => { const sc = [...window.__scenes].reverse().find((x) => x.__r3f); const out = []; sc.traverse((o) => { if (o.isLineSegments) { const p = o.position.clone(); o.getWorldPosition(p); out.push([p.x, p.y, p.z].map((n) => n.toFixed(2)).join(',')); } }); return out.sort(); });
  const headline = () => page.evaluate(() => { const d = [...document.querySelectorAll('header div[title]')].find((x) => /Precision/.test(x.innerText)); return d ? d.innerText.replace(/\s+/g, ' ').trim() : null; });
  const scoreLine = () => page.evaluate(() => { const p = [...document.querySelectorAll('section[aria-label="Details"] p')].find((x) => /^This scene/.test(x.innerText.trim())); const part = p ? p.querySelector('[data-part="score-scope"]') : null; return p ? { text: p.innerText.replace(/\s+/g, ' ').trim(), color: part ? getComputedStyle(part).color : null, lines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)), numbers: [...p.parentElement.querySelectorAll('dd.text-base')].map((d) => d.innerText.trim()).join(' / ') } : null; });
  const listHead = () => page.evaluate(() => { const sec = document.querySelector('section[aria-label="Objects"]'); const badge = sec.querySelector('span[title^="Results of the"]'); const head = sec.querySelector('div > div'); const hint = sec.querySelector('[data-part="step-hint"]'); const show = sec.querySelector('[aria-label="Outcomes to show"]'); const foot = hint ? hint.parentElement : null; return { badge: badge ? badge.innerText.trim() : null, columnsShown: /distance · score/.test(head.innerText) && [...head.querySelectorAll('span')].some((x) => x.innerText.trim() === 'distance · score' && x.getBoundingClientRect().width > 0), headHeight: Math.round(head.firstElementChild.getBoundingClientRect().height), show: show ? show.innerText.replace(/\s+/g, ' ').trim() : null, showHeight: show ? Math.round(show.getBoundingClientRect().height) : null, hint: hint ? hint.innerText.trim() : null, foot: foot ? foot.innerText.replace(/\s+/g, ' ').trim() : null, footHeight: foot ? Math.round(foot.getBoundingClientRect().height) : null, rows: sec.querySelectorAll('li').length, title: (sec.querySelector('h2, h3') || {}).innerText }; });
  const chips = () => page.evaluate(() => [...document.querySelectorAll('[aria-label="Outcomes to show"] button')].map((b) => ({ name: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed') === 'true', title: b.title })));
  const view3d = () => page.evaluate(() => { const v = document.querySelector('section[aria-label="3D view"]'); const n = v.querySelector('[data-part="view-note"]'); const legend = [...v.querySelectorAll('span')].find((x) => /^found by a camera/.test(x.innerText.trim()) && x.children.length > 1) || [...v.querySelectorAll('span')].find((x) => /found by a camera/.test(x.innerText) && /missed by all/.test(x.innerText)); const r = v.getBoundingClientRect(); const inside = (el) => { const b = el.getBoundingClientRect(); return b.left >= r.left && b.right <= r.right + 0.5; }; return { text: v.innerText.replace(/\s+/g, ' ').trim().slice(0, 260), note: n ? n.innerText.trim() : null, noteColor: n ? getComputedStyle(n).color : null, noteInside: n ? inside(n) : null, noteLines: n ? Math.round(n.getBoundingClientRect().height) : null, legendHeight: legend ? Math.round(legend.getBoundingClientRect().height) : null, legendInside: legend ? inside(legend) : null, noteBelowLegend: n && legend ? n.getBoundingClientRect().top >= legend.getBoundingClientRect().bottom : null }; });
  const selected = () => page.evaluate(() => { const part = document.querySelector('section[aria-label="Details"] [data-part="other-views"]'); const p = part ? part.parentElement : [...document.querySelectorAll('section[aria-label="Details"] p[title]')][0]; return { text: p ? p.innerText.replace(/\s+/g, ' ').trim() : null, aside: part ? part.innerText.replace(/\s+/g, ' ').trim() : null, asideColor: part ? getComputedStyle(part).color : null, reasonColor: p ? getComputedStyle(p).color : null, height: p ? Math.round(p.getBoundingClientRect().height) : null, title: p ? p.title : null }; });
  const slider = () => page.evaluate(() => { const el = document.querySelector('input[type="range"]'); return { value: el.value, min: el.min, shown: el.closest('label').innerText.replace(/\s+/g, ' ').trim() }; });
  const conditions = () => page.evaluate(() => document.querySelector('p[aria-label="Conditions"]').innerText.replace(/\s+/g, ' ').trim());
  const AMBER = /^rgba?\(252, 211, 77/;

  // ---- set-up in Review: one box edited (34daad, 3 m forward), then Evaluate
  await s.row('34daad').click(); await wait(700);
  const before = await boxes();
  await page.keyboard.press('e'); await wait(1500);
  for (let i = 0; i < 6; i += 1) { await page.keyboard.press('Shift+ArrowUp'); await wait(120); }
  await wait(1100); await page.keyboard.press('Escape'); await wait(1100);
  const afterEdit = await boxes();
  await s.mode('Evaluate'); await wait(1500);

  // ------------------------------------------------------------------ #27
  const inEvaluate = await boxes();
  const v0 = await view3d();
  check('C-01 #27 (as before) Evaluate draws the edited box where it was BEFORE the edit', afterEdit.filter((p) => !before.includes(p)).length === 1 && JSON.stringify(inEvaluate) === JSON.stringify(before));
  check('C-02 #27 … and now says so under the legend: "original labels · your 1 box edit is not applied here", in amber', v0.note === 'original labels · your 1 box edit is not applied here' && AMBER.test(v0.noteColor), `${v0.note} · ${v0.noteColor}`);
  check('C-03 #27 the note is below the legend, inside the 3D view, on one line', v0.noteBelowLegend && v0.noteInside && v0.noteLines <= 22, JSON.stringify(v0));
  // ------------------------------------------------------------------ #32
  check('C-04 #32 the legend reads "found by a camera · missed by all · not scored · select a box for why" on one line', /found by a camera missed by all not scored · select a box for why/.test(v0.text) && !/not evaluated/.test(v0.text) && v0.legendHeight <= 24 && v0.legendInside, `${v0.text.slice(0, 120)} · ${v0.legendHeight}px`);
  // ------------------------------------------------------------------ #31 / #40 / #30
  const l0 = await listHead();
  check('C-05 #31 the list title keeps "Results" and its tag reads "BR photo"', /^Results\s*\d+$/i.test((l0.title || '').trim()) && /^[A-Z]{1,2} photo$/.test(l0.badge), `${l0.title} · ${l0.badge}`);
  check('C-06 #31 at 1536 px the title line still names the two columns ("distance · score") and is one line', l0.columnsShown && l0.headHeight <= 34, `${l0.headHeight}px`);
  check('C-07 #30 the chip row reads "Show only …", one line', /^Show only \d+ \d+ \d+ \d+$/.test(l0.show) && l0.showHeight <= 28, `${l0.show} · ${l0.showHeight}px`);
  check('C-08 #40 the list footer has "J / K to step" next to "+ N boxes not in this photo", one line', l0.hint === 'J / K to step' && /^\+ \d+ boxes? not in this photo J \/ K to step$/.test(l0.foot) && l0.footHeight <= 30, `${l0.foot} · ${l0.footHeight}px`);
  const first = await s.selectedId();
  await s.rows().first().click(); await wait(500);
  const idA = await page.evaluate(() => { const li = document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]'); return li ? [...li.parentElement.children].indexOf(li) : -1; });
  await page.keyboard.press('j'); await wait(400);
  const idB = await page.evaluate(() => { const li = document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]'); return li ? [...li.parentElement.children].indexOf(li) : -1; });
  await page.keyboard.press('k'); await wait(400);
  const idC = await page.evaluate(() => { const li = document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]'); return li ? [...li.parentElement.children].indexOf(li) : -1; });
  check('C-09 #40 … and the keys do what it says: J goes one row down, K back up', idA === 0 && idB === 1 && idC === 0, `${idA} → ${idB} → ${idC}`);
  const k0 = await chips();
  check('C-10 #30 every chip has a tooltip; with all shown it says a click shows ONLY that outcome', k0.length === 4 && k0.every((c) => c.pressed && /^Click: show only ".+"\. Click another to add it\.$/.test(c.title)), k0[0].title);
  await page.locator('[aria-label="Outcomes to show"] button').nth(2).click(); await wait(600);
  const k1 = await chips(); const l1 = await listHead();
  check('C-11 #30 (as before) one click on "Found" shows only the found rows', k1.map((c) => c.pressed).join() === 'false,false,true,false' && l1.rows === Number(k1[2].name.split(': ')[1]), `${k1.map((c) => `${c.name}=${c.pressed}`).join(' ')} · ${l1.rows} rows`);
  check('C-12 #30 the tooltips now say which are shown and which hidden', /^"Found" is shown\. Click: hide it\.$/.test(k1[2].title) && /^"Missed" is hidden\. Click: show it too\.$/.test(k1[0].title), `${k1[2].title} | ${k1[0].title}`);
  await s.shot('c01_evaluate_only_found');
  await page.locator('[aria-label="Outcomes to show"] button').nth(2).click(); await wait(500);
  check('C-13 #30 clicking it again shows everything', (await chips()).every((c) => c.pressed));

  // ------------------------------------------------------------------ #7
  const h0 = await headline(); const sc0 = await scoreLine();
  check('C-14 #7 no class filter: "This scene scene-0916 · all classes", not amber, one line', sc0.text === 'This scene scene-0916 · all classes' && !AMBER.test(sc0.color) && sc0.lines === 1, JSON.stringify(sc0));
  await page.locator('button[aria-label="person"]').first().click(); await wait(900);
  const h1 = await headline(); const sc1 = await scoreLine();
  check('C-15 #7 only "person" on: the line says "· all classes — not filtered" in amber, still one line', sc1.text === 'This scene scene-0916 · all classes — not filtered' && AMBER.test(sc1.color) && sc1.lines === 1, JSON.stringify(sc1));
  check('C-16 #7 (as before) Precision and Recall did not move', h0 === h1 && sc0.numbers === sc1.numbers && /\d+% \/ \d+%/.test(sc1.numbers), `${h1} · ${sc1.numbers}`);
  await s.shot('c02_class_filter_note');
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click(); await wait(700);
  check('C-17 #7 "Reset filters" takes the amber away', !AMBER.test((await scoreLine()).color) && (await scoreLine()).text === 'This scene scene-0916 · all classes');

  // ------------------------------------------------------------------ #34
  await page.locator(`${SEL.thumbs} button[aria-label^="CAM_FRONT_RIGHT"]`).first().click(); await wait(900);
  await s.rows().first().click(); await wait(600);
  const sel = await selected();
  check('C-18 #34 a truck missed in FR and found in BR: the reason is followed by "— same object in BR: found"', /— same object in BR: found$/.test(sel.text) && sel.aside === '— same object in BR: found', sel.text);
  check('C-19 #34 that part is amber, the reason before it is not; the block is still two lines high; the tooltip has the whole sentence', AMBER.test(sel.asideColor) && !AMBER.test(sel.reasonColor) && sel.height <= 32 && sel.title === sel.text, `${sel.asideColor} vs ${sel.reasonColor} · ${sel.height}px`);
  await s.shot('c03_same_object_other_photo');
  await page.locator(`${SEL.thumbs} button[aria-label^="CAM_FRONT_LEFT"]`).first().click(); await wait(900);
  const out = await selected();
  check('C-20 #34 the same box seen from a camera that does not show it: "not in the CAM_FRONT_LEFT photo — same object in …", the second part amber', /^not in the CAM_FRONT_LEFT photo — same object in /.test(out.text) && AMBER.test(out.asideColor), out.text);
  await page.locator(`${SEL.thumbs} button[aria-label^="CAM_BACK_RIGHT"]`).first().click(); await wait(900);
  const gray = await page.evaluate(() => { const rows = [...document.querySelectorAll('section[aria-label="Objects"] li')]; const r = rows[rows.length - 1]; r.click(); return true; });
  await wait(600);
  const why = await page.evaluate(() => document.querySelector('section[aria-label="Details"]').innerText.replace(/\s+/g, ' ').slice(0, 170));
  check('C-21 #32 … and selecting a not-scored box does say why (what the legend promises)', /Not scored .*(less than 40% visible|left out of the score)/.test(why), why.slice(30, 160));

  // ------------------------------------------------------------------ #33
  const s0 = await slider();
  check('C-22 #33 the score slider starts at 0.25 and its lowest value is the file minimum, 0.05', s0.value === '0.25' && s0.min === '0.05', JSON.stringify(s0));
  await page.locator('input[type="range"]').focus();
  for (let i = 0; i < 40; i += 1) await page.keyboard.press('ArrowLeft');
  await wait(900);
  const s1 = await slider(); const cond1 = await conditions(); const hl1 = await headline();
  check('C-23 #33 held all the way left: the slider reads 0.05, not 0.00', s1.value === '0.05' && /MIN SCORE 0\.05$/i.test(s1.shown), s1.shown);
  check('C-24 #33 … and the conditions line names the same value, without "(file minimum)"', /score ≥ 0\.05 · IoU ≥ 0\.3$/.test(cond1) && !/file minimum/.test(cond1), cond1);
  await page.keyboard.press('Home'); await wait(700);
  check('C-25 #33 the Home key cannot go below it either; the numbers are those of 0.05', (await slider()).value === '0.05' && (await headline()) === hl1, `${(await slider()).value} · ${hl1}`);
  await s.shot('c04_min_score_floor');
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click(); await wait(800);
  check('C-26 #33 "Reset filters" returns to 0.25', (await slider()).value === '0.25' && /score ≥ 0\.25/.test(await conditions()));
  await s.mode('Review'); await wait(1200);
  const review = await page.evaluate(() => ({ note: !!document.querySelector('[data-part="view-note"]'), ranges: document.querySelectorAll('input[type="range"]').length, min: document.querySelector('input[type="range"]').min }));
  check('C-27 Review is untouched: no note in the 3D view (the edit IS drawn there), the distance slider keeps its own range', !review.note && review.ranges === 1 && review.min !== '0.05', JSON.stringify(review));
  // Explore with a model condition uses the same legend, without the "select a box" part
  await s.mode('Explore'); await wait(1200);
  await page.locator('button[aria-pressed]', { hasText: /^Model missed/ }).click(); await wait(2500);
  const ex = await view3d();
  check('C-28 #32 Explore (model condition): the legend says "not scored" without "select a box for why" (no such panel there), and no edit note', /found by a camera missed by all not scored(?! ·)/.test(ex.text) && ex.note === null, ex.text.slice(0, 110));
  check('C-29 no page error', s.errors.length === 0, s.errors.slice(0, 2));
  await s.context.close();

  // ------------------------------------------------------------------ no edits → no note; narrow windows
  for (const [w, h] of [[1536, 700], [1280, 720], [1024, 768]]) {
    const n = await open(browser, { width: w, height: h });
    await n.load();
    if (w !== 1536) {
      await n.row('34daad').click(); await n.wait(700); await n.page.keyboard.press('e'); await n.wait(1500);
      await n.page.keyboard.press('Shift+ArrowUp'); await n.wait(1200); await n.page.keyboard.press('Escape'); await n.wait(1100);
    }
    await n.mode('Evaluate'); await n.wait(1500);
    await n.page.locator('button[aria-label="person"]').first().click(); await n.wait(900);
    const m = await n.page.evaluate(() => {
      const v = document.querySelector('section[aria-label="3D view"]'); const vr = v.getBoundingClientRect();
      const noteEl = v.querySelector('[data-part="view-note"]'); const legend = [...v.querySelectorAll('span')].find((x) => /found by a camera/.test(x.innerText) && /missed by all/.test(x.innerText));
      const list = document.querySelector('section[aria-label="Objects"]'); const head = list.querySelector('div > div').firstElementChild; const show = list.querySelector('[aria-label="Outcomes to show"]'); const hint = list.querySelector('[data-part="step-hint"]');
      const p = [...document.querySelectorAll('section[aria-label="Details"] p')].find((x) => /^This scene/.test(x.innerText.trim()));
      const cutIn = (root) => [...root.querySelectorAll('span, p, button')].filter((el) => el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && !el.className.includes('truncate')).map((el) => el.innerText.slice(0, 24));
      return { note: noteEl ? noteEl.innerText.trim() : null, noteInside: noteEl ? noteEl.getBoundingClientRect().right <= vr.right : null, noteHeight: noteEl ? Math.round(noteEl.getBoundingClientRect().height) : null, legendHeight: Math.round(legend.getBoundingClientRect().height), legendInside: legend.getBoundingClientRect().right <= vr.right, headHeight: Math.round(head.getBoundingClientRect().height), showHeight: Math.round(show.getBoundingClientRect().height), footHeight: Math.round(hint.parentElement.getBoundingClientRect().height), badge: list.querySelector('span[title^="Results of the"]').innerText.trim(), columns: [...head.querySelectorAll('span')].some((x) => x.innerText.trim() === 'distance · score' && x.getBoundingClientRect().width > 0), scoreLine: p.innerText.replace(/\s+/g, ' ').trim(), scoreLineHeight: Math.round(p.getBoundingClientRect().height), cut: cutIn(list.querySelector('div > div')).concat(cutIn(hint.parentElement)), footCut: [...hint.parentElement.querySelectorAll('span')].some((el) => el.scrollWidth > el.clientWidth + 1), footText: hint.parentElement.innerText.replace(/\s+/g, ' ').trim(), sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });
    const noteOk = w === 1536 ? m.note === null : m.note === 'original labels · your 1 box edit is not applied here' && m.noteInside && m.noteHeight <= 22;
    check(`C-3${[1536, 1280, 1024].indexOf(w)} ${w}px${w === 1536 ? ' (no edit: no note)' : ' (one edit)'}: legend, note, list title, "Show only" row and footer are each one line inside their box, the footer not cut (also not by an ellipsis); "distance · score" ${w >= 1400 ? 'shown' : 'gives way'}; the amber score line is one line`, noteOk && m.legendHeight <= 24 && m.legendInside && m.headHeight <= 34 && m.showHeight <= 28 && m.footHeight <= 30 && m.columns === (w >= 1400) && m.scoreLineHeight <= 18 && m.cut.length === 0 && !m.footCut && !m.sideways, JSON.stringify(m));
    await n.shot(`c05_evaluate_${w}`);
    await n.context.close();
  }

  await browser.close();
  process.exit(finish('c') ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
