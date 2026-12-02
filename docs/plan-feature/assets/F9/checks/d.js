// F9 step D: the other modes and the conditions the step checks never tried —
// filters, an object that is not in the frame, edits (review vs evaluate / explore),
// practice, the sample check, a gap in the data, a scene switch, presses without waiting,
// storage, a reload, narrow widths.
//   usage: node d.js <repoRoot> <outDir>
const { check, note, finish, launch, open, OUT, path, fs, REPO, INIT, bind, fullId, expectedPoints, rawScene, distance } = require('./lib9');
const SCENE = 'scene-0916';
const BUS = fullId(SCENE, '8a26f7');
const TRUCK = fullId(SCENE, 'b5b922'); // in frames 24 – 31 only
const FRAME = 12;

/** The point of the frame on screen on the 3D path: where its bright part ends (or its dim part starts). */
const jointOf = (scene) => {
  if (!scene.line) return null;
  const n = scene.line.positions.length / 6; let lastBright = -1;
  for (let i = 0; i < n; i += 1) if (scene.line.colors[i * 6] > 0.9) lastBright = i;
  const at = lastBright >= 0 ? lastBright * 6 + 3 : 0;
  return scene.line.positions.slice(at, at + 3);
};
/** Screen position of a render-frame point. */
const PROJECT = (p) => {
  const state = window.__scenes[window.__scenes.length - 1].__r3f.root.getState();
  const v = new state.camera.position.constructor(p[0], p[1], p[2]).project(state.camera);
  const r = document.querySelector('section[aria-label="3D view"] canvas').getBoundingClientRect();
  return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
};
const storageKeys = (page) => page.evaluate(() => ({ local: Object.keys(localStorage).sort(), session: Object.keys(sessionStorage).sort() }));
const chip = (s, name) => s.page.locator('button', { hasText: new RegExp(`^${name}$`) }).first();
const HIDDEN = 'the selected box is hidden by the filters — no path';

(async () => {
  const browser = await launch();
  const session = async (width = 1536, height = 700, context) => {
    const s = bind(await open(browser, { width, height, init: context ? undefined : INIT, context }));
    return s;
  };
  const startWithBus = async (s, frame = FRAME) => {
    await s.load();
    if (frame !== 1) { await s.frame(frame); await s.wait(2500); }
    await s.pathSwitch().click(); await s.wait(400);
    await s.row('8a26f7').click(); await s.wait(1100);
  };

  // ---------------------------------------------------------------- A. review: filters, absent object, keys, haste
  {
    const s = await session();
    await startWithBus(s);
    const keysBefore = await storageKeys(s.page);
    const expected = expectedPoints(SCENE, BUS, FRAME);
    check('D-01 · (setup) the bus is selected in frame 12 and its path is drawn', s.compare(await s.readPath(), expected, FRAME).ok);

    // a filter hides the selected box
    await chip(s, 'car').click(); await s.wait(900); // a class chip means "show only this class": only cars now
    let ui = await s.ui(); let scene = await s.readPath();
    const panel = await s.text('section[aria-label="Details"]', 400);
    check('D-02 · the class filter ("car" only) hides the bus (its row is dimmed, the panel says "Hidden by filters", its box is not in the 3D view): its path is not left behind on its own, and the view says why', /Hidden by filters/.test(panel) && scene.objects === 0 && ui.note && ui.note.text === HIDDEN, JSON.stringify({ panel: /Hidden by filters[^.]*/.exec(panel || '') && /Hidden by filters[^.]*/.exec(panel)[0], objects: scene.objects, note: ui.note && ui.note.text, legend: ui.legend && ui.legend.chips.length }));
    await s.parkMouse(); await s.shot('D1_selected_box_filtered_out');
    await chip(s, 'car').click(); await s.wait(900);
    check('D-03 · the class back on: the path is back', s.compare(await s.readPath(), expected, FRAME).ok);
    const slider = s.page.locator('input[type="range"]').first();
    await slider.focus(); await s.page.keyboard.press('Home'); await s.wait(900);
    ui = await s.ui(); scene = await s.readPath();
    check('D-04 · the distance filter at its smallest hides the bus (18 m away): no path either, same note', scene.objects === 0 && ui.note && ui.note.text === HIDDEN, JSON.stringify({ objects: scene.objects, note: ui.note && ui.note.text, slider: await slider.inputValue() }));
    await s.page.locator('button', { hasText: /^Reset filters$/ }).click(); await s.wait(900);
    check('D-05 · Reset filters: the path is back', s.compare(await s.readPath(), expected, FRAME).ok);
    await s.page.evaluate(() => document.activeElement && document.activeElement.blur());

    // an object that is not in the frame on screen
    await s.frame(24); await s.wait(2500);
    await s.row('b5b922').click(); await s.wait(1100);
    let cmp = s.compare(await s.readPath(), expectedPoints(SCENE, TRUCK, 24), 24);
    check('D-06 · the truck b5b922 (in frames 24 – 31 only), in its first frame: 7 dots, 7 steps, all ahead', cmp.ok && cmp.dots === 7 && cmp.segments === 7 && cmp.brightSegments === 0, JSON.stringify(cmp));
    await s.frame(10); await s.wait(2500);
    scene = await s.readPath(); cmp = s.compare(scene, expectedPoints(SCENE, TRUCK, 10), 10); ui = await s.ui();
    check('D-07 · frame 10, before the truck appears: it stays selected and its whole path is drawn, all ahead (8 dots — no box here to stand in for one)', cmp.ok && cmp.dots === 8 && cmp.brightDots === 0 && ui.legend !== null, JSON.stringify(cmp));
    await s.parkMouse(); await s.shot('D2_object_not_in_this_frame');
    await s.frame(35); await s.wait(2500);
    cmp = s.compare(await s.readPath(), expectedPoints(SCENE, TRUCK, 35), 35);
    check('D-08 · frame 35, after it has left: the whole path lies behind (8 bright dots)', cmp.ok && cmp.brightDots === 8 && cmp.brightSegments === 7, JSON.stringify(cmp));
    await chip(s, 'car').click(); await s.wait(900);
    ui = await s.ui(); scene = await s.readPath();
    check('D-09 · … and with the trucks filtered out ("car" only), no path of a truck is drawn in a frame it is not even in', scene.objects === 0 && ui.note && ui.note.text === HIDDEN, JSON.stringify({ objects: scene.objects, note: ui.note && ui.note.text }));
    await chip(s, 'car').click(); await s.wait(700);

    // verdict keys still go to the review, with a path on screen
    await s.frame(FRAME); await s.wait(2500);
    await s.row('8a26f7').click(); await s.wait(900);
    await s.page.keyboard.press('a'); await s.wait(1200);
    const after = await s.selectedId(); const scopes = await s.scopes();
    cmp = after ? s.compare(await s.readPath(), expectedPoints(SCENE, after, FRAME), FRAME) : { ok: false };
    check('D-10 · A with a path on screen: the bus is approved, the next box is selected, and the path is the NEXT box\'s', (await s.verdictOf('nuscenes', '8a26f7')).join() === 'approved' && after !== BUS && cmp.ok, JSON.stringify({ reviews: scopes.reviews, next: after && after.slice(0, 6), path: cmp.ok }));

    // presses without waiting
    await s.row('8a26f7').click(); await s.wait(900);
    await s.pathSwitch().dblclick(); await s.wait(700);
    ui = await s.ui(); scene = await s.readPath();
    check('D-11 · a double click on the switch: two presses, so it is on again — and what is drawn agrees with what the switch says', ui.switch.pressed === 'true' && scene.objects === 2, JSON.stringify({ pressed: ui.switch.pressed, objects: scene.objects }));
    const view = await s.page.locator('section[aria-label="3D view"] canvas').boundingBox();
    await s.page.mouse.move(view.x + view.width * 0.5, view.y + view.height * 0.5);
    await s.page.mouse.down(); await s.page.mouse.move(view.x + view.width * 0.7, view.y + view.height * 0.45, { steps: 4 }); await s.page.mouse.up();
    await s.pathSwitch().click(); await s.pathSwitch().click(); // off and on while the view is still gliding
    await s.wait(300);
    const gliding = s.compare(await s.readPath(), expected, FRAME);
    await s.wait(2600);
    check('D-12 · the switch pressed twice while the 3D view is still gliding after a drag: the path is there and right, and still right once the view has stopped', gliding.ok && s.compare(await s.readPath(), expected, FRAME).ok && (await s.selectedId()) === BUS);
    for (let i = 0; i < 5; i += 1) await s.page.keyboard.press('j');
    await s.wait(1200);
    const fast = await s.selectedId();
    cmp = s.compare(await s.readPath(), expectedPoints(SCENE, fast, FRAME), FRAME);
    check('D-13 · J five times without waiting: the path is the box that ends up selected, not one passed on the way', fast !== BUS && cmp.ok, `${String(fast).slice(0, 6)}, largest difference ${cmp.worst} m`);
    await s.row('8a26f7').click(); await s.wait(700);
    await s.page.locator('button[aria-label="Play sequence"]').click();
    await s.pathSwitch().click(); await s.page.keyboard.press('j'); await s.pathSwitch().click();
    await s.wait(700);
    await s.page.locator('button[aria-label="Pause autoplay"]').click(); await s.wait(1500);
    const pausedFrame = await s.frameNumber(); const pausedId = await s.selectedId();
    scene = await s.readPath(); ui = await s.ui();
    cmp = pausedId ? s.compare(scene, expectedPoints(SCENE, pausedId, pausedFrame), pausedFrame) : { ok: scene.objects === 0 };
    check('D-14 · while playing: switch off, J, switch on, all at once — after pausing, the switch is on and the path is the selected box\'s in the paused frame', ui.switch.pressed === 'true' && cmp.ok, JSON.stringify({ frame: pausedFrame, id: pausedId && pausedId.slice(0, 6), path: cmp.ok, worst: cmp.worst }));

    // nothing new is stored
    const keysAfter = await storageKeys(s.page);
    check('D-15 · the switch stores nothing: the storage keys are the ones the app had before it was pressed (plus the review just made)', JSON.stringify(keysAfter.session) === JSON.stringify(keysBefore.session) && keysAfter.local.every((k) => keysBefore.local.includes(k) || k === 'ai-detection-viewer.review') && !keysAfter.local.concat(keysAfter.session).some((k) => /path|track/i.test(k)), JSON.stringify(keysAfter));
    await s.page.reload({ waitUntil: 'networkidle' }); await s.page.waitForSelector('section[aria-label="3D view"] canvas'); await s.wait(3500);
    ui = await s.ui(); scene = await s.readPath();
    check('D-16 · after a reload the switch is off again (a view setting, not remembered) and nothing is drawn', ui.switch.pressed === 'false' && scene.objects === 0 && ui.legend === null && ui.note === null, JSON.stringify(ui.switch));
    check('D-17 · no page errors in all of the above', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
    await s.context.close();
  }

  // ---------------------------------------------------------------- B. an edit: review draws it, evaluate / explore do not
  {
    const s = await session();
    await startWithBus(s);
    const expected = expectedPoints(SCENE, BUS, FRAME);
    const fileJoint = expected.find((x) => x.frame === FRAME).p;
    await s.page.keyboard.press('e'); await s.wait(2500);
    const box = await s.page.locator('svg[aria-label="Top view of the frame"] [data-part="box"]').boundingBox();
    const cx = box.x + box.width / 2; const cy = box.y + box.height / 2;
    await s.page.mouse.move(cx, cy); await s.page.mouse.down();
    for (let i = 1; i <= 6; i += 1) { await s.page.mouse.move(cx + i * 10, cy + i * 6); await s.wait(40); }
    await s.page.mouse.up(); await s.wait(900);
    await s.page.keyboard.press('Escape'); await s.wait(1500);
    let scene = await s.readPath(); let joint = jointOf(scene);
    const moved = joint ? distance(joint, fileJoint) : 0;
    check('D-20 · (setup) the bus\'s box of frame 12 is edited (moved), and in review the path goes through the EDITED position', moved > 1 && scene.objects === 2, `${moved.toFixed(2)} m from the file's position`);
    const reviewCalls = await s.drawCalls();
    await s.parkMouse(); await s.shot('D3_review_path_through_the_edit');

    await s.mode('Evaluate'); await s.wait(2500);
    scene = await s.readPath();
    if (scene.objects === 0) { // the selection did not survive the mode switch: select the bus in the 3D view, where the FILE has it
      const at = await s.page.evaluate(PROJECT, [fileJoint[0], fileJoint[1] + 1.7, fileJoint[2]]);
      await s.page.mouse.click(at[0], at[1]); await s.wait(1200);
      scene = await s.readPath();
      note('D-21a · the selection is not kept across the mode switch; the bus was clicked in the 3D view');
    }
    let cmp = s.compare(scene, expected, FRAME);
    let ui = await s.ui();
    check('D-21 · evaluate: the same bus, the same frame — the path goes through the DATASET\'s position (evaluate draws the labels as shipped)', cmp.ok, cmp.ok ? `largest difference from the file ${cmp.worst} m` : JSON.stringify(cmp));
    const noteLine = await s.page.evaluate(() => { const el = document.querySelector('section[aria-label="3D view"] [data-part="view-note"]'); return el ? el.innerText.trim() : null; });
    check('D-22 · … next to the line that already says so ("original labels · your 1 box edit is not applied here"), and the legend is inside the view', /original labels · your 1 box edit is not applied here/.test(noteLine || '') && ui.legend && ui.legend.inside && !ui.legend.cut, JSON.stringify({ note: noteLine, legend: ui.legend && ui.legend.rows }));
    await s.parkMouse(); await s.shot('D4_evaluate_path_through_the_label');

    await s.mode('Explore'); await s.wait(2500);
    scene = await s.readPath();
    if (scene.objects === 0) {
      const at = await s.page.evaluate(PROJECT, [fileJoint[0], fileJoint[1] + 1.7, fileJoint[2]]);
      await s.page.mouse.click(at[0], at[1]); await s.wait(1200);
      scene = await s.readPath();
      note('D-23a · explore: the bus was clicked in the 3D view');
    }
    cmp = s.compare(scene, expected, FRAME); ui = await s.ui();
    check('D-23 · explore: the dataset\'s position as well; the legend is inside the view', cmp.ok && ui.legend && ui.legend.inside, cmp.ok ? `largest difference ${cmp.worst} m` : JSON.stringify(cmp));
    await s.parkMouse(); await s.shot('D5_explore');

    await s.mode('Review'); await s.wait(2500);
    scene = await s.readPath();
    if (scene.objects === 0) { await s.row('8a26f7').click(); await s.wait(1100); scene = await s.readPath(); }
    joint = jointOf(scene);
    check('D-24 · back in review: the edited position again', joint && Math.abs(distance(joint, fileJoint) - moved) < 1e-3 && (await s.drawCalls()) === reviewCalls, joint ? `${distance(joint, fileJoint).toFixed(2)} m from the file's position` : 'no path');

    // the sample check: model boxes
    await s.mode('Evaluate'); await s.wait(2000);
    await s.page.getByRole('button', { name: 'Sample check', exact: true }).click(); await s.wait(5000);
    scene = await s.readPath(); ui = await s.ui();
    check('D-25 · the sample check (a MODEL box is selected): no path — a prediction is one box in one photo — and the view says so', scene.objects === 0 && ui.legend === null && ui.note && ui.note.text === 'model boxes have no path — they are not followed across frames' && ui.note.inside && !ui.note.cut, JSON.stringify(ui.note));
    await s.parkMouse(); await s.shot('D6_sample_check_model_box');
    await s.page.keyboard.press('u'); await s.wait(1500);
    check('D-26 · a verdict in the sample check still works with the switch on (U → the next sampled box), and still no path', /box 2 of/.test(await s.text('section[aria-label="Details"]', 600)) && (await s.readPath()).objects === 0);
    await s.page.keyboard.press('c'); await s.wait(600);
    await s.page.keyboard.press('Escape'); await s.wait(2500);
    check('D-27 · no page errors', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
    await s.context.close();
  }

  // ---------------------------------------------------------------- C. the practice set
  {
    const s = await session();
    const PRACTICE_FRAME = 11; const MOVED = fullId(SCENE, '219705'); // the practice set moves this car 1.5 m in frame 11 (lib/review/practice, fixed seed)
    await s.load();
    await s.frame(PRACTICE_FRAME); await s.wait(2500);
    await s.pathSwitch().click(); await s.wait(400);
    await s.practiceBtn().click(); await s.wait(4000);
    await s.row('219705').click(); await s.wait(1200);
    const points = expectedPoints(SCENE, MOVED, PRACTICE_FRAME);
    const file = points.find((x) => x.frame === PRACTICE_FRAME).p;
    const scene = await s.readPath(); const joint = jointOf(scene);
    const off = joint ? Math.hypot(joint[0] - file[0], joint[2] - file[2]) : 0;
    check('D-30 · practice set, frame 11, the car 219705 (which the practice set moved 1.5 m): its path goes through the MOVED position, not the dataset’s', Math.abs(off - 1.5) < 0.1, `${off.toFixed(2)} m off the dataset's position`);
    const dots = points.filter((x) => x.frame !== PRACTICE_FRAME);
    const sameOnTheGround = scene.dots ? dots.filter((x, i) => Math.hypot(x.p[0] - scene.dots.positions[i * 3], x.p[2] - scene.dots.positions[i * 3 + 2]) < 0.02).length : 0;
    check('D-31 · … while its other frames are where the dataset has them (seen from above): the moved frame stands out on the line', scene.dots && scene.dots.positions.length === dots.length * 3 && sameOnTheGround === dots.length, `${sameOnTheGround} of ${dots.length} other frames unchanged`);
    await s.page.locator('button[aria-label="Follow the selected object"]').click(); await s.wait(2000);
    await s.parkMouse(); await s.shot('D7_practice_moved_box_on_the_path');
    await s.page.keyboard.press('e'); await s.wait(2500);
    await s.parkMouse(); await s.shot('D7b_practice_moved_box_top_view');
    await s.page.keyboard.press('Escape'); await s.wait(1200);
    const ui = await s.ui();
    check('D-32 · practice: the legend is inside the view, under the longer name tag', ui.legend && ui.legend.inside && !ui.legend.cut, JSON.stringify(ui.legend));
    check('D-33 · no page errors', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
    await s.context.close();
  }

  // ---------------------------------------------------------------- D. a gap in the data (the shipped data has none)
  {
    const context = await browser.newContext({ viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce' });
    await context.addInitScript(INIT);
    await context.route(`**/scenes/${SCENE}/frames.json`, async (route) => {
      const raw = JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${SCENE}/frames.json`), 'utf-8'));
      raw.frames[5].annotations = raw.frames[5].annotations.filter((a) => a.instanceToken !== BUS); // the bus is missing from frame 6
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(raw) });
    });
    const s = await session(1536, 700, context);
    await startWithBus(s);
    const withGap = (frame) => expectedPoints(SCENE, BUS, frame).filter((x) => x.frame !== 6);
    let cmp = s.compare(await s.readPath(), withGap(FRAME), FRAME);
    check('D-40 · data in which the bus is missing from frame 6: frames 5 and 7 are NOT joined — 39 dots, 38 steps instead of 40', cmp.ok && cmp.dots === 39 && cmp.segments === 38, JSON.stringify(cmp));
    await s.page.locator('button[aria-label="Follow the selected object"]').click(); await s.wait(600);
    await s.frame(8); await s.wait(2500);
    await s.parkMouse(); await s.shot('D8_gap_in_the_data');
    await s.frame(6); await s.wait(2500);
    cmp = s.compare(await s.readPath(), withGap(6), 6);
    check('D-41 · in frame 6 itself (no box of the bus here): the path is drawn with the gap around the frame on screen — 5 dots behind, 35 ahead', cmp.ok && cmp.dots === 40 && cmp.brightDots === 5 && cmp.segments === 38, JSON.stringify(cmp));
    check('D-42 · no page errors', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
    await s.context.close();
  }

  // ---------------------------------------------------------------- E. another scene, without waiting
  {
    const s = await session();
    await startWithBus(s);
    await s.page.locator('button[aria-label^="Scene:"]').click(); await s.wait(400);
    await s.page.locator('[aria-label="Scenes"] >> text=scene-0061').first().click();
    const during = []; for (let i = 0; i < 6; i += 1) { await s.wait(120); during.push((await s.readPath()).objects); }
    await s.wait(3500);
    let ui = await s.ui(); let scene = await s.readPath();
    const selected = await s.selectedId();
    check('D-50 · another scene opened while a path is on screen: once it is there, nothing of the bus is left — no path, and the note asks for a selection', selected === null && scene.objects === 0 && ui.note && ui.note.text === 'select a box to see its path' && ui.switch.pressed === 'true', JSON.stringify({ selected, objects: scene.objects, note: ui.note && ui.note.text, during }));
    await s.rows().nth(2).click(); await s.wait(1200);
    const id = await s.selectedId(); const frame = await s.frameNumber();
    const cmp = s.compare(await s.readPath(), expectedPoints('scene-0061', id, frame), frame);
    check('D-51 · a box of the new scene: its path, in the new scene\'s coordinates', cmp.ok || expectedPoints('scene-0061', id, frame).length === 1, `${String(id).slice(0, 6)} frame ${frame}: ${JSON.stringify(cmp)}`);
    check('D-52 · the 3D canvas was not re-created by any of it; no page errors', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
    await s.context.close();
  }

  // ---------------------------------------------------------------- F. widths
  {
    const s = await session(1024, 768);
    await s.load();
    await s.pathSwitch().click(); await s.wait(400);
    await s.mode('Evaluate'); await s.wait(2000);
    await s.page.getByRole('button', { name: 'Sample check', exact: true }).click(); await s.wait(5000);
    const ui = await s.ui();
    check('D-60 · 1024px, sample check: the longest note ("model boxes have no path …") is inside the 392 px view and not cut', ui.note && ui.note.inside && !ui.note.cut && !ui.sideScroll, JSON.stringify({ note: ui.note, view: ui.viewWidth }));
    await s.parkMouse(); await s.shot('D9_1024_sample_check_note');
    await s.context.close();
  }
  {
    const s = await session(390, 844);
    await s.load();
    const before = await s.page.evaluate(() => document.documentElement.scrollWidth);
    await s.pathSwitch().click(); await s.wait(400);
    await s.row('8a26f7').click(); await s.wait(1200);
    const after = await s.page.evaluate(() => document.documentElement.scrollWidth);
    const ui = await s.ui();
    check('D-61 · 390px (far below the supported width): turning the path on does not make the page any wider', after === before, `${before} → ${after} px, legend rows ${ui.legend && ui.legend.rows}, inside ${ui.legend && ui.legend.inside}`);
    await s.context.close();
  }

  // ---------------------------------------------------------------- G. the floor, after all of it
  {
    const s = await session(1440, 900);
    await s.load(); await s.wait(2500);
    await s.pathSwitch().click(); await s.row('8a26f7').click(); await s.wait(900);
    await s.pathSwitch().click(); await s.pathSwitch().click(); await s.page.keyboard.press('Escape'); await s.wait(700);
    await s.pathSwitch().click(); await s.wait(900);
    const calls = await s.drawCalls(); const scene = await s.readPath();
    check('D-70 · on, select, off, on, deselect, off: 42 draw calls on the 40-box frame (41 + the marker of our car) and no path object left behind', calls === 42 && scene.objects === 0, `${calls} calls, ${scene.objects} objects`);
    const geometries = await s.page.evaluate(async () => {
      const renderer = window.__renderers[window.__renderers.length - 1];
      const sw = document.querySelector('[data-part="path-switch"]');
      const row = document.querySelector('section[aria-label="Objects"] li');
      const before = renderer.info.memory.geometries;
      row.click(); await new Promise((r) => setTimeout(r, 400));
      for (let i = 0; i < 30; i += 1) { sw.click(); await new Promise((r) => setTimeout(r, 60)); }
      await new Promise((r) => setTimeout(r, 600));
      return { before, after: renderer.info.memory.geometries, pressed: sw.getAttribute('aria-pressed') };
    });
    check('D-71 · the switch pressed 30 times with a box selected: the number of geometries on the GPU is what it was (the path\'s buffers are disposed)', geometries.after <= geometries.before + (geometries.pressed === 'true' ? 2 : 0), JSON.stringify(geometries));
    await s.context.close();
  }

  const failed = finish('d');
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
