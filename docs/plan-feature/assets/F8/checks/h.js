// F8 follow-up (2026-11-29): a number is shown on the box WHILE it is typed, ↑ / ↓ step a field,
// and the 3D view looks at the box that is being edited. Real app, production build on :3100.
// usage: node h.js <repoRoot> <outDir>
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const shot = (page, name, clip) => page.screenshot({ path: path.join(OUT, 'shots', name + '.png'), ...(clip ? { clip } : {}) });

const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
};
const LIST = 'section[aria-label="Objects"]';
const FRAMES = 'section[aria-label="Frames"]';
const DETAILS = 'section[aria-label="Details"]';
const EDITOR = 'section[aria-label="Top view"]';
const VIEW3D = 'section[aria-label="3D view"]';
const EDIT_KEY = 'ai-detection-viewer.box-edits';
const FRAME9 = '5b7cb170eee6468aa1fdbd3abcf63c5a';
const CAR = '52770232202d4ad1a98ed07d5b4c20b9';

async function open(browser, width = 1536, height = 700) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    const target = new EventTarget();
    window.__THREE_DEVTOOLS__ = target;
    window.__renderers = [];
    window.__scenes = [];
    target.addEventListener('observe', (e) => {
      if (e.detail && e.detail.isWebGLRenderer) window.__renderers.push(e.detail);
      if (e.detail && e.detail.isScene) window.__scenes.push(e.detail);
    });
  });
  const page = await context.newPage();
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e)));
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector(`${VIEW3D} canvas`, { timeout: 60000 });
  await page.waitForTimeout(2500);
  return { context, page };
}
const selectCar = async (page) => {
  await page.locator(`${FRAMES} button[aria-label^="Frame 9"]`).first().click();
  await page.waitForTimeout(900);
  await page.locator(`${LIST} li`, { has: page.locator('span.font-mono[title^="527702"]') }).first().click();
  await page.waitForTimeout(450);
};
const field = (page, name) => page.locator(`${DETAILS} input[data-field="${name}"]`);
const shown = (page, name) => field(page, name).inputValue();
const changeText = async (page) => (await page.locator('[data-part="change"]').innerText()).replace(/\s+/g, ' ').replace('Changed from the label: ', '');
const carEdit = (page) => page.evaluate(([key, k]) => { const v = localStorage.getItem(key); return v ? JSON.parse(v).state.edits.nuscenes[k] || null : null; }, [EDIT_KEY, `${FRAME9}/${CAR}`]);
const undoDisabled = (page) => page.locator('button[aria-label="Undo"]').isDisabled();
const boxes3D = (page) => page.evaluate(() => {
  const scene = window.__scenes[window.__scenes.length - 1];
  const out = [];
  scene.traverse((o) => {
    if (o.isLineSegments && o.geometry && o.geometry.type === 'EdgesGeometry') {
      const p = o.parent.parent.position;
      const b = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
      out.push([+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4), +(b.max.x - b.min.x).toFixed(3), +(b.max.z - b.min.z).toFixed(3)]);
    }
  });
  return out;
});
const differing = (a, b) => (a.length !== b.length ? -1 : a.filter((p, i) => p.some((v, k) => Math.abs(v - b[i][k]) > 1e-3)).length);
const photo = (page) => page.evaluate(() => { const svg = document.querySelector('section[aria-label="Camera image"] svg'); return svg ? svg.getAttribute('viewBox') + '|' + [...svg.querySelectorAll('polygon, polyline, path, line')].map((el) => el.getAttribute('points') || el.getAttribute('d') || `${el.getAttribute('x1')},${el.getAttribute('y1')},${el.getAttribute('x2')},${el.getAttribute('y2')}`).join(';').length : null; });
const drawCalls = (page) => page.evaluate(async () => {
  const renderer = window.__renderers[window.__renderers.length - 1];
  const seen = [];
  for (let i = 0; i < 20; i += 1) { await new Promise((r) => requestAnimationFrame(r)); seen.push(renderer.info.render.calls); }
  seen.sort((a, b) => a - b);
  return seen[Math.floor(seen.length / 2)];
});
/** Where the name pill of the selected box is in the 3D view, from the middle of the view. */
const pill = (page) => page.evaluate(() => {
  const view = document.querySelector('section[aria-label="3D view"]').getBoundingClientRect();
  const el = [...document.querySelectorAll('section[aria-label="3D view"] *')].find((x) => x.children.length <= 2 && /^\s*car\s*$/.test(x.textContent) && x.getBoundingClientRect().width > 0 && x.getBoundingClientRect().width < 120);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return [Math.round(r.left + r.width / 2 - (view.left + view.width / 2)), Math.round(r.top + r.height / 2 - (view.top + view.height / 2))];
});
/** Watch the "Changed from the label" line: every distinct text it shows, with the time. */
const watchChange = (page) => page.evaluate(() => {
  const el = document.querySelector('[data-part="change"]');
  window.__seen = [];
  window.__t0 = performance.now();
  const read = () => { const t = el.innerText.replace(/\s+/g, ' ').replace('Changed from the label: ', ''); const last = window.__seen[window.__seen.length - 1]; if (!last || last[0] !== t) window.__seen.push([t, Math.round(performance.now() - window.__t0)]); };
  read();
  window.__obs = new MutationObserver(read);
  window.__obs.observe(el, { childList: true, subtree: true, characterData: true });
});
const seenChanges = (page) => page.evaluate(() => { window.__obs.disconnect(); return window.__seen; });
const near = (a, b, t) => Math.abs(a - b) <= t;

(async () => {
  const browser = await chromium.launch({ args: ['--lang=en-US', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // =====================================================================
  // 1. a number shows on the box while it is typed
  // =====================================================================
  {
    const { context, page } = await open(browser);
    await page.evaluate(() => { document.querySelector('section[aria-label="3D view"] canvas').__mark = 'same'; });
    await selectCar(page);
    const callsBefore = await drawCalls(page);
    await page.keyboard.press('e');
    await page.waitForTimeout(900);
    await page.keyboard.press('v');
    await page.waitForTimeout(1500);
    // open (the 3D view turns to the box), close (it turns back): the scene costs what it did
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1300);
    const callsAfter = await drawCalls(page);
    check('H · opening the editor in split view and closing it again leaves the 3D scene as it was: the same draw calls, the same canvas', callsAfter === callsBefore && (await page.evaluate(() => document.querySelector('section[aria-label="3D view"] canvas').__mark === 'same')), `${callsAfter} vs ${callsBefore}`);
    await page.keyboard.press('e');
    await page.waitForTimeout(1500);
    check('H · (the view chosen before is remembered: split view again)', (await page.locator('button[aria-label="3D view next to the top view"]').getAttribute('aria-pressed')) === 'true');
    const scene0 = await boxes3D(page);
    const photo0 = await photo(page);

    await field(page, 'length').click();
    await field(page, 'length').fill('5.50');
    await page.waitForTimeout(100);
    const early = await changeText(page);
    await page.waitForTimeout(400);
    const text = await changeText(page);
    const scene1 = await boxes3D(page);
    check('H · typing "5.50" into Length, no Enter: 0.1 s later nothing shows yet; 0.5 s later the panel says "length +1.23 m"', early.startsWith('nothing') && text === 'length +1.23 m', `${early.slice(0, 20)} → ${text}`);
    check('H · … the 3D view shows it (exactly one box differs, 1.23 m longer) and the photo follows', differing(scene0, scene1) === 1 && scene1.some((b, i) => near(Math.max(b[3], b[4]) - Math.max(scene0[i][3], scene0[i][4]), 1.232, 0.01)) && (await photo(page)) !== photo0);
    check('H · … and it is NOT stored and not an undo step: storage has no edit, Undo is disabled, the field shows what was typed', (await carEdit(page)) === null && (await undoDisabled(page)) && (await shown(page, 'length')) === '5.50');
    await shot(page, 'h1_typing_preview');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check('H · Escape in the field: the box, the 3D view and the number are back; the editor stays open', (await changeText(page)).startsWith('nothing') && differing(scene0, await boxes3D(page)) === 0 && (await shown(page, 'length')) === '4.27' && (await carEdit(page)) === null && (await page.locator(EDITOR).count()) === 1);

    await field(page, 'length').click();
    await field(page, 'length').fill('5.50');
    await page.keyboard.press('Enter'); // before the preview delay has passed
    await page.waitForTimeout(350);
    const stored = await carEdit(page);
    check('H · Enter (pressed before the preview appeared) stores it: length 5.50, one undo step', stored && near(stored.size[1], 5.5, 1e-9) && !(await undoDisabled(page)) && (await changeText(page)) === 'length +1.23 m');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    check('H · … one Ctrl+Z takes it back to the label', (await carEdit(page)) === null && (await undoDisabled(page)));

    // ---- typed in one go: the numbers on the way are not shown ---------------------------
    await field(page, 'length').click();
    await watchChange(page);
    await page.keyboard.type('12.5', { delay: 40 });
    await page.waitForTimeout(600);
    const fast = await seenChanges(page);
    check('H · "12.5" typed in one go (40 ms between keys): the box goes straight to 12.5 — "1" and "12" are never shown', fast.length === 2 && fast[1][0] === 'length +8.23 m', JSON.stringify(fast));
    check('H · … and it appears about 0.2 s after the last key', fast.length === 2 && fast[1][1] >= 4 * 40 + 150 && fast[1][1] <= 4 * 40 + 600, `${fast.length === 2 ? fast[1][1] : '?'} ms after the first key (4 keys × 40 ms + 200 ms)`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await field(page, 'length').click();
    await watchChange(page);
    await page.keyboard.type('12.5', { delay: 450 });
    await page.waitForTimeout(600);
    const slow = await seenChanges(page);
    check('H · typed slowly (0.45 s between keys) each number on the way IS shown — the box follows the typing', slow.map((s) => s[0]).join(' | ') === 'nothing — the box is the nuScenes label | length −3.27 m | length +7.73 m | length +8.23 m', slow.map((s) => s[0]).join(' | '));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // ---- what is not a number, and what is too large ----------------------------------------
    await field(page, 'width').click();
    await field(page, 'width').fill('abc');
    await page.waitForTimeout(450);
    const notNumber = await changeText(page);
    await field(page, 'width').fill('2.5');
    await page.waitForTimeout(450);
    const number = await changeText(page);
    await field(page, 'width').fill('2.5x');
    await page.waitForTimeout(450);
    const broken = await changeText(page);
    check('H · text that is not a number shows nothing; when a shown number is typed over into one ("2.5" → "2.5x") the preview goes away', notNumber.startsWith('nothing') && number === 'width +0.73 m' && broken.startsWith('nothing'), `${notNumber.slice(0, 10)} | ${number} | ${broken.slice(0, 10)}`);
    await field(page, 'width').fill('999');
    await page.waitForTimeout(450);
    const over = await changeText(page);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(350);
    check('H · "999" previews the largest box there is (50 m), and Enter stores 50.00', over === 'width +48.23 m' && (await shown(page, 'width')) === '50.00', `${over} → ${await shown(page, 'width')}`);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);

    // ---- leaving a field without a change ------------------------------------------------------
    await field(page, 'height').click();
    await field(page, 'height').fill('1.64'); // what it already shows
    await page.waitForTimeout(450);
    await page.locator(`${EDITOR} [data-part="scale"]`).click({ force: true });
    await page.waitForTimeout(300);
    check('H · typing the number that is already shown and leaving: nothing stored, nothing shown as changed', (await carEdit(page)) === null && (await changeText(page)).startsWith('nothing') && (await undoDisabled(page)));
    await field(page, 'height').click();
    await field(page, 'height').fill('2.00');
    await page.waitForTimeout(450);
    await page.locator(`${EDITOR} [data-part="scale"]`).click({ force: true });
    await page.waitForTimeout(350);
    const left = await carEdit(page);
    check('H · typing a number and leaving the field (no Enter) stores it, as before', left && near(left.size[2], 2, 1e-9));
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);

    // =====================================================================
    // 2. ↑ / ↓ in a field
    // =====================================================================
    await field(page, 'length').click();
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(120);
    const one = [await shown(page, 'length'), await changeText(page)];
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(150);
    const more = [await shown(page, 'length'), await changeText(page)];
    check('H · ↑ in Length: 4.27 → 4.28 at once ("length +0.01 m"); then ↑ ↑ Shift+↑ ↓ → 4.39', one[0] === '4.28' && one[1] === 'length +0.01 m' && more[0] === '4.39' && more[1] === 'length +0.12 m', `${one.join(' · ')} → ${more.join(' · ')}`);
    check('H · … nothing is stored while stepping (no edit, Undo disabled), and the box did not MOVE (the arrows belong to the field)', (await carEdit(page)) === null && (await undoDisabled(page)) && !/moved/.test(more[1]));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(350);
    const stepped = await carEdit(page);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    check('H · Enter stores the five steps as ONE change (length 4.39; one Ctrl+Z is back at the label)', stepped && near(stepped.size[1], 4.39, 1e-9) && (await carEdit(page)) === null && (await undoDisabled(page)), stepped ? String(stepped.size[1]) : 'not stored');

    await field(page, 'heading').click();
    const h0 = Number(await shown(page, 'heading'));
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(120);
    const h1 = Number(await shown(page, 'heading'));
    await page.keyboard.press('Shift+ArrowDown');
    await page.waitForTimeout(120);
    const h2 = Number(await shown(page, 'heading'));
    const turned = await changeText(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check('H · Heading: ↑ = +0.5°, Shift+↓ = −5°; Escape takes all of it back', near(h1 - h0, 0.5, 1e-9) && near(h2 - h1, -5, 1e-9) && /turned −4\.5°/.test(turned) && Number(await shown(page, 'heading')) === h0 && (await carEdit(page)) === null, `${h0} → ${h1} → ${h2} · ${turned}`);

    await field(page, 'lift').click();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(150);
    const lowered = [await shown(page, 'lift'), await changeText(page)];
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    check('H · Up/down: ↓ = −0.01 ("lowered 0.01 m")', lowered[0] === '-0.01' && lowered[1] === 'lowered 0.01 m', lowered.join(' · '));

    // the smallest box: the field stops where the box stops
    await field(page, 'width').click();
    await field(page, 'width').fill('0.12');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(350);
    await field(page, 'width').click();
    const downs = [];
    for (let i = 0; i < 4; i += 1) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(100); downs.push(await shown(page, 'width')); }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    check('H · ↓ at the smallest size: the field stops at 0.10 with the box (it does not count on to 0.09)', downs.join() === '0.11,0.10,0.10,0.10', downs.join(' → '));
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    const scroll = await page.evaluate(() => [window.scrollX, window.scrollY]);
    check('H · the arrows in a field did not scroll the page', scroll[0] === 0 && scroll[1] === 0);

    // =====================================================================
    // 3. a number being typed, then a drag — the number is not lost
    // =====================================================================
    for (const waitForPreview of [true, false]) {
      await field(page, 'length').click();
      await field(page, 'length').fill('5.50');
      if (waitForPreview) await page.waitForTimeout(450);
      const b = await page.locator(`${EDITOR} [data-part="box"]`).boundingBox();
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 30, cy - 15, { steps: 6 });
      await page.waitForTimeout(150);
      const during = await shown(page, 'length');
      await page.mouse.up();
      await page.waitForTimeout(400);
      const result = await carEdit(page);
      const words = await changeText(page);
      check(`H · "5.50" typed into Length, then the box is dragged without Enter${waitForPreview ? '' : ' (before the preview appeared)'}: the number is kept AND the box moved`, result && near(result.size[1], 5.5, 1e-9) && /moved \d\.\d\d m · length \+1\.23 m/.test(words) && during === '5.50', `${words} · length while dragging: ${during}`);
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(300);
      const afterOne = await changeText(page);
      await page.keyboard.press('Control+z');
      await page.waitForTimeout(300);
      check('H · … as two undo steps: the drag, then the number', afterOne === 'length +1.23 m' && (await carEdit(page)) === null, afterOne);
    }

    // =====================================================================
    // 4. the 3D view looks at the box that is being edited
    // =====================================================================
    const follow = await page.evaluate(() => [...document.querySelectorAll('section[aria-label="Frames"] button')].map((b) => b.innerText.trim()).filter((t) => /^.?\s*Follow/.test(t)));
    const p0 = await pill(page);
    const v = await page.locator(VIEW3D).boundingBox();
    await page.mouse.move(v.x + v.width / 2, v.y + v.height / 2);
    for (let i = 0; i < 12; i += 1) { await page.mouse.wheel(0, -240); await page.waitForTimeout(220); }
    await page.waitForTimeout(700);
    const p1 = await pill(page);
    check('H · split view, the Follow button untouched ("Follow", not "Following"): the edited box is in the middle of the 3D view, and after 12 wheel steps it still is (before this change it drifted out)', follow.length === 1 && /Follow$/.test(follow[0]) && p0 && p1 && Math.abs(p0[0]) <= 12 && Math.abs(p1[0]) <= 12 && Math.abs(p1[1]) <= 60, `${JSON.stringify(p0)} → ${JSON.stringify(p1)} (px from the middle of the view)`);
    await shot(page, 'h4_3d_zoomed_on_the_box');
    // the aim holds still during a drag, so the box is SEEN moving; it re-aims on release
    const b = await page.locator(`${EDITOR} [data-part="box"]`).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2, { steps: 6 });
    await page.waitForTimeout(500);
    const p2 = await pill(page);
    await page.mouse.up();
    await page.waitForTimeout(900);
    const p3 = await pill(page);
    check('H · while the box is dragged in the top view the 3D view holds still (the box is seen moving there); on release it looks at the box again', p2 && p3 && Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) >= 8 && Math.abs(p3[0]) <= 12, `${JSON.stringify(p1)} → dragging ${JSON.stringify(p2)} → released ${JSON.stringify(p3)}`);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
    const p4 = await pill(page);
    const followAfter = await page.evaluate(() => [...document.querySelectorAll('section[aria-label="Frames"] button')].map((x) => x.innerText.trim()).filter((t) => /Follow/.test(t)));
    check('H · after Done the Follow button is still off and the 3D view is back on the scene’s own aim (recorded: where the box is then)', /Follow$/.test(followAfter[0] || ''), `box at ${JSON.stringify(p4)} px from the middle`);
    await shot(page, 'h4_after_done');
    check('H · the 3D canvas was never re-created', await page.evaluate(() => document.querySelector('section[aria-label="3D view"] canvas').__mark === 'same'));
    check('H · no page errors', page.__errors.length === 0, page.__errors.join(' | '));
    await context.close();
  }

  // ---- the narrow panel: the field still shows a long typed text, the tooltip names the keys ----
  {
    const { context, page } = await open(browser, 1024, 768);
    await selectCar(page);
    await page.keyboard.press('e');
    await page.waitForTimeout(900);
    const title = await field(page, 'length').locator('xpath=..').getAttribute('title');
    const titleH = await field(page, 'heading').locator('xpath=..').getAttribute('title');
    check('H · the tooltips of the fields name the keys ("↑ / ↓: 1 cm (Shift: 10 cm)", "↑ / ↓: 0.5° (Shift: 5°)")', /↑ \/ ↓: 1 cm \(Shift: 10 cm\)/.test(title) && /↑ \/ ↓: 0\.5° \(Shift: 5°\)/.test(titleH), `${title.slice(-34)} | ${titleH.slice(-30)}`);
    await field(page, 'heading').click();
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Shift+ArrowUp');
    await page.waitForTimeout(200);
    const cut = await page.evaluate(() => [...document.querySelectorAll('section[aria-label="Details"] input[data-field]')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.value));
    const d = await page.evaluate(() => { const e = document.documentElement; return e.scrollHeight > e.clientHeight || e.scrollWidth > e.clientWidth; });
    check('H · 1024 px (the narrowest panel): after stepping, no value is cut and the page does not scroll', cut.length === 0 && !d, `${await shown(page, 'heading')} · cut: ${cut.join(',') || 'none'}`);
    await page.keyboard.press('Escape');
    check('H · no page errors (1024)', page.__errors.length === 0, page.__errors.join(' | '));
    await context.close();
  }

  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nh: ${results.length - failed} / ${results.length} passed${failed ? `, ${failed} FAILED` : ''}`);
  fs.writeFileSync(path.join(OUT, 'h.result.json'), JSON.stringify(results, null, 1));
})();
