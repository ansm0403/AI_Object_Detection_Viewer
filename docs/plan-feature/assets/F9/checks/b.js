// F9 step B: the path of the selected box in the 3D view, its switch and its legend.
//   usage: node b.js <repoRoot> <outDir>
const { check, note, finish, launch, open, OUT, path, INIT, bind, fullId, expectedPoints } = require('./lib9');
const SCENE = 'scene-0916';
const BUS = fullId(SCENE, '8a26f7');
const DIM = 0.36;

(async () => {
  const browser = await launch();

  // ---- 1. switched off, nothing has changed: the floor of the 3D view ----
  {
    const s = bind(await open(browser, { width: 1440, height: 900, init: INIT }));
    await s.load(); await s.wait(3000);
    const calls = await s.drawCalls(); const scene = await s.readPath(); const ui = await s.ui();
    check('B-01 · 1440×900, switch off: the 40-box frame draws in 42 calls (the floor before F9 was 41; +1 since the marker of our car, 2026-11-30)', calls === 42, String(calls));
    check('B-02 · switch off: the 3D scene holds no path object', scene.objects === 0, String(scene.objects));
    check('B-03 · the switch is there, off, with a name that says what it will do', ui.switch && ui.switch.pressed === 'false' && ui.switch.text === '⌇ Path' && ui.switch.label === 'Show the path of the selected box', JSON.stringify(ui.switch));
    check('B-04 · switch off: no legend and no note in the 3D view', ui.legend === null && ui.note === null, JSON.stringify([ui.legend, ui.note]));
    await s.context.close();
  }

  // ---- 2. the main walk, at the user's window size ----
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load(); await s.wait(3000);
    await s.mark();
    const floor = await s.drawCalls();
    check('B-05 · 1536×700, switch off: 43 calls (the floor before F9 was 42; +1 since the marker of our car)', floor === 43, String(floor));
    let ui = await s.ui();
    check('B-06 · the switch sits between Follow and First frame, all on one line', JSON.stringify(ui.rowButtons) === JSON.stringify(['▶ Play', '◎ Follow', '⌇ Path', '↺ First frame']) && ui.rowOneLine, JSON.stringify(ui.rowButtons));
    check('B-07 · its tooltip says the dots are box positions and the lines are not measured', /dots are box positions; the lines are not measured/.test(ui.switch.title), ui.switch.title);

    // on, nothing selected
    await s.pathSwitch().click(); await s.wait(600);
    ui = await s.ui(); let scene = await s.readPath(); let calls = await s.drawCalls();
    check('B-08 · click: the switch is on, and its name now says "Hide …"', ui.switch.pressed === 'true' && ui.switch.label === 'Hide the path of the selected box', JSON.stringify(ui.switch));
    check('B-09 · the click does not leave the keyboard focus on the switch (Space would switch it off again)', ui.switch.focused === false, String(ui.switch.focused));
    check('B-10 · on with nothing selected: the view says why nothing is drawn', ui.note && ui.note.text === 'select a box to see its path' && ui.note.inside && ui.legend === null, JSON.stringify(ui.note));
    check('B-11 · … and nothing IS drawn: no path object, still 43 calls', scene.objects === 0 && calls === 43, `${scene.objects} objects, ${calls} calls`);

    // select the bus in frame 1
    await s.row('8a26f7').click(); await s.wait(1200);
    ui = await s.ui(); scene = await s.readPath(); calls = await s.drawCalls();
    check('B-12 · select the bus: a line and dots appear — two objects, two more draw calls (45)', scene.objects === 2 && calls === 45, `${scene.objects} objects, ${calls} calls`);
    check('B-13 · the legend replaces the note: two chips, the dots and the line said apart', ui.note === null && ui.legend && JSON.stringify(ui.legend.chips) === JSON.stringify(['box position in each frame (~0.5 s apart)', 'straight line between frames — not measured']), JSON.stringify(ui.legend));
    check('B-14 · the legend is inside the 3D view, nothing cut, on one row at this width', ui.legend.inside && !ui.legend.cut && ui.legend.rows === 1, JSON.stringify(ui.legend));
    let cmp = s.compare(scene, expectedPoints(SCENE, BUS, 1), 1);
    check('B-15 · frame 1: 40 dots and 40 joined steps (the bus is in all 41 frames; the frame on screen gets no dot)', cmp.dots === 40 && cmp.segments === 40 && scene.dots.positions.length === 120 && scene.line.positions.length === 240, JSON.stringify(cmp));
    check('B-16 · every dot and every line end is where the file puts the box (bottom centre), seen from frame 1', cmp.ok, `largest difference ${cmp.worst} m`);
    check('B-17 · frame 1 is the first frame: the whole path lies ahead — all dim', cmp.brightDots === 0 && cmp.brightSegments === 0 && Math.abs(scene.dots.colors[0] - DIM) < 0.01, `${cmp.brightDots} bright dots, ${cmp.brightSegments} bright steps, colour ${scene.dots.colors[0].toFixed(3)}`);
    await s.parkMouse(); await s.shot('B1_frame1_bus_all_ahead');

    // frame 12
    await s.frame(12); await s.wait(2500);
    scene = await s.readPath(); calls = await s.drawCalls();
    cmp = s.compare(scene, expectedPoints(SCENE, BUS, 12), 12);
    check('B-18 · frame 12: the same 40 dots and 40 steps, now where they are seen from frame 12 (the car has moved)', cmp.ok && cmp.dots === 40, `largest difference ${cmp.worst} m`);
    check('B-19 · frame 12: 11 frames behind are bright, 29 ahead are dim — dots and steps alike', cmp.brightDots === 11 && cmp.brightSegments === 11 && cmp.dotsRight && cmp.segmentsRight, `${cmp.brightDots} bright dots, ${cmp.brightSegments} bright steps`);
    const base12 = calls - 2;
    await s.parkMouse(); await s.shot('B2_frame12_bus');

    // frame by frame: the bright part grows by one
    await s.frame(13); await s.wait(2000);
    scene = await s.readPath(); cmp = s.compare(scene, expectedPoints(SCENE, BUS, 13), 13);
    check('B-20 · one frame on (13): one more bright step (12)', cmp.ok && cmp.brightSegments === 12 && cmp.brightDots === 12, JSON.stringify(cmp));
    await s.frame(41); await s.wait(2500);
    scene = await s.readPath(); cmp = s.compare(scene, expectedPoints(SCENE, BUS, 41), 41);
    check('B-21 · the last frame (41): the whole path lies behind — all bright', cmp.ok && cmp.brightSegments === 40 && cmp.brightDots === 40, JSON.stringify(cmp));
    await s.frame(12); await s.wait(2500);

    // another box
    await s.page.keyboard.press('j'); await s.wait(1200);
    const other = await s.selectedId();
    scene = await s.readPath();
    const otherExpected = expectedPoints(SCENE, other, 12);
    cmp = s.compare(scene, otherExpected, 12);
    check('B-22 · J (next box in the list): the path is now that box\'s, not the bus\'s', other !== BUS && cmp.ok, `${String(other).slice(0, 6)}: ${otherExpected.length} frames, largest difference ${cmp.worst} m`);
    await s.row('8a26f7').click(); await s.wait(1200);

    // the other controls of this screen leave the path alone
    const before = JSON.stringify((await s.readPath()).dots.positions.map((n) => Math.round(n * 1000)));
    const same = async () => JSON.stringify((await s.readPath()).dots.positions.map((n) => Math.round(n * 1000))) === before;
    await s.page.locator('[data-part="reset-view"]').click(); await s.wait(1200);
    check('B-23 · Reset view: the path is untouched (only the camera moves)', await same());
    await s.page.locator('button[aria-label="Follow the selected object"]').click(); await s.wait(1500);
    check('B-24 · Follow on: the path is untouched', await same());
    await s.page.locator('button[aria-label="Switch to fixed camera"]').click(); await s.wait(1000);
    await s.page.locator('section[aria-label="Camera thumbnails"] button').nth(2).click(); await s.wait(1200);
    check('B-25 · another camera\'s photo: the bus is still selected and its path is untouched', (await s.selectedId()) === BUS && await same(), String(await s.selectedId()).slice(0, 6));
    await s.page.keyboard.press('z'); await s.wait(600); await s.page.keyboard.press('z'); await s.wait(600);
    check('B-26 · Z (photo zoom) twice: untouched', await same());

    // deselect
    await s.page.keyboard.press('Escape'); await s.wait(900);
    ui = await s.ui(); scene = await s.readPath(); calls = await s.drawCalls();
    check('B-27 · Esc (deselect): the path is gone, the note is back, the draw calls are the frame\'s own', (await s.selectedId()) === null && scene.objects === 0 && ui.note && ui.note.text === 'select a box to see its path' && calls === base12, `${scene.objects} objects, ${calls} calls (frame 12 without a path: ${base12})`);

    // a click in the 3D view selects a box → its path
    const view = await s.page.locator('section[aria-label="3D view"] canvas').boundingBox();
    let picked = null;
    for (let gy = 0.3; gy <= 0.8 && !picked; gy += 0.1) for (let gx = 0.2; gx <= 0.8 && !picked; gx += 0.075) {
      await s.page.mouse.click(view.x + view.width * gx, view.y + view.height * gy); await s.wait(350);
      picked = await s.selectedId();
    }
    await s.wait(700);
    scene = await s.readPath();
    cmp = picked ? s.compare(scene, expectedPoints(SCENE, picked, 12), 12) : { ok: false };
    check('B-28 · a click on a box in the 3D view selects it and draws ITS path (the path objects take no clicks)', !!picked && cmp.ok, picked ? `${picked.slice(0, 6)}, largest difference ${cmp.worst} m` : 'no box was hit');
    // … and a click on empty space still deselects, with the path on screen
    await s.page.mouse.click(view.x + 12, view.y + view.height - 12); await s.wait(700);
    check('B-29 · a click on empty space still deselects while a path is drawn', (await s.selectedId()) === null && (await s.readPath()).objects === 0, String(await s.selectedId()));

    // off
    await s.row('8a26f7').click(); await s.wait(1000);
    await s.pathSwitch().click(); await s.wait(700);
    ui = await s.ui(); scene = await s.readPath(); calls = await s.drawCalls();
    check('B-30 · switch off with the bus selected: path, legend and note are gone; the bus stays selected', ui.switch.pressed === 'false' && ui.legend === null && ui.note === null && scene.objects === 0 && (await s.selectedId()) === BUS, JSON.stringify({ pressed: ui.switch.pressed, objects: scene.objects }));
    check('B-31 · … and the draw calls are the frame\'s own again', calls === base12, `${calls} (frame 12 without a path: ${base12})`);
    await s.frame(1); await s.wait(2500);
    calls = await s.drawCalls();
    check('B-32 · back on frame 1 with the switch off: 43 calls, as before anything was pressed', calls === 43, String(calls));
    check('B-33 · the 3D canvas is the same element as at the start (never re-created)', await s.sameCanvas());
    check('B-34 · no page errors', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
    await s.context.close();
  }

  // ---- 3. the frame with the most boxes ----
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    await s.scene('scene-0061'); await s.frame(20); await s.wait(4000);
    const off = await s.drawCalls();
    await s.pathSwitch().click(); await s.wait(500);
    await s.rows().first().click(); await s.wait(1500);
    const id = await s.selectedId();
    const scene = await s.readPath(); const on = await s.drawCalls();
    const cmp = s.compare(scene, expectedPoints('scene-0061', id, 20), 20);
    check('B-35 · scene-0061 frame 20 (156 boxes): 159 calls off, 161 with a path (158 / 160 before the marker of our car)', off === 159 && on === 161, `${off} → ${on}`);
    check('B-36 · … and the path is right there too', cmp.ok, `${String(id).slice(0, 6)}: ${cmp.dots} dots, largest difference ${cmp.worst} m`);
    await s.parkMouse(); await s.shot('B6_scene0061_frame20');
    await s.context.close();
  }

  // ---- 4. the three widths ----
  for (const [w, h] of [[1536, 700], [1280, 720], [1024, 768]]) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load();
    await s.frame(12); await s.wait(2500);
    await s.pathSwitch().click(); await s.wait(500);
    let ui = await s.ui();
    check(`B-4${w === 1536 ? 0 : w === 1280 ? 3 : 6} · ${w}px, nothing selected: the note is inside the 3D view and not cut`, ui.note && ui.note.inside && !ui.note.cut, JSON.stringify(ui.note));
    await s.row('8a26f7').click(); await s.wait(1200);
    ui = await s.ui();
    const cut = await s.page.evaluate(() => [...document.querySelectorAll('section[aria-label="Frames"] *, section[aria-label="3D view"] *')].filter((el) => !el.classList.contains('sr-only') && el.children.length === 0 && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1).map((el) => (el.innerText || '').slice(0, 30)));
    check(`B-4${w === 1536 ? 1 : w === 1280 ? 4 : 7} · ${w}px: no sideways scroll, the buttons on one line, the legend inside the view (${w === 1024 ? 'two rows' : 'one row'})`, !ui.sideScroll && ui.rowOneLine && ui.legend.inside && !ui.legend.cut && ui.legend.rows === (w === 1024 ? 2 : 1), JSON.stringify({ rows: ui.legend.rows, view: ui.viewWidth, controls: ui.controlsWidth, switch: ui.switch.width }));
    check(`B-4${w === 1536 ? 2 : w === 1280 ? 5 : 8} · ${w}px: no text is cut in the timeline or the 3D view`, cut.length === 0, JSON.stringify(cut));
    await s.parkMouse(); await s.shot(`B4_width_${w}`);
    await s.context.close();
  }

  // ---- 5. during playback (for decision 14: pictures, and what the path does) ----
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    await s.frame(3); await s.wait(2500);
    await s.pathSwitch().click(); await s.wait(400);
    await s.row('8a26f7').click(); await s.wait(1200);
    const first = async () => (await s.readPath()).dots.positions.slice(0, 3).map((n) => Math.round(n * 100) / 100);
    await s.page.locator('button[aria-label="Play sequence"]').click();
    const seen = [];
    for (let i = 0; i < 8; i += 1) {
      await s.wait(125);
      seen.push({ frame: await s.frameNumber(), dot: JSON.stringify(await first()) });
      if (i === 1 || i === 2 || i === 3) await s.page.screenshot({ path: path.join(OUT, `B5_playing_${i}.jpg`), type: 'jpeg', quality: 86 });
    }
    await s.page.locator('button[aria-label="Pause autoplay"]').click(); await s.wait(1500);
    const perFrame = new Map(); for (const x of seen) { if (!perFrame.has(x.frame)) perFrame.set(x.frame, new Set()); perFrame.get(x.frame).add(x.dot); }
    check('B-50 · while playing, the path changes only when the frame changes (one position per frame — no in-between positions are drawn)', [...perFrame.values()].every((set) => set.size === 1) && perFrame.size >= 2, JSON.stringify([...perFrame.entries()].map(([f, set]) => [f, set.size])));
    const frame = await s.frameNumber();
    const cmp = s.compare(await s.readPath(), expectedPoints(SCENE, BUS, frame), frame);
    check('B-51 · paused again: the path is exactly the paused frame\'s', cmp.ok, `frame ${frame}, largest difference ${cmp.worst} m`);
    note('B-52 · pictures taken mid-playback for decision 14', 'B5_playing_1.jpg … B5_playing_3.jpg');
    check('B-53 · no page errors during playback', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
    await s.context.close();
  }

  // ---- 6. the hardest case for playback: a PARKED car while our car drives fast (scene-1077) ----
  {
    const PARKED = fullId('scene-1077', 'a91020');
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    await s.scene('scene-1077'); await s.frame(3); await s.wait(4000);
    await s.pathSwitch().click(); await s.wait(400);
    await s.row('a91020').click(); await s.wait(1200);
    const still = s.compare(await s.readPath(), expectedPoints('scene-1077', PARKED, 3), 3);
    check('B-60 · scene-1077 (the car drives up to 8 m per frame), a parked car: its path is right in frame 3', still.ok, `${still.dots} dots, largest difference ${still.worst} m`);
    await s.parkMouse(); await s.shot('B7_parked_paused_frame3');
    await s.page.locator('button[aria-label="Play sequence"]').click();
    for (let i = 0; i < 4; i += 1) { await s.wait(140); await s.page.screenshot({ path: path.join(OUT, `B7_parked_playing_${i}.jpg`), type: 'jpeg', quality: 86 }); }
    await s.page.locator('button[aria-label="Pause autoplay"]').click(); await s.wait(1500);
    const frame = await s.frameNumber();
    const after = s.compare(await s.readPath(), expectedPoints('scene-1077', PARKED, frame), frame);
    check('B-61 · paused again: the path of the parked car is that of the paused frame', after.ok, `frame ${frame}, largest difference ${after.worst} m`);
    note('B-62 · pictures of the parked car mid-playback for decision 14', 'B7_parked_playing_0.jpg … 3.jpg');
    await s.context.close();
  }

  const failed = finish('b');
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
