// Bundle A (2026-11-30): the details panel on a short window — findings #16 (the
// Review panel's scrolling part was 97 px, and 0 px once a box was rejected) and
// #29 (the Evaluate panel's was 111 px for 1,347 px of tables), plus the 3D
// results panel of F10.
//   - the "Selected" facts in short rows; no "Confidence" row / block on measured data
//   - the reject reasons and the note scroll with the facts
//   - "Hide photo" / "Show photo" in the details panel's title row, in every mode
// Drives the production build on :3100 in a fresh browser.
//   usage: node a.js <repoRoot> <outDir> [megvii_val_mini4.json]
const { SEL, launch, open, OUT, REVIEW_KEY, check, note, finish, path, fs, INIT, bind, rawScene, globalToThree } = require('../../F10/checks/lib10');

const MINI = process.argv[4];
const SCENE = 'scene-0916';

// ---- in the page ---------------------------------------------------------------
const PANEL = () => {
  const clean = (el, n = 30) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, n) : null);
  const sec = document.querySelector('section[aria-label="Details"]');
  const panel = sec.firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)) || null;
  const box = sec.getBoundingClientRect();
  const view = scroll ? scroll.getBoundingClientRect() : null;
  const rect = (label) => { const el = document.querySelector(`section[aria-label="${label}"]`); if (!el) return null; const b = el.getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}`; };
  const whole = scroll ? [...scroll.children].filter((el) => { const b = el.getBoundingClientRect(); return b.height > 0 && b.top >= view.top - 1 && b.bottom <= view.bottom + 1; }).map((el) => clean(el.querySelector('h3')) || clean(el, 18)) : [];
  // anything in the panel that reaches past the panel's right edge, or is cut sideways without meaning to be
  const out = [...panel.querySelectorAll('p, span, button, h2, h3, dt, dd, li, input')].filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.right > box.right + 0.5; }).map((el) => clean(el, 24));
  const cut = [...panel.querySelectorAll('p, span, button, h2, h3, dt, dd')].filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !/truncate|sr-only/.test(el.className) && getComputedStyle(el).overflowX !== 'visible').map((el) => clean(el, 24));
  return {
    panel: `${Math.round(box.width)}x${Math.round(box.height)}`, height: Math.round(box.height),
    visible: scroll ? scroll.clientHeight : null, content: scroll ? scroll.scrollHeight : null, scrollTop: scroll ? Math.round(scroll.scrollTop) : null,
    whole, out, cut,
    view3d: rect('3D view'), list: rect('Objects'), thumbs: rect('Camera thumbnails'),
    photoDisplay: getComputedStyle(document.querySelector('section[aria-label="Camera image"]')).display,
    thumbsDisplay: getComputedStyle(document.querySelector('section[aria-label="Camera thumbnails"]')).display,
    pageScrolls: document.documentElement.scrollHeight > document.documentElement.clientHeight,
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};
/** The title row of the details panel: the title, the panel's own text, the switch. */
const HEAD = () => {
  const sec = document.querySelector('section[aria-label="Details"]');
  const h2 = sec.querySelector('h2');
  const head = h2.parentElement;
  const t = head.querySelector('[data-part="photo-toggle"]');
  const hr = head.getBoundingClientRect();
  const kids = [...head.children].filter((el) => el.getBoundingClientRect().width > 0);
  const rects = kids.map((el) => el.getBoundingClientRect());
  const mids = rects.map((r) => Math.round(r.top + r.height / 2));
  const tr = t ? t.getBoundingClientRect() : null;
  return {
    title: h2.innerText.replace(/\s+/g, ' ').trim(),
    toggle: t ? t.innerText.trim() : null,
    shown: !!tr && tr.width > 0,
    expanded: t ? t.getAttribute('aria-expanded') : null,
    tooltip: t ? t.getAttribute('title') : null,
    width: tr ? Math.round(tr.width) : 0,
    inside: !!tr && tr.left >= hr.left && tr.right <= hr.right - 8,
    // The panel's own right-hand text carries `truncate`: it is the part that gives way, so it is measured
    // here on purpose (a check that skips truncated elements cannot see it being cut — the first version
    // of this script did, and the sample check's "box 1 of 100 · scene-0757 · frame 31 · F" lost 43 px).
    textCutBy: (() => { const own = kids.find((el) => el !== h2 && el !== t); return own ? Math.max(0, own.scrollWidth - own.clientWidth) : 0; })(),
    titleCut: h2.scrollWidth > h2.clientWidth + 1 || h2.getBoundingClientRect().height > 20 || kids.some((el) => el !== h2 && el !== t && el.scrollWidth > el.clientWidth),
    overlap: rects.some((r, i) => i > 0 && r.left < rects[i - 1].right - 0.5),
    oneLine: Math.max(...mids) - Math.min(...mids) <= 2,
    rowHeight: Math.round(hr.height),
    focused: document.activeElement === t,
  };
};
/** The "Selected" facts as the screen shows them, and which of them are on screen without scrolling. */
const FACTS = () => {
  const sec = document.querySelector('section[aria-label="Details"]');
  const panel = sec.firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY));
  const view = scroll.getBoundingClientRect();
  const block = sec.querySelector('[data-part="selected-facts"]');
  if (!block) return null;
  const rows = [...block.querySelectorAll('[data-row]')].map((el) => { const b = el.getBoundingClientRect(); return { label: el.getAttribute('data-row'), text: el.innerText.replace(/\s+/g, ' ').trim(), onScreen: b.top >= view.top - 1 && b.bottom <= view.bottom + 1 }; });
  return {
    labels: rows.map((r) => r.label),
    value: Object.fromEntries(rows.map((r) => [r.label, r.text])),
    onScreen: rows.filter((r) => r.onScreen).map((r) => r.label),
    headings: [...sec.querySelectorAll('h3')].map((h) => h.innerText.trim().toUpperCase()),
    text: block.innerText.replace(/\s+/g, ' ').trim(),
  };
};
/** Where the reject reasons and the note are, and whether they are on screen. */
const REASONS = () => {
  const sec = document.querySelector('section[aria-label="Details"]');
  const panel = sec.firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY));
  const view = scroll.getBoundingClientRect();
  const group = sec.querySelector('[aria-label="Reject reasons"]');
  const field = sec.querySelector('input[aria-label="Review note"]');
  const on = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return b.top >= view.top - 1 && b.bottom <= view.bottom + 1; };
  return {
    block: !!sec.querySelector('[data-part="review-reasons"]'),
    reasons: group ? [...group.querySelectorAll('button')].map((b) => `${b.getAttribute('aria-pressed') === 'true' ? '+' : '-'}${b.innerText.replace(/\s+/g, ' ').trim()}`) : null,
    rows: group ? new Set([...group.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().top))).size : 0,
    reasonsInScroll: group ? scroll.contains(group) : null, noteInScroll: field ? scroll.contains(field) : null,
    reasonsOnScreen: on(group), noteOnScreen: on(field),
    note: field ? field.value : null,
    visible: scroll.clientHeight, scrollTop: Math.round(scroll.scrollTop),
  };
};
const SCROLL = (top) => {
  const panel = document.querySelector('section[aria-label="Details"]').firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY));
  scroll.scrollTop = top === 'end' ? scroll.scrollHeight : top;
  return Math.round(scroll.scrollTop);
};
const SCROLL_TO = (heading) => {
  const panel = document.querySelector('section[aria-label="Details"]').firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY));
  const block = [...scroll.children].find((el) => el.querySelector('h3') && new RegExp(heading, 'i').test(el.querySelector('h3').innerText));
  scroll.scrollTop = block.offsetTop - scroll.offsetTop;
};
const stored = (key) => { try { const v = JSON.parse(localStorage.getItem(key)); return Object.values(Object.values(v.state.reviews)[0] || {}); } catch (e) { return []; } };

(async () => {
  const browser = await launch();
  const start = async (width, height) => {
    const s = bind(await open(browser, { width, height, init: INIT }));
    await s.load();
    const shot = async (name) => { await s.parkMouse(); await s.wait(300); await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 80 }); };
    const panel = () => s.page.evaluate(PANEL);
    const head = () => s.page.evaluate(HEAD);
    const facts = () => s.page.evaluate(FACTS);
    const reasons = () => s.page.evaluate(REASONS);
    const toggle = () => s.page.locator('[data-part="photo-toggle"]');
    const reviews = () => s.page.evaluate(stored, REVIEW_KEY);
    /** Select a row, then give the verdict key after the 0.4 s guard. */
    const judge = async (key) => { await s.wait(650); await s.page.keyboard.press(key); await s.wait(700); };
    const reselect = async (id) => { if ((await s.selectedId()) !== id) { await s.row(id.slice(0, 8)).click(); await s.wait(600); } };
    return { ...s, shot, panel, head, facts, reasons, toggle, reviews, judge, reselect };
  };

  // ============================================================ Review, 1536×700 (#16)
  {
    const s = await start(1536, 700);
    const { page, wait } = s;
    await s.mark();
    const p0 = await s.panel();
    const h0 = await s.head();
    check('A-01 Review, nothing selected: the title row holds "REVIEW", the frame count and a "Hide photo" switch — one line, 32 px, nothing overlaps', h0.title === 'REVIEW' && h0.toggle === 'Hide photo' && h0.expanded === 'true' && h0.inside && h0.oneLine && !h0.overlap && !h0.titleCut && h0.rowHeight === 32, h0);
    check('A-02 the switch says what it does in its tooltip', /Fold the large photo away/.test(h0.tooltip) && /thumbnails stay/.test(h0.tooltip), h0.tooltip);
    const f0 = await s.facts();
    check('A-03 nothing selected: "Select a detection to see details." and no CONFIDENCE block on measured data', f0 === null && /Select a detection to see details\./.test(await s.text(SEL.details, 600)) && !/CONFIDENCE/i.test(await s.text(SEL.details, 900)), await s.text(SEL.details, 200));

    await s.rows().first().click(); await wait(900);
    const id = await s.selectedId();
    const f1 = await s.facts();
    check('A-04 a box selected: the facts are Class (on the title line), Centre, Size, 2D box, Frame, Id — no "Confidence" row', f1 && f1.labels.join('|') === 'Class|Centre|Size|2D box|Frame|Id' && !f1.headings.includes('CONFIDENCE'), f1 && { labels: f1.labels, headings: f1.headings });
    // the same box, computed from the scene file without the app's code
    const raw = rawScene(SCENE).frames[0];
    const ann = raw.annotations.find((a) => a.instanceToken === id);
    const centre = globalToThree(ann.translation, raw.egoPose);
    const shown = f1.value.Centre.split(',').map(Number);
    const size = f1.value.Size.split(',').map(Number);
    check('A-05 Centre is the box centre of the scene file, in the 3D view\'s axes (within 0.006 m)', shown.length === 3 && shown.every((v, i) => Math.abs(v - centre[i]) <= 0.006), `${f1.value.Centre} vs ${centre.map((n) => n.toFixed(2)).join(', ')}`);
    check('A-06 Size is length, width, height: the file\'s [w, l, h] reordered', size.length === 3 && Math.abs(size[0] - ann.size[1]) <= 0.006 && Math.abs(size[1] - ann.size[0]) <= 0.006 && Math.abs(size[2] - ann.size[2]) <= 0.006, `${f1.value.Size} vs file [w, l, h] ${ann.size.join(', ')}`);
    check('A-07 Frame and Id are the whole tokens (not shortened)', f1.value.Frame === raw.token && f1.value.Id === id, `${f1.value.Frame} · ${f1.value.Id}`);
    const p1 = await s.panel();
    check('A-08 1536×700: class, centre, size and 2D box are on screen WITHOUT scrolling (before: about three rows of a 229 px block)', ['Class', 'Centre', 'Size', '2D box'].every((l) => f1.onScreen.includes(l)), { onScreen: f1.onScreen, visible: p1.visible });
    note('1536×700 Review, a box selected: panel / scrolling part visible / content (before: 400x232 / 97 / 542)', [p1.panel, p1.visible, p1.content]);
    check('A-09 the content is shorter than before (542 px) and nothing runs out of the panel or is cut', p1.content < 542 && p1.out.length === 0 && p1.cut.length === 0, { content: p1.content, out: p1.out, cut: p1.cut });
    await s.shot('A1_review_selected_1536');

    // ---- rejected: the reasons and the note
    await s.judge('r'); await s.reselect(id);
    const r1 = await s.reasons();
    check('A-10 rejected: six reason chips and the note field are INSIDE the scrolling part', r1.block && r1.reasons && r1.reasons.length === 6 && r1.reasonsInScroll === true && r1.noteInScroll === true, r1);
    check('A-11 … and the scrolling part is still there (before: 0 px at this size)', r1.visible >= 90, r1.visible);
    check('A-12 … with both rows of chips and the whole note field on screen right after the reject', r1.rows === 2 && r1.reasonsOnScreen === true && r1.noteOnScreen === true && r1.scrollTop === 0, r1);
    note('1536×700 Review, rejected: scrolling part visible (before: 0)', r1.visible);
    await s.shot('A2_review_rejected_1536');
    await page.evaluate(SCROLL_TO, 'selected'); await wait(200);
    const f2 = await s.facts();
    const end = await page.evaluate(SCROLL, 'end'); await wait(200);
    check('A-13 scrolling down reaches the rejected box\'s facts (before: unreachable): class, centre, size and 2D box are on screen once scrolled to', ['Class', 'Centre', 'Size', '2D box'].every((l) => f2.onScreen.includes(l)) && end > 0, { onScreen: f2.onScreen, scrollTopAtEnd: end });
    await page.keyboard.press('2'); await wait(400);
    const r2 = await s.reasons();
    const rec2 = (await s.reviews()).find((r) => r.objectId === id);
    check('A-14 the number key 2 toggles "Wrong size" while the chips are scrolled out of sight — and it is stored', r2.reasons[1] === '+2 Wrong size' && r2.reasonsOnScreen === false && rec2 && rec2.reasons.join() === 'wrong_size', { chip: r2.reasons[1], onScreen: r2.reasonsOnScreen, stored: rec2 && rec2.reasons });
    // the next box, rejected while the panel is scrolled down: the panel goes back to its top
    await s.rows().nth(1).click(); await wait(500);
    await page.evaluate(SCROLL, 'end'); await wait(150);
    const id2 = await s.selectedId();
    await s.judge('r'); await s.reselect(id2);
    const r3 = await s.reasons();
    check('A-15 rejecting another box with the panel scrolled down brings the panel back to its top: the chips are on screen', r3.scrollTop === 0 && r3.reasonsOnScreen === true, r3);
    await page.locator('input[aria-label="Review note"]').click(); await page.keyboard.type('too wide'); await wait(300);
    const rec3 = (await s.reviews()).find((r) => r.objectId === id2);
    await page.keyboard.press('Escape'); await wait(300);
    check('A-16 the note is typed and stored; Escape leaves the field and keeps the selection', rec3 && rec3.note === 'too wide' && (await s.selectedId()) === id2 && (await page.evaluate(() => document.activeElement.tagName)) !== 'INPUT', { stored: rec3 && rec3.note, selected: (await s.selectedId() || '').slice(0, 6) });
    // unsure: the note alone; approved: neither
    await s.rows().nth(2).click(); await wait(400);
    const id3 = await s.selectedId();
    await s.judge('u'); await s.reselect(id3);
    const r4 = await s.reasons();
    check('A-17 unsure: the note field alone (no reason chips)', r4.block && r4.reasons === null && r4.note === '', r4);
    await s.rows().nth(3).click(); await wait(400);
    const id4 = await s.selectedId();
    await s.judge('a'); await s.reselect(id4);
    const r5 = await s.reasons();
    check('A-18 approved: neither chips nor note', !r5.block && r5.reasons === null && r5.note === null, r5);
    check('A-19 the pinned part did not grow: the verdict buttons, the status line and "Edit box" are above the scrolling part in every state', (await page.evaluate(() => { const sec = document.querySelector('section[aria-label="Details"]'); const panel = sec.firstElementChild; const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)); const fixed = [...panel.children].find((el) => el !== scroll && el.querySelector('button[aria-keyshortcuts]')); return !!fixed && !scroll.contains(fixed) && /Edit box|Edited/.test(fixed.innerText) && fixed.querySelectorAll('button[aria-keyshortcuts]').length >= 3; })), '');

    // ---- the photo switch
    await s.row(id.slice(0, 8)).click(); await wait(700);
    await page.evaluate(() => { const img = document.querySelector('section[aria-label="Camera image"] image, section[aria-label="Camera image"] img'); if (img) img.__mark = 'same'; });
    const before = await s.panel();
    await s.toggle().click(); await wait(500);
    const hidden = await s.panel(); const hh = await s.head();
    check('A-20 "Hide photo": the photo cell is not displayed, the thumbnails are, and the panel takes the height (232 → 465 px)', hidden.photoDisplay === 'none' && hidden.thumbsDisplay !== 'none' && before.height === 232 && hidden.height === 465, { before: before.panel, after: hidden.panel, photo: hidden.photoDisplay, thumbs: hidden.thumbsDisplay });
    check('A-21 … the 3D view, the list and the thumbnails keep their size; the page does not scroll; the same canvas', hidden.view3d === before.view3d && hidden.list === before.list && hidden.thumbs === before.thumbs && !hidden.pageScrolls && !hidden.sideScroll && (await s.sameCanvas()), { view3d: hidden.view3d, list: hidden.list, thumbs: hidden.thumbs });
    check('A-22 … the switch now reads "Show photo" (aria-expanded false) and a mouse click did not leave the focus on it', hh.toggle === 'Show photo' && hh.expanded === 'false' && !hh.focused && hh.inside && hh.oneLine, hh);
    const f3 = await s.facts();
    check('A-23 … and every fact of the selected box is on screen', f3.labels.every((l) => f3.onScreen.includes(l)), f3.onScreen);
    note('1536×700 Review, photo hidden: panel / scrolling part visible / content', [hidden.panel, hidden.visible, hidden.content]);
    await s.shot('A3_review_photo_hidden_1536');
    await page.keyboard.press('Escape'); await wait(400);
    check('A-24 Escape still drops the selection with the photo hidden (the switch is not a dialog)', (await s.selectedId()) === null && (await s.head()).toggle === 'Show photo', await s.selectedId());
    await s.toggle().focus(); await page.keyboard.press('Enter'); await wait(500);
    const back = await s.panel(); const hb = await s.head();
    check('A-25 Enter on the focused switch shows the photo again; everything is the size it was; the photo was not loaded anew', back.photoDisplay !== 'none' && back.height === before.height && back.view3d === before.view3d && hb.toggle === 'Hide photo' && hb.focused && (await page.evaluate(() => { const img = document.querySelector('section[aria-label="Camera image"] image, section[aria-label="Camera image"] img'); return !!img && img.__mark === 'same'; })), { panel: back.panel, focused: hb.focused });

    // ---- the same switch in every mode (#29)
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await s.mode('Evaluate'); await wait(2500);
    await s.rows().first().click(); await wait(900);
    const e0 = await s.panel(); const eh0 = await s.head();
    check('A-30 Evaluate: the switch is in the "EVALUATION" title row, after "6 cameras · 246 photos"; one line', eh0.title === 'EVALUATION' && eh0.toggle === 'Hide photo' && eh0.inside && eh0.oneLine && !eh0.overlap && !eh0.titleCut, eh0);
    note('1536×700 Evaluate, a result selected: scrolling part visible / content (before: 111 / 1347)', [e0.visible, e0.content]);
    await s.toggle().click(); await wait(500);
    const e1 = await s.panel();
    check('A-31 Evaluate, photo hidden: the scrolling part is at least three times what it was (111 px) and the panel is 465 px', e1.height === 465 && e1.visible >= 333 && e1.out.length === 0 && e1.cut.length === 0, { panel: e1.panel, visible: e1.visible, out: e1.out, cut: e1.cut });
    note('1536×700 Evaluate, photo hidden: scrolling part visible / content', [e1.visible, e1.content]);
    await s.shot('A4_evaluate_photo_hidden_1536');
    const wholeAt = async (heading) => { await page.evaluate(SCROLL_TO, heading); await wait(150); return (await s.panel()).whole; };
    const w1 = await wholeAt('distance'); const w2 = await wholeAt('camera'); const w3 = await wholeAt('class');
    check('A-32 … the tables "Recall by distance", "by camera" and "by class" are each on screen whole when scrolled to (before: none of the five blocks fitted)', w1.includes('RECALL BY DISTANCE') && w2.includes('RECALL BY CAMERA') && w3.includes('RECALL BY CLASS'), { w1, w2, w3 });
    await s.shot('A5_evaluate_tables_1536');
    await page.evaluate(SCROLL, 0);
    const thumb = page.locator(`${SEL.thumbs} button[aria-pressed="false"]`).first();
    const badge0 = await page.evaluate(() => { const b = document.querySelector('section[aria-label="Objects"] span[title^="Results of the"]'); return b ? b.innerText.trim() : null; });
    await thumb.click(); await wait(900);
    const badge1 = await page.evaluate(() => { const b = document.querySelector('section[aria-label="Objects"] span[title^="Results of the"]'); return b ? b.innerText.trim() : null; });
    check('A-33 with the photo hidden a thumbnail still chooses the camera: the list is another photo\'s', badge0 !== null && badge1 !== null && badge0 !== badge1, `${badge0} → ${badge1}`);
    await s.mode('Explore'); await wait(1500);
    const xh = await s.head(); const xp = await s.panel();
    check('A-34 Explore: the same switch in the "SEARCH" title row, still "Show photo" — the choice is kept across modes', xh.title === 'SEARCH' && xh.toggle === 'Show photo' && xh.inside && xh.oneLine && !xh.overlap && !xh.titleCut && xp.photoDisplay === 'none', xh);
    await s.mode('Review'); await wait(1200);
    await s.rows().first().click(); await wait(700);
    await page.keyboard.press('e'); await wait(1800);
    const dh = await s.head();
    check('A-35 editing a box: the same switch in the "EDIT BOX" title row', dh.title === 'EDIT BOX' && dh.toggle === 'Show photo' && dh.inside && dh.oneLine && !dh.overlap && !dh.titleCut, dh);
    await page.locator('button[aria-label="Done"]').click(); await wait(900);
    await s.mode('Evaluate'); await wait(1500);
    await page.locator('button[aria-label="Sample check"]').click(); await wait(3500);
    const sh = await s.head(); const sp = await s.panel();
    check('A-36 the sample check, entered with the photo folded away: the photo is SHOWN (its question is about the photo) and the title row has no switch — "box 1 of 100 · scene … · frame … · F" is whole', sh.title === 'SAMPLE CHECK' && !sh.shown && sp.photoDisplay !== 'none' && sh.oneLine && !sh.overlap && !sh.titleCut && sh.textCutBy === 0, { head: sh, photo: sp.photoDisplay });
    await s.shot('A6_sample_check_1536');
    await page.keyboard.press('Escape'); await wait(1500);
    check('A-36b leaving the sample check: the choice made before it is back (the photo folded away, "Show photo")', (await s.panel()).photoDisplay === 'none' && (await s.head()).toggle === 'Show photo', (await s.head()).toggle);
    const keys = await s.storageKeys();
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector(`${SEL.view3d} canvas`); await wait(2500);
    const rp = await s.panel(); const rh = await s.head();
    check('A-37 a reload opens with the photo shown: the choice is not stored (no new key in the browser\'s storage)', rp.photoDisplay !== 'none' && rh.toggle === 'Hide photo' && !keys.local.concat(keys.session).some((k) => /photo/i.test(k)), { keys, toggle: rh.toggle });
    check('A-38 no page error in this session', s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }

  // ============================================================ the other window sizes
  for (const [w, hgt, was] of [[1280, 720, { review: 143, rejected: 32, evaluate: 157 }], [1024, 768, { review: 191, rejected: 80, evaluate: 205 }]]) {
    const s = await start(w, hgt);
    const { page, wait } = s;
    await s.rows().first().click(); await wait(900);
    const id = await s.selectedId();
    const f = await s.facts(); const p = await s.panel(); const h = await s.head();
    check(`A-${w} Review: every fact down to the 2D box is on screen without scrolling; the title row is one line with the switch inside; nothing is cut or runs out`, ['Class', 'Centre', 'Size', '2D box'].every((l) => f.onScreen.includes(l)) && h.inside && h.oneLine && !h.overlap && !h.titleCut && p.out.length === 0 && p.cut.length === 0 && !p.sideScroll && !p.pageScrolls, { onScreen: f.onScreen, head: h, out: p.out, cut: p.cut });
    note(`${w}×${hgt} Review, a box selected: scrolling part visible / content (before: ${was.review} / 542)`, [p.visible, p.content]);
    await s.judge('r'); await s.reselect(id);
    const r = await s.reasons();
    check(`A-${w} rejected: chips and note on screen, inside the scrolling part, which is ${was.rejected} px no longer`, r.reasonsInScroll && r.noteInScroll && r.reasonsOnScreen && r.noteOnScreen && r.visible > was.rejected + 60, r);
    note(`${w}×${hgt} Review, rejected: scrolling part visible (before: ${was.rejected})`, r.visible);
    await s.shot(`A7_review_rejected_${w}`);
    const before = await s.panel();
    await s.toggle().click(); await wait(500);
    const hid = await s.panel();
    check(`A-${w} "Hide photo": the panel grows by the photo's height and the gap; the 3D view keeps its size; no page scroll`, hid.photoDisplay === 'none' && hid.height > before.height + 200 && hid.view3d === before.view3d && !hid.pageScrolls && !hid.sideScroll, { before: before.panel, after: hid.panel });
    await s.mode('Evaluate'); await wait(2500);
    await s.rows().first().click(); await wait(900);
    const e = await s.panel(); const eh = await s.head();
    check(`A-${w} Evaluate, photo hidden: title row one line, the switch inside, nothing cut or out; the scrolling part is more than twice the ${was.evaluate} px it was`, eh.inside && eh.oneLine && !eh.overlap && !eh.titleCut && e.out.length === 0 && e.cut.length === 0 && e.visible > was.evaluate * 2, { head: eh, visible: e.visible, out: e.out, cut: e.cut });
    note(`${w}×${hgt} Evaluate, photo hidden: panel / scrolling part visible / content (before: ${was.evaluate})`, [e.panel, e.visible, e.content]);
    await s.shot(`A8_evaluate_photo_hidden_${w}`);
    await s.mode('Explore'); await wait(1500);
    const xh = await s.head();
    await s.mode('Review'); await wait(1200);
    await s.rows().first().click(); await wait(700);
    await page.keyboard.press('e'); await wait(1800);
    const dh = await s.head();
    await page.locator('button[aria-label="Done"]').click(); await wait(900);
    await s.mode('Evaluate'); await wait(1500);
    await page.locator('button[aria-label="Sample check"]').click(); await wait(3500);
    const sh = await s.head();
    await page.keyboard.press('Escape'); await wait(1200);
    const ok = (x) => x.shown && x.inside && x.oneLine && !x.overlap && !x.titleCut && x.rowHeight === 32;
    check(`A-${w} Search and Edit box: the title row is one 32 px line with the switch inside and the panel's own text whole`, ok(xh) && ok(dh), { search: xh, edit: dh });
    check(`A-${w} the sample check has no switch, and its title row's text is whole (it was cut by 43 px with a switch next to it)`, !sh.shown && sh.textCutBy === 0 && sh.oneLine && !sh.titleCut && sh.rowHeight === 32, sh);
    check(`A-${w} no page error`, s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }

  // ============================================================ stacked layout: no switch
  {
    const s = await start(390, 844);
    const h = await s.head(); const p = await s.panel();
    check('A-390 stacked layout (390 px): the switch is not shown and the photo is — there is no height to win when the page scrolls', !h.shown && p.photoDisplay !== 'none' && !p.sideScroll, { shown: h.shown, photo: p.photoDisplay });
    await s.context.close();
  }

  // ============================================================ the 3D results panel (F10)
  if (MINI && fs.existsSync(MINI)) {
    const s = await start(1536, 700);
    const { wait } = s;
    await s.mode('Evaluate'); await wait(1500);
    await s.upload(MINI);
    await s.rows().first().click(); await wait(900);
    const p0 = await s.panel(); const h0 = await s.head();
    await s.toggle().click(); await wait(500);
    const p1 = await s.panel();
    check('A-40 3D results on screen: the same switch; photo hidden → the scrolling part is at least three times what it was (89 px), nothing cut or out', h0.toggle === 'Hide photo' && h0.inside && h0.oneLine && !h0.overlap && !h0.titleCut && p1.height === 465 && p1.visible >= 267 && p1.out.length === 0 && p1.cut.length === 0, { before: [p0.visible, p0.content], after: [p1.visible, p1.content], out: p1.out, cut: p1.cut });
    note('1536×700 3D results, photo hidden: scrolling part visible / content (before: 89 / 837)', [p1.visible, p1.content]);
    check('A-41 … the scene\'s score block and the frame line are on screen whole (precision, recall, mAP, NDS, the five errors)', p1.whole.length >= 2, p1.whole);
    await s.shot('A9_3d_results_photo_hidden_1536');
    await s.context.close();
  } else note('A-40 / A-41 skipped: give megvii_val_mini4.json as the third argument');

  await browser.close();
  process.exit(finish('a') ? 1 : 0);
})();
