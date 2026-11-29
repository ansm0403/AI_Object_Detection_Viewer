// F9 step C: the same path in the top-view editor; it follows the box while it is edited.
//   usage: node c.js <repoRoot> <outDir>
const { check, note, finish, launch, open, INIT, bind, fullId, expectedPoints, distance } = require('./lib9');
const SCENE = 'scene-0916';
const BUS = fullId(SCENE, '8a26f7');
const FRAME = 12;

/** What the top view holds of the path (its own units: metres, [render X, render Z]). */
const READ_BEV = () => {
  const svg = document.querySelector('svg[aria-label="Top view of the frame"]');
  if (!svg) return null;
  const root = svg.parentElement; const host = root.getBoundingClientRect();
  const clean = (el) => (el ? (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim() : null);
  const inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= host.left - 0.5 && r.right <= host.right + 0.5 && r.top >= host.top - 0.5 && r.bottom <= host.bottom + 0.5; };
  const g = svg.querySelector('[data-part="path"]');
  const parse = (d) => ((d || '').match(/M[^M]+/g) || []).map((part) => part.slice(1).split('L').map((p) => p.trim().split(/\s+/).map(Number)));
  const box = svg.querySelector('[data-part="box"]');
  const corners = box ? box.getAttribute('points').trim().split(/\s+/).map((p) => p.split(',').map(Number)) : null;
  const legend = root.querySelector('[data-part="path-legend"]');
  const noteEl = root.querySelector('[data-part="path-note"]');
  const wholeLegend = root.querySelector('[data-part="legend"]');
  const target = svg.querySelector('[data-part="target"]');
  return {
    path: g ? {
      behind: parse(g.querySelector('[data-part="path-behind"]').getAttribute('d')),
      ahead: parse(g.querySelector('[data-part="path-ahead"]').getAttribute('d')),
      dots: [...g.querySelectorAll('[data-part="path-dot"]')].map((c) => ({ p: [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))], time: c.getAttribute('data-time'), radiusPx: c.getBoundingClientRect().width / 2 })),
      pointerEvents: g.getAttribute('pointer-events'),
      underTheBox: !!target && !!(g.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING),
    } : null,
    boxCentre: corners ? [corners.reduce((a, c) => a + c[0], 0) / 4, corners.reduce((a, c) => a + c[1], 0) / 4] : null,
    boxScreen: box ? (() => { const r = box.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })() : null,
    legend: legend ? { lines: [...legend.children].map(clean), inside: inside(legend), cut: [...legend.children].some((c) => c.scrollWidth > c.clientWidth + 1) } : null,
    note: noteEl ? { text: clean(noteEl), inside: inside(noteEl) } : null,
    legendInside: wholeLegend ? inside(wholeLegend) : null,
    editorWidth: Math.round(host.width),
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The top view's path against the file: positions, and which part is behind / ahead. */
const compareBev = (got, expected, current) => {
  if (!got || !got.path) return { ok: false, why: 'no path in the top view' };
  const bev = expected.map((x) => ({ frame: x.frame, p: [x.p[0], x.p[2]] }));
  const dots = bev.filter((x) => x.frame !== current);
  const segments = []; for (let i = 1; i < bev.length; i += 1) if (bev[i].frame === bev[i - 1].frame + 1) segments.push([bev[i - 1], bev[i]]);
  const behind = segments.filter(([, b]) => b.frame <= current); const ahead = segments.filter(([, b]) => b.frame > current);
  if (got.path.dots.length !== dots.length || got.path.behind.length !== behind.length || got.path.ahead.length !== ahead.length) return { ok: false, why: `dots ${got.path.dots.length}/${dots.length}, behind ${got.path.behind.length}/${behind.length}, ahead ${got.path.ahead.length}/${ahead.length}` };
  let worst = 0;
  dots.forEach((x, i) => { worst = Math.max(worst, d2(x.p, got.path.dots[i].p)); });
  behind.forEach(([a, b], i) => { worst = Math.max(worst, d2(a.p, got.path.behind[i][0]), d2(b.p, got.path.behind[i][1])); });
  ahead.forEach(([a, b], i) => { worst = Math.max(worst, d2(a.p, got.path.ahead[i][0]), d2(b.p, got.path.ahead[i][1])); });
  const timesRight = dots.every((x, i) => got.path.dots[i].time === (x.frame < current ? 'past' : 'future'));
  return { ok: worst < 2e-3 && timesRight, worst: Number(worst.toExponential(2)), dots: dots.length, behind: behind.length, ahead: ahead.length, timesRight };
};
/** Where the path has the box of the frame on screen: the end of the part behind = the start of the part ahead. */
const joint = (got) => {
  const a = got.path.behind.length ? got.path.behind[got.path.behind.length - 1][1] : null;
  const b = got.path.ahead.length ? got.path.ahead[0][0] : null;
  return { at: a || b, joined: !a || !b || d2(a, b) < 1e-9 };
};

(async () => {
  const browser = await launch();

  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    const bev = () => s.page.evaluate(READ_BEV);
    await s.load();
    await s.frame(FRAME); await s.wait(2500);
    await s.row('8a26f7').click(); await s.wait(1000);
    await s.page.keyboard.press('e'); await s.wait(2500);
    let b = await bev();
    check('C-01 · the editor with the switch off: no path, no path legend — the top view is what it was before F9', b && b.path === null && b.legend === null && b.note === null, JSON.stringify({ path: b && b.path, legend: b && b.legend }));
    await s.parkMouse(); await s.shot('C0_editor_switch_off');

    // the switch is in the timeline, which stays on screen while editing
    await s.pathSwitch().click(); await s.wait(700);
    b = await bev();
    const expected = expectedPoints(SCENE, BUS, FRAME);
    let cmp = compareBev(b, expected, FRAME);
    check('C-02 · switch on: the path of the box being edited appears in the top view — 40 dots, 11 steps behind, 29 ahead', cmp.ok && cmp.dots === 40 && cmp.behind === 11 && cmp.ahead === 29, JSON.stringify(cmp));
    check('C-03 · every dot and line end is where the file puts the box, seen from above in frame 12', cmp.ok, `largest difference ${cmp.worst} m`);
    check('C-04 · the path is drawn under the box and its handles, and takes no pointer events', b.path.underTheBox && b.path.pointerEvents === 'none', JSON.stringify({ under: b.path.underTheBox, pe: b.path.pointerEvents }));
    check('C-05 · the editor\'s legend says the two things apart: dots = box positions, line = not measured', b.legend && JSON.stringify(b.legend.lines) === JSON.stringify(['● box position in each frame (~0.5 s apart)', '— straight line between frames — not measured']) && b.legend.inside && !b.legend.cut && b.legendInside, JSON.stringify(b.legend));
    check('C-06 · a dot is 2.5 px in radius on screen', b.path.dots.every((dot) => Math.abs(dot.radiusPx - 2.5) < 0.3), b.path.dots[0].radiusPx.toFixed(2));
    await s.parkMouse(); await s.shot('C1_editor_path');

    // zoom out: the dots keep their size, the path keeps its place on the map
    const svg = await s.page.locator('svg[aria-label="Top view of the frame"]').boundingBox();
    await s.page.mouse.move(svg.x + svg.width / 2, svg.y + svg.height / 2);
    await s.page.mouse.wheel(0, 500); await s.wait(700);
    b = await bev(); cmp = compareBev(b, expected, FRAME);
    check('C-07 · zoomed out: the dots are still 2.5 px, the path is still where the file says', cmp.ok && b.path.dots.every((dot) => Math.abs(dot.radiusPx - 2.5) < 0.3), `radius ${b.path.dots[0].radiusPx.toFixed(2)} px, largest difference ${cmp.worst} m`);
    await s.parkMouse(); await s.shot('C2_editor_path_zoomed_out');

    // drag the box: the path bends with it, while the drag is still held
    const before = await bev();
    const j0 = joint(before);
    check('C-08 · the path passes through the box: its two parts meet at one point', j0.joined && d2(j0.at, before.boxCentre) < 0.3, `joint ${j0.at.map((n) => n.toFixed(2))}, box centre ${before.boxCentre.map((n) => n.toFixed(2))}`);
    await s.page.mouse.move(before.boxScreen[0], before.boxScreen[1]);
    await s.page.mouse.down();
    for (let i = 1; i <= 6; i += 1) { await s.page.mouse.move(before.boxScreen[0] + i * 10, before.boxScreen[1] + i * 6); await s.wait(40); }
    await s.wait(300);
    const held = await bev();
    const j1 = joint(held);
    const boxMoved = [held.boxCentre[0] - before.boxCentre[0], held.boxCentre[1] - before.boxCentre[1]];
    const jointMoved = [j1.at[0] - j0.at[0], j1.at[1] - j0.at[1]];
    check('C-09 · a drag that starts ON the path (the middle of the box) grabs the box: the box moves', Math.hypot(boxMoved[0], boxMoved[1]) > 1, `box moved ${Math.hypot(boxMoved[0], boxMoved[1]).toFixed(2)} m`);
    check('C-10 · while the mouse is still down, the path has moved with the box: its point of this frame moved by the same amount', j1.joined && d2(boxMoved, jointMoved) < 0.02, `box ${boxMoved.map((n) => n.toFixed(3))}, path ${jointMoved.map((n) => n.toFixed(3))}`);
    check('C-11 · … and only that point: the 40 dots of the other frames did not move', held.path.dots.length === 40 && held.path.dots.every((dot, i) => d2(dot.p, before.path.dots[i].p) < 1e-9));
    await s.page.screenshot({ path: require('path').join(require('./lib9').OUT, 'C3_dragging_path_bends.jpg'), type: 'jpeg', quality: 86 });
    await s.page.mouse.up(); await s.wait(900);
    const dropped = await bev(); const j2 = joint(dropped);
    check('C-12 · released: the edit is stored and the path stays through the edited position', d2(j2.at, j1.at) < 1e-6 && /moved/.test(await s.text('section[aria-label="Details"]', 900)), `joint ${j2.at.map((n) => n.toFixed(2))}`);

    // split view: the 3D view shows the same path, through the same edited position
    await s.page.keyboard.press('v'); await s.wait(2500);
    const split = await bev(); const scene3d = await s.readPath(); const j3 = joint(split);
    const line = scene3d.line ? scene3d.line.positions : [];
    const joint3d = line.length ? [line[10 * 6 + 3], line[10 * 6 + 5]] : null; // end of the 11th step: (x, z)
    check('C-13 · V (split view): the top view and the 3D view both draw the path, through the same edited point', !!split.path && !!joint3d && d2(joint3d, j3.at) < 2e-3 && scene3d.objects === 2, joint3d ? `3D (${joint3d.map((n) => n.toFixed(3))}) vs top view (${j3.at.map((n) => n.toFixed(3))})` : 'no 3D path');
    await s.parkMouse(); await s.shot('C4_split_view_edited');

    // undo: back to the dataset's position
    await s.page.keyboard.press('Control+z'); await s.wait(900);
    b = await bev(); cmp = compareBev(b, expected, FRAME);
    check('C-14 · Ctrl+Z: the box is back, and the path is the file\'s again', cmp.ok, `largest difference ${cmp.worst} m`);

    // arrow keys
    const j4 = joint(b);
    await s.page.keyboard.press('ArrowUp'); await s.wait(700);
    const nudged = await bev(); const j5 = joint(nudged);
    check('C-15 · ArrowUp (5 cm): the path\'s point of this frame moves 5 cm with the box', Math.abs(d2(j5.at, j4.at) - 0.05) < 0.002, `${(d2(j5.at, j4.at) * 100).toFixed(2)} cm`);
    await s.page.keyboard.press('Control+z'); await s.wait(800);

    // typing a number previews after 0.2 s — the path follows the preview too
    const upDown = s.page.locator('section[aria-label="Details"] input').last();
    const j6 = joint(await bev());
    const heading = s.page.locator('section[aria-label="Details"] input').nth(3);
    void upDown; void heading;
    const length = s.page.locator('section[aria-label="Details"] input').first();
    const lengthBefore = await length.inputValue();
    await length.click(); await length.fill('14'); await s.wait(700);
    const typed = await bev();
    check('C-16 · a number being typed (Length → 14, not yet entered): the box previews it and the path still passes through the box', typed.path !== null && joint(typed).joined && d2(joint(typed).at, j6.at) < 0.3, `joint moved ${d2(joint(typed).at, j6.at).toFixed(3)} m (a longer box keeps its centre)`);
    await length.fill(lengthBefore); await s.page.keyboard.press('Enter'); await s.wait(600);
    await s.page.locator('svg[aria-label="Top view of the frame"]').click({ position: { x: 20, y: 60 } }); await s.wait(400);

    // another frame while the editor is open
    await s.frame(20); await s.wait(2500);
    b = await bev(); cmp = compareBev(b, expectedPoints(SCENE, BUS, 20), 20);
    check('C-17 · another frame while the editor is open (20): the path is that frame\'s — 19 steps behind, 21 ahead', cmp.ok && cmp.behind === 19 && cmp.ahead === 21, JSON.stringify(cmp));
    await s.frame(FRAME); await s.wait(2500);

    // switch off and on inside the editor
    await s.pathSwitch().click(); await s.wait(600);
    b = await bev();
    check('C-18 · switch off inside the editor: path and legend lines are gone from the top view and from the 3D view', b.path === null && b.legend === null && (await s.readPath()).objects === 0, JSON.stringify({ path: b.path, legend: b.legend }));
    await s.pathSwitch().click(); await s.wait(600);

    // leave the editor
    await s.page.keyboard.press('Escape'); await s.wait(1500);
    const out = await s.readPath();
    const cmp3 = s.compare(out, expected, FRAME);
    check('C-19 · Esc (Done): back on the review screen, the 3D view still draws the bus\'s path, as the file has it', (await bev()) === null && cmp3.ok, `largest difference ${cmp3.worst} m`);
    check('C-20 · no page errors', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
    await s.context.close();
  }

  // ---- an object that is in one frame only ----
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    const bev = () => s.page.evaluate(READ_BEV);
    await s.load();
    await s.scene('scene-0061'); await s.frame(15); await s.wait(3500);
    await s.pathSwitch().click(); await s.wait(400);
    await s.row('2a80b2').click(); await s.wait(1200);
    const ui = await s.ui(); const scene = await s.readPath();
    check('C-30 · a car that is in ONE frame only (scene-0061, frame 15): nothing is drawn, and the 3D view says why', scene.objects === 0 && ui.legend === null && ui.note && ui.note.text === 'this box is in one frame only — no path' && ui.note.inside, JSON.stringify(ui.note));
    await s.page.keyboard.press('e'); await s.wait(2500);
    const b = await bev();
    check('C-31 · … and so does the editor\'s legend', b && b.path === null && b.legend === null && b.note && b.note.text === 'this box is in one frame only — no path' && b.note.inside, JSON.stringify(b && b.note));
    await s.parkMouse(); await s.shot('C5_one_frame_only');
    await s.context.close();
  }

  // ---- the narrowest width: focus view and split view ----
  for (const [w, h] of [[1024, 768], [1280, 720]]) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    const bev = () => s.page.evaluate(READ_BEV);
    await s.load();
    await s.frame(FRAME); await s.wait(2500);
    await s.pathSwitch().click(); await s.wait(400);
    await s.row('8a26f7').click(); await s.wait(1000);
    await s.page.keyboard.press('e'); await s.wait(2500);
    let b = await bev();
    check(`C-4${w === 1024 ? 0 : 2} · ${w}px, editor: the path legend is inside the editor, nothing cut, no sideways scroll`, b.path !== null && b.legend && b.legend.inside && !b.legend.cut && b.legendInside && !b.sideScroll, JSON.stringify({ editor: b.editorWidth, legend: b.legend }));
    await s.parkMouse(); await s.shot(`C6_editor_${w}`);
    await s.page.keyboard.press('v'); await s.wait(2500);
    b = await bev(); const ui = await s.ui();
    check(`C-4${w === 1024 ? 1 : 3} · ${w}px, split view: both legends are inside their views, nothing cut, no sideways scroll`, b.legend && b.legend.inside && !b.legend.cut && b.legendInside && ui.legend && ui.legend.inside && !ui.legend.cut && !b.sideScroll, JSON.stringify({ editor: b.editorWidth, view3d: ui.viewWidth, rows3d: ui.legend && ui.legend.rows }));
    await s.parkMouse(); await s.shot(`C7_split_${w}`);
    await s.context.close();
  }

  note('C · pictures', 'C0 … C7 in the output folder');
  const failed = finish('c');
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
