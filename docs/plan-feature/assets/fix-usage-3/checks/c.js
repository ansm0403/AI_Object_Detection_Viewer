// Edge check (2026-11-30): conditions the two bundle checks (a, b) did not try.
//   the photo switch: a double click, a window made narrow and wide again, the camera keys while
//   the photo is folded away, the keyboard alone, a browser that refuses storage, a load that fails
//   the review panel: the practice set, an edited box, a verdict changed while scrolled down, playback
//   the value-ordered list: a search cleared while in that order, a frame that is no hit, scenes still loading
//   a phone-sized window
// Drives the production build on :3100 in a fresh browser.
//   usage: node c.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, check, note, finish, path, INIT, bind } = require('../../F10/checks/lib10');

const PANEL = () => {
  const clean = (el, n = 30) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, n) : null);
  const sec = document.querySelector('section[aria-label="Details"]');
  const panel = sec.firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)) || null;
  const box = sec.getBoundingClientRect();
  const view = scroll ? scroll.getBoundingClientRect() : null;
  const t = sec.querySelector('[data-part="photo-toggle"]');
  const out = [...panel.querySelectorAll('p, span, button, h2, h3, dt, dd, li, input')].filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.right > box.right + 0.5; }).map((el) => clean(el, 24));
  const cut = [...panel.querySelectorAll('p, span, button, h2, h3, dt, dd')].filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !/truncate|sr-only/.test(el.className) && getComputedStyle(el).overflowX !== 'visible').map((el) => clean(el, 24));
  return {
    height: Math.round(box.height),
    toggle: t && t.getBoundingClientRect().width > 0 ? t.innerText.trim() : null,
    toggleFocused: document.activeElement === t,
    photoDisplay: getComputedStyle(document.querySelector('section[aria-label="Camera image"]')).display,
    visible: scroll ? scroll.clientHeight : null, content: scroll ? scroll.scrollHeight : null, scrollTop: scroll ? Math.round(scroll.scrollTop) : null,
    // the blocks of the scrolling part, in order, by what they are
    order: scroll ? [...scroll.children].map((el) => el.getAttribute('data-part') || clean(el.querySelector('h3')) || clean(el, 14)) : [],
    onScreenFirst: scroll ? (() => { const first = scroll.firstElementChild; const b = first.getBoundingClientRect(); return b.top >= view.top - 1 && b.bottom <= view.bottom + 1; })() : null,
    out, cut,
    pageScrolls: document.documentElement.scrollHeight > document.documentElement.clientHeight,
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};
const FACTS = () => { const block = document.querySelector('section[aria-label="Details"] [data-part="selected-facts"]'); if (!block) return null; const box = document.querySelector('section[aria-label="Details"]').getBoundingClientRect(); const rows = [...block.querySelectorAll('[data-row]')]; return { labels: rows.map((el) => el.getAttribute('data-row')), edited: (() => { const e = block.querySelector('[data-part="edit-note"]'); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; })(), inside: rows.every((el) => el.getBoundingClientRect().right <= box.right + 0.5) }; };
const REASONS = () => { const sec = document.querySelector('section[aria-label="Details"]'); const group = sec.querySelector('[aria-label="Reject reasons"]'); const field = sec.querySelector('input[aria-label="Review note"]'); return { chips: group ? group.querySelectorAll('button').length : 0, chipsDisabled: group ? [...group.querySelectorAll('button')].every((b) => b.disabled) : null, noteDisabled: field ? field.disabled : null }; };
const SCROLL_END = () => { const panel = document.querySelector('section[aria-label="Details"]').firstElementChild; const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)); scroll.scrollTop = scroll.scrollHeight; return Math.round(scroll.scrollTop); };
const LIST = () => { const sec = document.querySelector('section[aria-label="Objects"]'); const list = sec.querySelector('ul[aria-label="Matching frames"]'); const noteEl = sec.querySelector('[data-part="moments-note"]'); const select = sec.querySelector('select'); const pending = [...sec.querySelectorAll('p')].find((p) => /^Loading \d+ more scene/.test(p.innerText.trim())); return { rows: list ? list.querySelectorAll(':scope > li > button').length : 0, folded: list ? list.querySelectorAll('[data-part="folded"]').length : 0, note: noteEl ? noteEl.innerText.trim() : null, order: select ? select.value : null, valueOff: select ? select.options[1].disabled : null, pending: pending ? pending.innerText.trim() : null, current: list ? [...list.querySelectorAll(':scope > li > button')].findIndex((b) => b.getAttribute('aria-current') === 'true') : -1 }; };
const WHERE = () => { const scene = document.querySelector('button[aria-label^="Scene:"]').innerText.replace(/\s+/g, ' ').trim().split(' ')[0]; const m = /Frame (\d+)\/(\d+)/.exec(document.querySelector('header').innerText.replace(/\s+/g, ' ')); return `${scene}#${m ? m[1] : '?'}`; };
const CAMERA = () => { const b = document.querySelector('section[aria-label="Camera thumbnails"] button[aria-pressed="true"]'); return b ? b.getAttribute('aria-label').split(',')[0] : null; };

(async () => {
  const browser = await launch();
  const start = async (width, height, extra = {}) => {
    const s = bind(await open(browser, { width, height, init: INIT, ...extra }));
    if (extra.before) await extra.before(s);
    await s.load();
    const shot = async (name) => { await s.parkMouse(); await s.wait(300); await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 80 }); };
    const panel = () => s.page.evaluate(PANEL);
    const toggle = () => s.page.locator('[data-part="photo-toggle"]');
    const judge = async (key) => { await s.wait(650); await s.page.keyboard.press(key); await s.wait(700); };
    const reselect = async (id) => { if ((await s.selectedId()) !== id) { await s.row(id.slice(0, 8)).click(); await s.wait(600); } };
    return { ...s, shot, panel, toggle, judge, reselect };
  };

  // ============================================================ the photo switch
  {
    const s = await start(1536, 700);
    const { page, wait } = s;
    await s.mark();
    await s.rows().first().click(); await wait(700);
    const id = await s.selectedId();
    // A press moves the switch (the title row jumps up by the photo's height), so the second click of a double
    // click lands on whatever is under the pointer then. Record what each click hits.
    await page.evaluate(() => { window.__clicks = []; document.addEventListener('click', (e) => window.__clicks.push(e.target.getAttribute('data-part') || e.target.tagName), true); });
    const classes0 = await s.text('section[aria-label="Details"]', 2000);
    await s.toggle().dblclick(); await wait(700);
    const p1 = await s.panel();
    const clicks = await page.evaluate(() => window.__clicks);
    check('C-01 a double click on the switch: the first click folds the photo, the second lands on the click shield — not on the panel that moved under the pointer; the selection is untouched', JSON.stringify(clicks) === JSON.stringify(['photo-toggle', 'click-shield']) && p1.photoDisplay === 'none' && p1.toggle === 'Show photo' && (await s.selectedId()) === id && (await page.evaluate(() => !document.querySelector('[data-part="click-shield"]'))), { clicks, photo: p1.photoDisplay, shieldGone: await page.evaluate(() => !document.querySelector('[data-part="click-shield"]')) });
    note('the details panel\'s text before the double click (first 80 characters)', classes0.slice(0, 80));
    // the shield covers the whole window while it is there, and is gone after 0.4 s
    await s.toggle().click();
    const shield = await page.evaluate(() => { const el = document.querySelector('[data-part="click-shield"]'); if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
    await wait(700);
    check('C-01b right after a press the shield covers the whole window (1536×700); 0.7 s later it is gone and the photo is shown', JSON.stringify(shield) === JSON.stringify([0, 0, 1536, 700]) && (await page.evaluate(() => !document.querySelector('[data-part="click-shield"]'))) && (await s.panel()).photoDisplay !== 'none', shield);
    await s.toggle().click(); await wait(600);
    // a window made narrow (the zones stack) and wide again
    await page.setViewportSize({ width: 900, height: 700 }); await wait(900);
    const narrow = await s.panel();
    await page.setViewportSize({ width: 1536, height: 700 }); await wait(900);
    const wide = await s.panel();
    check('C-02 the photo folded away, the window made 900 px wide: the zones stack, the photo is shown and the switch is gone; wide again: folded again (the choice was kept)', narrow.photoDisplay !== 'none' && narrow.toggle === null && wide.photoDisplay === 'none' && wide.toggle === 'Show photo' && wide.height === 465 && (await s.sameCanvas()), { narrow: [narrow.photoDisplay, narrow.toggle], wide: [wide.photoDisplay, wide.toggle, wide.height] });
    // the camera keys while the photo is not on screen
    const cam0 = await page.evaluate(CAMERA);
    await page.keyboard.press(']'); await wait(500);
    const cam1 = await page.evaluate(CAMERA);
    await page.keyboard.press('z'); await wait(300); await page.keyboard.press('z'); await wait(300);
    await page.keyboard.press('['); await wait(500);
    check('C-03 with the photo folded away the camera keys still work on the thumbnails ("]" and "[" move the camera, "Z" does no harm)', cam0 !== null && cam1 !== null && cam0 !== cam1 && (await page.evaluate(CAMERA)) === cam0 && s.errors.length === 0, `${cam0} → ${cam1} → ${await page.evaluate(CAMERA)}`);
    // the keyboard alone: Tab reaches the switch, Space presses it, the focus stays
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    let reached = -1;
    for (let i = 0; i < 300; i += 1) { await page.keyboard.press('Tab'); if (await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-part') === 'photo-toggle')) { reached = i + 1; break; } }
    await page.keyboard.press('Space'); await wait(500);
    const p3 = await s.panel();
    check('C-04 the keyboard alone: Tab reaches the switch, Space shows the photo, and the focus stays on the switch', reached > 0 && p3.photoDisplay !== 'none' && p3.toggle === 'Hide photo' && p3.toggleFocused, { tabs: reached, photo: p3.photoDisplay, focused: p3.toggleFocused });
    await page.evaluate(() => document.activeElement && document.activeElement.blur());

    // ---- the review panel
    // an edited box: the "Edited" row
    await s.reselect(id);
    await page.keyboard.press('e'); await wait(1800);
    await page.keyboard.press('ArrowUp'); await wait(500);
    await page.locator('button[aria-label="Done"]').click(); await wait(1000);
    await s.reselect(id);
    const f = await page.evaluate(FACTS); const pe = await s.panel();
    check('C-05 an edited box: "Edited" is the first row under the title line and says what was changed; nothing runs out of the panel or is cut', f && f.labels[1] === 'Edited' && /moved/.test(f.edited || '') && f.inside && pe.out.length === 0 && pe.cut.length === 0, { labels: f && f.labels, edited: f && f.edited, out: pe.out, cut: pe.cut });
    await s.shot('C1_edited_box_1536');
    // unsure, then rejected, on the same box while the panel is scrolled down
    await s.judge('u'); await s.reselect(id);
    await page.evaluate(SCROLL_END); await wait(150);
    await s.judge('r'); await s.reselect(id);
    const pr = await s.panel();
    // where the chips and the note field end, against the end of the scrolling part
    const fit = await page.evaluate(() => { const sec = document.querySelector('section[aria-label="Details"]'); const panel = sec.firstElementChild; const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)); const view = scroll.getBoundingClientRect(); const chips = sec.querySelector('[aria-label="Reject reasons"]').getBoundingClientRect(); const field = sec.querySelector('input[aria-label="Review note"]').getBoundingClientRect(); const fixed = [...panel.children].find((el) => el !== scroll && el.querySelector('button[aria-keyshortcuts]')); return { chipsOnScreen: chips.bottom <= view.bottom + 1, noteCutBy: Math.max(0, Math.round(field.bottom - view.bottom)), pinned: Math.round(fixed.getBoundingClientRect().height), visible: scroll.clientHeight }; });
    check('C-06 a verdict changed from unsure to rejected while the panel is scrolled down: the panel is back at its top, with both rows of reason chips on screen', pr.scrollTop === 0 && pr.order[0] === 'review-reasons' && fit.chipsOnScreen, { scrollTop: pr.scrollTop, order: pr.order, fit });
    note('a rejected AND edited box at 1536×700: pinned part / scrolling part visible / the note field is cut by (px)', [fit.pinned, fit.visible, fit.noteCutBy]);
    await s.shot('C1b_edited_and_rejected_1536');
    // playback: the chips and the note are there but cannot be used
    await page.locator(`${SEL.frames} button`, { hasText: 'Play' }).first().click(); await wait(700);
    const during = await page.evaluate(REASONS);
    await page.locator(`${SEL.frames} button`, { hasText: /Pause|Play/ }).first().click(); await wait(900);
    note('during playback (the rejected box may have left the frame on screen): chips / chips disabled / note disabled', [during.chips, during.chipsDisabled, during.noteDisabled]);
    check('C-07 during playback the reasons and the note cannot be used (as before: a verdict is blocked while frames change)', during.chips === 0 || (during.chipsDisabled === true && during.noteDisabled === true), during);
    check('C-08 the same canvas after all this; no page error', (await s.sameCanvas()) && s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }

  // ============================================================ the practice set
  {
    const s = await start(1536, 700);
    const { wait } = s;
    await s.practiceBtn().click(); await wait(2500);
    await s.rows().first().click(); await wait(700);
    const id = await s.selectedId();
    await s.judge('r'); await s.reselect(id);
    const p = await s.panel();
    check('C-10 practice set, a rejected box at 1536×700: the reasons come first in the scrolling part, then the practice score, then the facts — the reasons are on screen, nothing is cut or out', p.order[0] === 'review-reasons' && /PRACTICE/i.test(p.order[1] || '') && p.order[2] === 'selected-facts' && p.onScreenFirst && p.out.length === 0 && p.cut.length === 0, { order: p.order, visible: p.visible, out: p.out, cut: p.cut });
    await s.shot('C2_practice_rejected_1536');
    await s.toggle().click(); await wait(500);
    const ph = await s.panel();
    check('C-11 … and with the photo folded away the practice score and the facts are on screen with them (465 px panel)', ph.height === 465 && ph.visible >= 320 && !ph.pageScrolls, { height: ph.height, visible: ph.visible, content: ph.content });
    check('C-12 no page error', s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }

  // ============================================================ a browser that refuses storage; a load that fails
  {
    const init = () => {
      const target = new EventTarget(); window.__THREE_DEVTOOLS__ = target; window.__renderers = []; window.__scenes = [];
      target.addEventListener('observe', (e) => { if (e.detail && e.detail.isWebGLRenderer) window.__renderers.push(e.detail); if (e.detail && e.detail.isScene) window.__scenes.push(e.detail); });
      Storage.prototype.setItem = function setItem() { throw new Error('storage refused'); };
    };
    const s = bind(await open(browser, { width: 1536, height: 700, init }));
    await s.load();
    const { page } = s;
    await s.rows().first().click(); await s.wait(700);
    await page.locator('[data-part="photo-toggle"]').click(); await s.wait(500);
    const p = await page.evaluate(PANEL);
    await s.wait(650); await page.keyboard.press('r'); await s.wait(700);
    const r = await page.evaluate(REASONS);
    const pageErrors = s.errors.filter((e) => !/storage refused/.test(e));
    check('C-20 a browser that refuses storage: the switch works (it stores nothing) and a reject still shows its reasons; no page error', p.photoDisplay === 'none' && p.height === 465 && r.chips === 6 && pageErrors.length === 0, { photo: p.photoDisplay, chips: r.chips, errors: pageErrors.slice(0, 2) });
    await s.context.close();
  }
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT, waitCanvas: false }));
    await s.context.route('**/sample-data/nuscenes/scenes.json', (route) => route.fulfill({ status: 500, body: 'no' }));
    await s.page.goto('http://localhost:3100', { waitUntil: 'load', timeout: 120000 }); await s.wait(4000);
    const state = await s.page.evaluate(() => ({ toggle: !!document.querySelector('[data-part="photo-toggle"]'), text: document.querySelector('main').innerText.replace(/\s+/g, ' ').trim().slice(0, 120), legend: !!document.querySelector('[data-part="ego-legend"]') }));
    check('C-21 the scene list fails to load: the error state has no photo switch and no car legend (there is no panel and no 3D scene), and the page says what happened', !state.toggle && !state.legend && state.text.length > 0, state);
    await s.context.close();
  }

  // ============================================================ the value-ordered list
  {
    const s = await start(1536, 700);
    const { page, wait } = s;
    await s.mode('Explore'); await wait(1500);
    await page.locator('button', { hasText: 'Crowded' }).first().click(); await wait(2500);
    await page.locator(`${SEL.list} select`).selectOption('value'); await wait(1200);
    // a frame that is no hit: J opens the first row, K the last
    await s.frame(30); await wait(1500);
    const before = await page.evaluate(LIST);
    await page.keyboard.press('j'); await wait(3000);
    const afterJ = await page.evaluate(WHERE);
    check('C-30 value order, the frame on screen is no hit (scene-0916 #30): no row is highlighted, and J opens the first row (scene-0916 #7)', before.current === -1 && afterJ === 'scene-0916#7', { current: before.current, afterJ });
    // the search cleared while in value order: there is nothing to order by
    await page.locator('button', { hasText: 'Clear search' }).first().click(); await wait(1500);
    const cleared = await page.evaluate(LIST);
    check('C-31 the search cleared while "Largest value first" was chosen: every frame is listed again (404), no "moments" line, nothing folded — the order has no value to go by', cleared.rows === 404 && cleared.note === null && cleared.folded === 0 && cleared.valueOff === true, cleared);
    await page.locator('button', { hasText: 'Model missed' }).first().click(); await wait(2500);
    const again = await page.evaluate(LIST);
    check('C-32 … and with a condition again the list is moments again (the choice of order was kept): 30 rows', again.rows === 30 && again.note === '30 moments · ±4 frames (~2 s) each' && again.order === 'value', again);
    check('C-33 no page error', s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }
  {
    // one scene arrives late: the list says it is not complete, and its moments are counted when it is there
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.context.route('**/scenes/scene-1100/frames.json', async (route) => { await new Promise((r) => setTimeout(r, 9000)); await route.continue(); });
    await s.page.goto('http://localhost:3100', { waitUntil: 'load', timeout: 120000 });
    await s.page.waitForSelector(`${SEL.view3d} canvas`, { timeout: 60000 }); await s.wait(2500);
    const { page, wait } = s;
    await s.mode('Explore'); await wait(1200);
    await page.locator('button', { hasText: 'Crowded' }).first().click(); await wait(1500);
    await page.locator(`${SEL.list} select`).selectOption('value'); await wait(1000);
    const early = await page.evaluate(LIST);
    await page.waitForFunction(() => !/Loading \d+ more scene/.test(document.querySelector('section[aria-label="Objects"]').innerText), null, { timeout: 60000 }); await wait(1500);
    const late = await page.evaluate(LIST);
    check('C-34 a scene still on its way: the list says "Loading 1 more scene …" AND counts the moments it has so far; when the scene arrives the count is the full one (36)', /^Loading 1 more scene/.test(early.pending || '') && /^\d+ moments/.test(early.note || '') && early.rows < 36 && late.pending === null && late.rows === 36 && late.note === '36 moments · ±4 frames (~2 s) each', { early, late });
    await s.context.close();
  }

  // ============================================================ a phone-sized window
  {
    const s = await start(390, 844);
    const { page, wait } = s;
    const p = await s.panel();
    const legend = await page.evaluate(() => { const view = document.querySelector('section[aria-label="3D view"]'); const host = view.querySelector('canvas').closest('.relative').getBoundingClientRect(); const l = view.querySelector('[data-part="ego-legend"]').getBoundingClientRect(); return l.left >= host.left && l.right <= host.right; });
    await s.rows().first().click(); await wait(700);
    const f = await page.evaluate(FACTS);
    await s.mode('Explore'); await wait(1500);
    await page.locator('button', { hasText: 'Crowded' }).first().click(); await wait(2500);
    await page.locator(`${SEL.list} select`).selectOption('value'); await wait(1200);
    const l = await page.evaluate(LIST);
    const side = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    check('C-40 390 px (stacked): no photo switch, the car legend inside the 3D view, the facts inside the panel, the value-ordered list is moments — and the page does not scroll sideways', p.toggle === null && legend && f && f.inside && l.rows === 36 && !side, { toggle: p.toggle, legend, rows: l.rows, side });
    await s.mode('Evaluate'); await wait(2500);
    await page.locator('header button', { hasText: 'Report' }).first().click(); await wait(2500);
    const hint = await page.evaluate(() => { const h = document.querySelector('[data-part="rules-hint"]'); return h ? h.getBoundingClientRect().width : null; });
    const side2 = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    check('C-41 390 px: the report\'s pointer is not shown (its title already wraps there) and the page does not scroll sideways', hint === 0 && !side2, { hintWidth: hint, side: side2 });
    check('C-42 no page error', s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }

  await browser.close();
  process.exit(finish('c') ? 1 : 0);
})();
