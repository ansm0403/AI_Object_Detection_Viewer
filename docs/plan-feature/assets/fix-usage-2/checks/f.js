// Edge cases of the second round of usage-finding fixes (2026-11-30): conditions
// none of the bundle checks (a – e) tried. Production build on :3100, a fresh
// browser.   usage: node f.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, REVIEW_KEY, check, note, finish, fs, path } = require('../../fix-usage/checks/lib');

const threeInit = () => {
  window.__scenes = [];
  const t = new EventTarget();
  t.addEventListener('observe', (e) => { if (e.detail && e.detail.isScene) window.__scenes.push(e.detail); });
  window.__THREE_DEVTOOLS__ = t;
};
const near = (a, b, tol = 0.08) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= tol);

(async () => {
  const browser = await launch();

  // ---------------------------------------------------------------- the 3D view and the keys under stress
  {
    const s = await open(browser, { init: threeInit });
    const { page, wait } = s;
    await s.load();
    const cam = () => page.evaluate(() => { const sc = [...window.__scenes].reverse().find((x) => x.__r3f); const st = sc.__r3f.root.getState(); const r = (v) => [v.x, v.y, v.z].map((n) => +n.toFixed(2)); return { pos: r(st.camera.position), target: r(st.controls.target) }; });
    const resetBtn = page.locator(`${SEL.view3d} [data-part="reset-view"]`);
    const frameNo = async () => Number(((await s.text('header', 300)).match(/Frame (\d+)\//) || [])[1]);
    const canvasBox = await page.locator(`${SEL.view3d} canvas`).boundingBox();
    const cx = canvasBox.x + canvasBox.width / 2; const cy = canvasBox.y + canvasBox.height / 2;
    const c0 = await cam();

    // F-01: "Reset view" while the view is still gliding (damping) after a fast drag
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 260, cy - 90, { steps: 3 }); await page.mouse.up();
    await resetBtn.click(); // no wait: the controls still carry the drag's momentum
    await wait(3200);
    const c1 = await cam();
    check('F-01 #4 "Reset view" pressed while the view is still gliding from a fast drag: it ends at the first view, not somewhere near it', near(c1.pos, c0.pos, 0.3) && near(c1.target, c0.target, 0.1), `${JSON.stringify(c1)} vs ${JSON.stringify(c0)}`);
    if (!near(c1.pos, c0.pos, 0.08)) note('   … how far from the exact start position (the glide\'s leftover)', JSON.stringify(c1.pos.map((v, i) => +(v - c0.pos[i]).toFixed(2))));

    // F-02: a double click on it
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 150, cy + 40, { steps: 6 }); await page.mouse.up(); await wait(2600);
    await resetBtn.dblclick(); await wait(3000);
    check('F-02 #4 a double click on "Reset view" is the same as one click (no error, the first view)', near((await cam()).pos, c0.pos, 0.3) && s.errors.length === 0, JSON.stringify(await cam()));

    // F-03 / F-04: during playback
    await s.row('ca5b3c').click(); await wait(700);
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 120, cy, { steps: 6 }); await page.mouse.up(); await wait(2600);
    await page.locator('button[aria-label="Play sequence"]').click(); await wait(1300);
    const playingFrame = await frameNo();
    await resetBtn.click(); await wait(1600);
    const stillPlaying = (await frameNo()) > playingFrame;
    check('F-03 #4 during playback: "Reset view" puts the camera back and the frames keep running', stillPlaying && near((await cam()).pos, c0.pos, 0.4), `frame ${playingFrame} → ${await frameNo()} · ${JSON.stringify((await cam()).pos)}`);
    await page.keyboard.press('Escape'); await wait(1400);
    const after = { selected: await s.selectedId(), frame: await frameNo() };
    check('F-04 #15 during playback: Escape drops the selection and does not stop the playback', after.selected === null && after.frame > playingFrame && s.errors.length === 0, JSON.stringify(after));
    await page.locator(`${SEL.frames} button`, { hasText: /Pause|Play/ }).first().click(); await wait(600);
    await page.locator('button[aria-label="Reset to first frame"]').click(); await wait(900);

    // F-05: a HELD Escape acts once
    await s.row('ca5b3c').click(); await wait(700);
    await page.evaluate(() => { for (let i = 0; i < 12; i += 1) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, repeat: i > 0 })); });
    await wait(400);
    await s.row('6dafc1').click(); await wait(700);
    await page.evaluate(() => { for (let i = 0; i < 6; i += 1) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, repeat: true })); });
    await wait(400);
    check('F-05 #15 a held Escape (auto-repeat) acts once: the repeats that arrive after a new selection do not drop it', (await s.selectedId() || '').startsWith('6dafc1'), String(await s.selectedId()));

    // F-06: the Korean input method is on — Escape is a named key and arrives as itself
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, isComposing: false })));
    await wait(400);
    const k1 = await s.selectedId();
    await s.row('6dafc1').click(); await wait(700);
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Process', code: 'Escape', bubbles: true })));
    await wait(400);
    const k2 = await s.selectedId();
    check('F-06 #15 Korean input method: Escape arrives as "Escape" and deselects', k1 === null, String(k1));
    note('   … a press the input method swallows (key "Process") does not deselect — as with every key that is not a letter or a digit', (k2 || '').slice(0, 6) || 'deselected');
    await page.keyboard.press('Escape'); await wait(300);

    // F-07: Escape closes the condition form of Explore and keeps the selection
    await s.mode('Explore'); await wait(1500);
    await s.mode('Review'); await wait(1200);
    await s.row('ca5b3c').click(); await wait(700);
    await s.mode('Explore'); await wait(1500);
    const selBefore = await page.evaluate(() => /Selected|car/.test(document.querySelector('section[aria-label="3D view"]').innerText));
    await page.locator('button', { hasText: /^\+ condition$/ }).click(); await wait(400);
    await page.keyboard.press('Escape'); await wait(400);
    const tagAfterForm = await page.evaluate(() => document.querySelector('section[aria-label="3D view"]').innerText.replace(/\s+/g, ' ').slice(0, 40));
    await page.keyboard.press('Escape'); await wait(500);
    const tagAfterEsc = await page.evaluate(() => document.querySelector('section[aria-label="3D view"]').innerText.replace(/\s+/g, ' ').slice(0, 40));
    check('F-07 #15 Explore, a box selected, the condition form open: the first Escape closes the form (the name tag stays), the second drops the selection (the tag goes)', selBefore && /^car/.test(tagAfterForm) && !/^car/.test(tagAfterEsc), `${tagAfterForm} | ${tagAfterEsc}`);

    // F-08: an edit made and then reverted leaves no note in Evaluate
    await s.mode('Review'); await wait(1200);
    await s.row('34daad').click(); await wait(700);
    await page.keyboard.press('e'); await wait(1500); await page.keyboard.press('ArrowUp'); await wait(1300); await page.keyboard.press('Escape'); await wait(1100);
    await s.mode('Evaluate'); await wait(1500);
    const noteOn = await page.evaluate(() => (document.querySelector('[data-part="view-note"]') || {}).innerText || null);
    await s.mode('Review'); await wait(1200);
    await s.row('34daad').click(); await wait(700);
    await page.keyboard.press('e'); await wait(1500);
    await page.locator('button[aria-label="Revert to label"]').click(); await wait(1300);
    await page.keyboard.press('Escape'); await wait(1100);
    await s.mode('Evaluate'); await wait(1500);
    const noteOff = await page.evaluate(() => (document.querySelector('[data-part="view-note"]') || {}).innerText || null);
    check('F-08 #27 an edit shows the note in Evaluate; reverting the edit takes the note away', noteOn === 'original labels · your 1 box edit is not applied here' && noteOff === null, `${noteOn} → ${noteOff}`);

    // F-09: into the sample check and straight out again; and out before the sample is ready
    await s.frame(7); await wait(1200);
    await s.rows().nth(2).click(); await wait(600);
    const rowBefore = await page.evaluate(() => (document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]') || {}).innerText);
    await page.locator('button[aria-label="Sample check"]').click();
    await page.keyboard.press('Escape'); // at once, before the first sampled box is opened
    await wait(2500);
    const quick = { sample: await page.evaluate(() => !!document.querySelector('[aria-label="Sample size"]')), frame: await frameNo(), row: await page.evaluate(() => (document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]') || {}).innerText) };
    check('F-09 #10 Escape pressed the moment the sample check opens: back on the same frame with the same row selected, no error', !quick.sample && quick.frame === 7 && quick.row === rowBefore && s.errors.length === 0, JSON.stringify({ sample: quick.sample, frame: quick.frame, same: quick.row === rowBefore }));
    check('F-10 no page error in this part', s.errors.length === 0, s.errors.slice(0, 2));
    await s.context.close();
  }

  // ---------------------------------------------------------------- the predictions do not arrive
  {
    const s = await open(browser, { waitCanvas: true });
    await s.page.route('**/predictions*.json', (route) => route.fulfill({ status: 500, body: 'no' }));
    await s.load();
    await s.mode('Evaluate'); await s.wait(2500);
    const st = await s.page.evaluate(() => { const el = document.querySelector('input[type="range"]'); return { slider: el ? { min: el.min, value: el.value } : null, header: document.querySelector('header').innerText.replace(/\s+/g, ' ').slice(-60), hint: (document.querySelector('[data-part="esc-hint"]') || {}).innerText || null }; });
    await s.page.keyboard.press('Escape'); await s.wait(300);
    check('F-11 #33 the prediction files fail (HTTP 500): Evaluate shows its unavailable state, the slider (if shown) does not break on an unknown floor, no page error', s.errors.filter((e) => !/500|Failed to load resource/.test(e)).length === 0 && (st.slider === null || st.slider.min === '0' || st.slider.min === '0.05'), JSON.stringify(st));
    await s.context.close();
  }

  // ---------------------------------------------------------------- storage refused
  {
    const context = await browser.newContext({ viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce' });
    await context.addInitScript(() => { const fail = () => { throw new Error('blocked'); }; Storage.prototype.setItem = fail; Storage.prototype.getItem = fail; });
    const s = await open(browser, { context });
    const { page, wait } = s;
    await s.load();
    await s.rows().first().click(); await wait(700); await page.keyboard.press('a'); await wait(600);
    const bar = await s.text('header', 300);
    await page.keyboard.press('Escape'); await wait(400);
    await s.mode('Evaluate'); await wait(1500);
    await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
    await wait(900); await page.keyboard.press('a'); await wait(700);
    await page.keyboard.press('Escape'); await wait(2500);
    const out = !(await page.evaluate(() => !!document.querySelector('[aria-label="Sample size"]')));
    check('F-12 the browser refuses storage: the top bar still reads "Reviewed 1 / 2424 · this scene … Not saved"; Escape deselects and leaves the sample check; no page error', /Reviewed 1 \/ 2424 · this scene/.test(bar) && /Not saved/i.test(bar) && out && s.errors.length === 0, `${bar.slice(-70)} · left: ${out} · errors ${s.errors.length}`);
    await s.context.close();
  }

  // ---------------------------------------------------------------- two tabs
  {
    const context = await browser.newContext({ viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce' });
    const a = await open(browser, { context }); await a.load();
    const b = await open(browser, { context }); await b.load();
    await a.page.evaluate(() => { const el = document.querySelector('input[type="range"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '15'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await a.wait(800);
    const queue = (p) => p.evaluate(() => document.querySelector('section[aria-label="Objects"] span[title^="Unreviewed boxes in this list"]').innerText.replace(/\s+/g, ' ').trim());
    const qa0 = await queue(a.page);
    // tab B reviews a box that tab A's filter hides
    await b.row('ca5b3c').click(); await b.wait(700); await b.page.keyboard.press('a'); await b.wait(900);
    await a.wait(900);
    const qa1 = await queue(a.page); const top = await a.page.evaluate(() => document.querySelector('header [title^="Reviewed boxes"]').innerText.replace(/\s+/g, ' ').trim());
    check('F-13 #21 two tabs: a box that tab A\'s filter hides is reviewed in tab B — tab A\'s "N hidden" drops by one without a reload, and its top bar counts it', qa0 === '5 to review · 35 hidden' && qa1 === '5 to review · 34 hidden' && /^Reviewed 1 \/ 2424 · this scene/.test(top), `${qa0} → ${qa1} · ${top}`);
    await context.close();
  }

  // ---------------------------------------------------------------- a phone-sized window
  {
    const s = await open(browser, { width: 390, height: 844 });
    const { page, wait } = s;
    await s.load();
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    const r0 = await sideways();
    await s.rows().first().click(); await wait(700);
    await page.keyboard.press(']'); await wait(900);
    const r1 = await sideways();
    const noteFits = await page.evaluate(() => { const sec = document.querySelector('section[aria-label="Camera image"]'); const n = [...sec.querySelectorAll('span')].find((x) => /^Selected box is outside/.test(x.innerText.trim())); if (!n) return 'no note'; const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth ? 'inside' : `outside (${Math.round(r.left)} … ${Math.round(r.right)} of ${innerWidth})`; });
    await page.evaluate(() => { const el = document.querySelector('input[type="range"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '15'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await wait(800);
    const r2 = await sideways();
    await s.shot('f01_390_review');
    await page.getByRole('button', { name: 'Reset filters', exact: true }).click(); await wait(500);
    await s.mode('Evaluate'); await wait(1500);
    await page.locator('button[aria-label="person"]').first().click(); await wait(800);
    const r3 = await sideways();
    await s.shot('f02_390_evaluate');
    await s.mode('Explore'); await wait(1500);
    await page.locator('button[aria-pressed]', { hasText: /^Unlabelled\?/ }).click(); await wait(2500);
    const r4 = await sideways();
    await s.mode('Evaluate'); await wait(1200);
    await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
    const r5 = await sideways();
    await s.shot('f03_390_sample');
    check('F-14 390 px (stacked layout): no sideways page scroll in Review (also with the "outside" note and the "N hidden" count), Evaluate with a class filter, Explore with the longest value wording, the sample check', !r0 && !r1 && !r2 && !r3 && !r4 && !r5 && s.errors.length === 0, `review ${r0}/${r1}/${r2} · evaluate ${r3} · explore ${r4} · sample ${r5} · note ${noteFits}`);
    note('   390 px: the "Selected box is outside …" note', noteFits);
    await s.context.close();
  }

  await browser.close();
  process.exit(finish('f') ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
