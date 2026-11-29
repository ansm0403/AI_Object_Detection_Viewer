// Bundle E (2026-11-30): small behaviours — findings #4 (no way back to the
// first 3D view), #8 ("]" walks through cameras that do not show the box),
// #15 (the selection could only be dropped by clicking empty 3D space), #10
// (Escape did not leave the sample check; leaving stayed on the last sample's
// scene) — and the "Esc" hints.
// Drives the production build on :3100 in a fresh browser.
//   usage: node e.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, REPO, REVIEW_KEY, check, note, finish, fs, path } = require('../../fix-usage/checks/lib');

const threeInit = () => {
  window.__scenes = [];
  const t = new EventTarget();
  t.addEventListener('observe', (e) => { if (e.detail && e.detail.isScene) window.__scenes.push(e.detail); });
  window.__THREE_DEVTOOLS__ = t;
};
const near = (a, b, tol = 0.06) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= tol);

(async () => {
  const browser = await launch();
  const s = await open(browser, { init: threeInit });
  const { page, wait } = s;
  await s.load();

  const cam = () => page.evaluate(() => { const sc = [...window.__scenes].reverse().find((x) => x.__r3f); const st = sc.__r3f.root.getState(); const r = (v) => [v.x, v.y, v.z].map((n) => +n.toFixed(2)); return { pos: r(st.camera.position), target: r(st.controls.target) }; });
  const resetBtn = () => page.locator(`${SEL.view3d} [data-part="reset-view"]`);
  const hint = () => page.evaluate(() => { const h = document.querySelector('section[aria-label="3D view"] [data-part="esc-hint"]'); return h ? h.innerText.trim() : null; });
  const frameNo = async () => Number(((await s.text('header', 300)).match(/Frame (\d+)\//) || [])[1]);
  const sceneName = () => page.evaluate(() => document.querySelector('button[aria-label^="Scene:"]').innerText.replace(/\s+/g, ' ').trim().split(' ')[0]);
  const photo = () => page.evaluate(() => { const sec = document.querySelector('section[aria-label="Camera image"]'); const n = [...sec.querySelectorAll('span')].find((x) => /^Selected box is outside/.test(x.innerText.trim())); return { camera: (sec.innerText.match(/CAM_[A-Z_]+/) || [null])[0], note: n ? n.innerText.replace(/\s+/g, ' ').trim() : null, buttons: n ? [...n.querySelectorAll('button')].map((b) => b.innerText.trim()) : [] }; });
  const canvas = `${SEL.view3d} canvas`;
  const orbit = async () => { const b = await page.locator(canvas).boundingBox(); const cx = b.x + b.width / 2; const cy = b.y + b.height / 2; await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 170, cy - 60, { steps: 8 }); await page.mouse.up(); await page.mouse.wheel(0, -500); await wait(300); await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' }); await page.mouse.move(cx - 120, cy + 70, { steps: 8 }); await page.mouse.up({ button: 'right' }); await wait(2600); };
  const storedReviews = () => page.evaluate((k) => { try { const v = JSON.parse(localStorage.getItem(k)); return Object.fromEntries(Object.entries(v.state.reviews).map(([scope, m]) => [scope, Object.keys(m).length])); } catch (e) { return null; } }, REVIEW_KEY);
  const inSample = () => page.evaluate(() => !!document.querySelector('[aria-label="Sample size"]'));
  const inEditor = () => page.evaluate(() => !!document.querySelector('button[aria-label="Done"]'));
  const menuOpen = () => page.evaluate(() => !!document.querySelector('[role="menu"]'));

  // ================================================================== #4 Reset view
  const c0 = await cam();
  await page.evaluate((sel) => { document.querySelector(sel).__mark = 'same'; }, canvas);
  check('E-01 #4 the 3D view has a "Reset view" button (top right), with a tooltip that says what it leaves alone', (await resetBtn().count()) === 1 && /Reset view/.test(await resetBtn().innerText()) && /The frame, the selection and the filters stay/.test(await resetBtn().getAttribute('title')), await resetBtn().innerText());
  await s.row('ca5b3c').click(); await wait(700);
  await s.frame(3); await wait(1000);
  await page.locator('button[aria-label="car"]').first().click(); await wait(600);
  await orbit();
  const c1 = await cam();
  check('E-02 #4 after orbiting, zooming and panning the camera and its look-at point have both moved', !near(c1.pos, c0.pos, 1) && !near(c1.target, c0.target, 0.5), `${JSON.stringify(c0)} → ${JSON.stringify(c1)}`);
  await page.locator('button[aria-label="Reset to first frame"]').click(); await wait(2600);
  const c1b = await cam();
  check('E-03 #4 (as before) the timeline\'s "First frame" does not bring the view back', near(c1b.pos, c1.pos) && near(c1b.target, c1.target) && (await frameNo()) === 1, JSON.stringify(c1b));
  await s.frame(3); await wait(1000);
  const before = { selected: await s.selectedId(), frame: await frameNo(), visible: (await page.evaluate(() => document.body.innerText.match(/\d+\/\d+ visible/) || [null]))[0] };
  await s.shot('e01_view_moved');
  await resetBtn().click(); await wait(2800);
  const c2 = await cam();
  const after = { selected: await s.selectedId(), frame: await frameNo(), visible: (await page.evaluate(() => document.body.innerText.match(/\d+\/\d+ visible/) || [null]))[0] };
  check('E-04 #4 "Reset view" puts the camera back where it started and looks at the same point again (position, pan and zoom)', near(c2.pos, c0.pos) && near(c2.target, c0.target), `${JSON.stringify(c2)} vs start ${JSON.stringify(c0)}`);
  check('E-05 #4 … and changes nothing else: the same box selected, the same frame, the same filter', JSON.stringify(before) === JSON.stringify(after) && before.selected !== null && before.frame === 3, JSON.stringify(after));
  check('E-06 #4 … in the same canvas (no remount) and without keeping the keyboard focus', (await page.evaluate((sel) => document.querySelector(sel).__mark, canvas)) === 'same' && (await page.evaluate(() => document.activeElement === document.body || document.activeElement.tagName === 'BODY')));
  await s.shot('e02_view_reset');
  // follow mode: the view looks at the selected box; reset keeps looking at it, from the start position
  await page.locator('section[aria-label="Frames"] button', { hasText: /Follow/ }).click(); await wait(1500);
  const f0 = await cam();
  await orbit();
  await resetBtn().click(); await wait(2800);
  const f1 = await cam();
  check('E-07 #4 with Follow on: reset returns to the start position and looks at the followed box (not at the scene\'s first target)', near(f1.pos, c0.pos) && near(f1.target, f0.target, 0.15) && !near(f1.target, c0.target, 0.5), `${JSON.stringify(f1)} · follow target ${JSON.stringify(f0.target)}`);
  await page.locator('section[aria-label="Frames"] button', { hasText: /Follow/ }).click(); await wait(800);
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click(); await wait(500);
  // another scene has its own first view
  await s.scene('scene-1077');
  const n0 = await cam();
  await orbit();
  await resetBtn().click(); await wait(2800);
  const n1 = await cam();
  check('E-08 #4 another scene: reset goes to THAT scene\'s first view', near(n1.pos, n0.pos) && near(n1.target, n0.target) && !near(n0.pos, c0.pos, 0.5), `${JSON.stringify(n1)} vs ${JSON.stringify(n0)}`);
  await s.scene('scene-0916');

  // ================================================================== #8 the note leads to the camera
  await s.row('ca5b3c').click(); await wait(900);
  await page.keyboard.press(']'); await wait(900);
  const p1 = await photo();
  check('E-09 #8 (as before) "]" goes on to a camera that does not show the box, and the note says where it is', p1.camera === 'CAM_BACK_RIGHT' && p1.note === 'Selected box is outside CAM_BACK_RIGHT · seen by FR', JSON.stringify(p1));
  check('E-10 #8 the camera name in the note is a button now', p1.buttons.join() === 'FR', p1.buttons.join());
  await s.shot('e03_outside_note');
  await page.locator(`${SEL.camera} button[aria-label="Show CAM_FRONT_RIGHT"]`).click(); await wait(900);
  const p2 = await photo();
  check('E-11 #8 one click on it shows the photo the box is in; the box is still selected, the note is gone', p2.camera === 'CAM_FRONT_RIGHT' && p2.note === null && (await s.selectedId() || '').startsWith('ca5b3c'), JSON.stringify(p2));
  await s.row('34daad').click(); await wait(900);
  for (let i = 0; i < 6 && (await photo()).camera !== 'CAM_BACK'; i += 1) { await page.keyboard.press(']'); await wait(700); }
  const p3 = await photo();
  check('E-12 #8 a box two cameras see: the note lists both, each a button', p3.camera === 'CAM_BACK' && /seen by BR, FR$/.test(p3.note) && p3.buttons.join() === 'BR,FR', JSON.stringify(p3));
  await page.locator(`${SEL.camera} button[aria-label="Show CAM_FRONT_RIGHT"]`).click(); await wait(900);
  check('E-13 #8 … and the second one goes to the second camera', (await photo()).camera === 'CAM_FRONT_RIGHT');
  await page.keyboard.press('['); await wait(600); await page.keyboard.press('['); await wait(600); await page.keyboard.press('['); await wait(700);
  const through = await page.evaluate(() => { const sec = document.querySelector('section[aria-label="Camera image"]'); const n = [...sec.querySelectorAll('span')].find((x) => /^Selected box is outside/.test(x.innerText.trim())); if (!n) return null; const r = n.getBoundingClientRect(); const el = document.elementFromPoint(r.left + 12, r.top + r.height / 2); return n.contains(el) ? 'the note takes the click' : 'the click goes through'; });
  check('E-14 #8 the rest of the note still lets clicks through to the photo', through === 'the click goes through', String(through));

  // ================================================================== #15 Escape drops the selection
  check('E-15 the key hints of the 3D view now end with "Esc · deselect"', (await hint()) === 'Esc · deselect', String(await hint()));
  await s.row('ca5b3c').click(); await wait(700);
  const r0 = await storedReviews(); const fr0 = await frameNo();
  await page.keyboard.press('Escape'); await wait(500);
  const noSel = await s.selectedId();
  await page.keyboard.press('Escape'); await wait(300);
  check('E-16 #15 Review: Escape drops the selection ("No box selected"); a second press does nothing; frame and records untouched', noSel === null && /No box selected/.test(await s.text(SEL.details, 200)) && (await s.selectedId()) === null && (await frameNo()) === fr0 && JSON.stringify(await storedReviews()) === JSON.stringify(r0), `${noSel} · frame ${await frameNo()}`);
  await s.shot('e04_deselected');
  // one press, one thing: a press that closed something does not also deselect
  await s.row('ca5b3c').click(); await wait(700);
  await page.locator('header button', { hasText: /^Export/ }).click(); await wait(400);
  await page.keyboard.press('Escape'); await wait(400);
  check('E-17 #15 with the Export menu open, Escape closes the menu and the box stays selected', !(await menuOpen()) && (await s.selectedId() || '').startsWith('ca5b3c'));
  await page.locator('button[aria-label^="Scene:"]').click(); await wait(500);
  const pickerOpen = await page.evaluate(() => !!document.querySelector('[aria-label="Scenes"]'));
  await page.keyboard.press('Escape'); await wait(400);
  check('E-18 #15 with the scene list open, Escape closes the list and the box stays selected', pickerOpen && !(await page.evaluate(() => !!document.querySelector('[aria-label="Scenes"]'))) && (await s.selectedId() || '').startsWith('ca5b3c'));
  await page.keyboard.press('e'); await wait(1500);
  const edOpen = await inEditor();
  await page.keyboard.press('Escape'); await wait(1200);
  check('E-19 #15 in the box editor, Escape closes the editor ("Done Esc") and the box stays selected', edOpen && !(await inEditor()) && (await s.selectedId() || '').startsWith('ca5b3c'));
  await page.keyboard.press('r'); await wait(700);
  await page.locator('input[aria-label="Review note"]').click(); await page.keyboard.type('abc'); await wait(200);
  await page.keyboard.press('Escape'); await wait(400);
  const afterNote = { selected: (await s.selectedId() || '').slice(0, 6), focusInNote: await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('aria-label') === 'Review note') };
  check('E-20 #15 while typing a note, Escape only leaves the field (as before): the box stays selected', afterNote.selected === 'ca5b3c' && !afterNote.focusInNote, JSON.stringify(afterNote));
  await page.keyboard.press('c'); await wait(500);
  // a file on the table: the dialog takes the Escape
  const exportFile = path.join(OUT, 'e_tmp_export.json');
  fs.writeFileSync(exportFile, JSON.stringify({ format: 'ai-detection-viewer/review@3', exportedAt: new Date().toISOString(), dataset: 'nuscenes', practice: false, scenes: [], summary: {}, reviews: [] }));
  await s.chooseFile(exportFile);
  const dlgOpen = (await s.dialog()) !== null;
  await page.keyboard.press('Escape'); await wait(500);
  check('E-21 #15 with the import dialog open, Escape closes the dialog and the box stays selected', dlgOpen && (await s.dialog()) === null && (await s.selectedId() || '').startsWith('ca5b3c'));
  fs.unlinkSync(exportFile);
  await page.locator('section[aria-label="Frames"] button', { hasText: /Follow/ }).click(); await wait(900);
  await page.keyboard.press('Escape'); await wait(700);
  check('E-22 #15 with Follow on, Escape deselects and nothing breaks', (await s.selectedId()) === null && s.errors.length === 0);
  await page.locator('section[aria-label="Frames"] button', { hasText: /Follow/ }).click(); await wait(500);

  // Evaluate
  await s.mode('Evaluate'); await wait(1500);
  await s.frame(5); await wait(1200);
  await s.rows().nth(4).click(); await wait(600);
  const evSel = await page.evaluate(() => !!document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]'));
  await page.locator('header button', { hasText: /^Report$/ }).click(); await wait(1200);
  await page.keyboard.press('Escape'); await wait(700);
  const afterReport = await page.evaluate(() => ({ report: /Evaluation report/.test(document.body.innerText), row: !!document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]') }));
  check('E-23 #15 Evaluate: with the report open, Escape closes the report and the result stays selected', evSel && !afterReport.report && afterReport.row, JSON.stringify(afterReport));
  await page.keyboard.press('Escape'); await wait(500);
  check('E-24 #15 Evaluate: the next Escape drops the selection ("No result selected"); the hint is there too', !(await page.evaluate(() => !!document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]'))) && /No result selected/.test(await s.text(SEL.details, 200)) && (await hint()) === 'Esc · deselect');

  // ================================================================== #10 the sample check
  await s.rows().nth(4).click(); await wait(600);
  const originSel = await page.evaluate(() => { const li = document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]'); return li ? li.innerText.replace(/\s+/g, ' ').trim() : null; });
  const origin = { scene: await sceneName(), frame: await frameNo() };
  await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
  const exit = page.getByRole('button', { name: 'Exit sample check', exact: true });
  const barInfo = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Exit sample check/.test(x.innerText.trim())); return { text: b.innerText.replace(/\s+/g, ' ').trim(), kbd: !!b.querySelector('kbd'), height: Math.round(b.getBoundingClientRect().height) }; });
  check('E-25 #10 the exit button reads "Exit sample check Esc" (its name for assistive tech is still "Exit sample check")', barInfo.text === 'Exit sample check Esc' && barInfo.kbd && (await exit.count()) === 1, JSON.stringify(barInfo));
  check('E-26 the sample check: no "Esc · deselect" hint (Escape leaves here), and the 3D legend does not promise "select a box for why"', (await hint()) === null && /not scored(?! ·)/.test(await s.text(SEL.view3d, 200)), `${await hint()} · ${(await s.text(SEL.view3d, 200)).slice(0, 90)}`);
  for (const k of ['a', 'r']) { await wait(900); await page.keyboard.press(k); await wait(700); }
  const away = { scene: await sceneName(), frame: await frameNo() };
  await s.shot('e05_sample_check');
  // a press that closes the menu does not leave
  await page.locator('button', { hasText: /^Export/ }).last().click(); await wait(400);
  const sm = await menuOpen();
  await page.keyboard.press('Escape'); await wait(500);
  check('E-27 #10 with the sample menu open, Escape closes the menu — the sample check stays', sm && !(await menuOpen()) && (await inSample()));
  await page.keyboard.press('Escape'); await wait(2800);
  const back = { scene: await sceneName(), frame: await frameNo(), sample: await inSample() };
  const backSel = await page.evaluate(() => { const li = document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]'); return li ? li.innerText.replace(/\s+/g, ' ').trim() : null; });
  check(`E-28 #10 Escape leaves the sample check — and returns to where it was entered (${origin.scene} frame ${origin.frame}), not to the last sample (${away.scene} frame ${away.frame})`, !back.sample && back.scene === origin.scene && back.frame === origin.frame && (away.scene !== origin.scene || away.frame !== origin.frame), JSON.stringify(back));
  check('E-29 #10 … with the result that was selected there selected again', originSel !== null && backSel === originSel, `${originSel} → ${backSel}`);
  check('E-30 #10 the two verdicts given in between are kept', (await storedReviews())['false-alarm-sample'] === 2 || Object.values(await storedReviews()).includes(2), JSON.stringify(await storedReviews()));
  await s.shot('e06_back_after_escape');
  // the button does the same; entering from the report counts as entering from that screen
  await page.keyboard.press('Escape'); await wait(400);
  await s.frame(9); await wait(1200);
  await page.locator('header button', { hasText: /^Report$/ }).click(); await wait(1200);
  await page.locator('button', { hasText: /sample.*→/i }).click(); await wait(4000);
  await wait(900); await page.keyboard.press('j'); await wait(1500); await page.keyboard.press('j'); await wait(1500);
  await exit.click(); await wait(2800);
  const back2 = { scene: await sceneName(), frame: await frameNo(), sample: await inSample(), selected: await page.evaluate(() => !!document.querySelector('section[aria-label="Objects"] li[class*="ring-sky"]')) };
  check('E-31 #10 entered from the report on frame 9, left with the button: back on scene-0916 frame 9, nothing selected (nothing was)', !back2.sample && back2.scene === 'scene-0916' && back2.frame === 9 && !back2.selected, JSON.stringify(back2));
  // leaving by switching the mode stays where the reviewer went (a deliberate move)
  await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
  const there = await sceneName();
  await s.mode('Review'); await wait(2000);
  check('E-32 #10 leaving through the mode switch (a deliberate move) stays on the sample\'s scene, as before', (await sceneName()) === there && !(await inSample()), `${there} → ${await sceneName()}`);

  // Explore
  await s.mode('Explore'); await wait(1500);
  await page.locator(canvas).click({ position: { x: 420, y: 250 } }).catch(() => undefined); await wait(500);
  await page.locator('button', { hasText: /^\+ condition$/ }).click(); await wait(400);
  await page.keyboard.press('Escape'); await wait(400);
  check('E-33 #15 Explore: Escape closes the condition form; the hint reads "Esc · deselect"; no page error in the whole run', !(await page.evaluate(() => !!document.querySelector('[role="dialog"][aria-label="Add a condition"]'))) && (await hint()) === 'Esc · deselect' && s.errors.length === 0, JSON.stringify(s.errors.slice(0, 2)));
  await s.context.close();

  // ================================================================== the editor's 3D view; narrow windows
  for (const [w, h] of [[1536, 700], [1024, 768]]) {
    const n = await open(browser, { width: w, height: h });
    await n.load();
    await n.practiceBtn().click(); await n.wait(4500);
    await n.rows().first().click(); await n.wait(700);
    await n.page.keyboard.press('e'); await n.wait(1500);
    await n.page.keyboard.press('ArrowUp'); await n.wait(1200);
    await n.page.keyboard.press('v'); await n.wait(1500);
    const ed = await n.page.evaluate(() => ({ reset: !!document.querySelector('[data-part="reset-view"]'), hint: !!document.querySelector('[data-part="esc-hint"]'), canvas: !!document.querySelector('section[aria-label="3D view"] canvas') }));
    await n.page.keyboard.press('Escape'); await n.wait(1200);
    const m = await n.page.evaluate(() => {
      const v = document.querySelector('section[aria-label="3D view"]'); const btn = v.querySelector('[data-part="reset-view"]'); const r = btn.getBoundingClientRect();
      const label = [...v.querySelectorAll('span, div')].find((x) => /^LIDAR/.test(x.innerText.trim()) && x.children.length === 0) || [...v.querySelectorAll('span, div')].find((x) => /^LIDAR/.test(x.innerText.trim()));
      const lr = label.getBoundingClientRect(); const hintBox = v.querySelector('[data-part="esc-hint"]').parentElement.parentElement.getBoundingClientRect(); const vr = v.getBoundingClientRect();
      const bar = document.querySelector('header');
      return { label: label.innerText.trim(), labelRight: Math.round(lr.right), buttonLeft: Math.round(r.left), gap: Math.round(r.left - lr.right), buttonInside: r.right <= vr.right && r.top >= vr.top, buttonHeight: Math.round(r.height), hintInside: hintBox.bottom <= vr.bottom && hintBox.right <= vr.right, hintLines: v.querySelector('[data-part="esc-hint"]').parentElement.children.length, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });
    check(`E-3${w === 1536 ? 4 : 5} ${w}px, practice set with an edited box (the longest name tag): while editing the 3D view offers no "Reset view" and no Esc hint; afterwards the button does not touch the tag (${m.gap} px apart) and the hint box (4 lines) is inside the view`, ed.canvas && !ed.reset && !ed.hint && m.gap >= 6 && m.buttonInside && m.buttonHeight <= 26 && m.hintInside && m.hintLines === 4 && !m.sideways, JSON.stringify({ ed, m }));
    await n.shot(`e07_practice_${w}`);
    await n.practiceBtn().click(); await n.wait(4500);
    await n.mode('Evaluate'); await n.wait(1500);
    await n.page.locator('button[aria-label="Sample check"]').click(); await n.wait(4000);
    const bar = await n.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Exit sample check/.test(x.innerText.trim())); const row = b.closest('div').parentElement; const r = b.getBoundingClientRect(); return { inside: r.right <= innerWidth, height: Math.round(r.height), rowHeight: Math.round(row.getBoundingClientRect().height), sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth }; });
    check(`E-3${w === 1536 ? 6 : 7} ${w}px: the sample bar with "Exit sample check Esc" is one line inside the window`, bar.inside && bar.height <= 26 && bar.rowHeight <= 44 && !bar.sideways, JSON.stringify(bar));
    await n.shot(`e08_sample_bar_${w}`);
    await n.context.close();
  }

  await browser.close();
  process.exit(finish('e') ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
