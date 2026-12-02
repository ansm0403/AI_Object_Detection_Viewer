// F11 step D — edge cases of the side / front views: conditions the step checks never tried.
// Production build on :3100, a fresh browser per group.
//   usage: node edge.js <repoRoot> <outDir>
const { launch, open, INIT, bind, check, finish, rawScene, SCENE, SEL } = require('./lib11');

const TRUCK = '7a770e';
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
const frames = rawScene(SCENE).frames;

const scopes = (s) => s.page.evaluate(() => {
  let v = null; try { v = JSON.parse(localStorage.getItem('ai-detection-viewer.box-edits')); } catch (e) { return null; }
  const e = (v && v.state && v.state.edits) || {};
  return Object.fromEntries(Object.entries(e).map(([k, m]) => [k, Object.keys(m).length]));
});
const total = async (s) => Object.values((await scopes(s)) || {}).reduce((a, b) => a + b, 0);

/** Hold the top edge of a view `up` px higher; `during` runs while the button is down. */
const hold = async (s, kind, up, during) => {
  const v = await s.view(kind);
  const x = (v.box.left + v.box.right) / 2 + 20;
  await s.page.mouse.move(x, v.box.top); await s.page.mouse.down();
  await s.page.mouse.move(x, v.box.top - up, { steps: 5 }); await s.wait(350);
  const mid = during ? await during() : null;
  await s.page.mouse.up(); await s.wait(600);
  return mid;
};

(async () => {
  const browser = await launch();

  // ---- keys pressed while a handle is held ------------------------------------------------------
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    await s.edit(TRUCK);
    const h0 = (await s.views()).fields.height;
    const mid = await hold(s, 'side', 20, async () => { await s.page.keyboard.press('v'); await s.wait(700); return s.views(); });
    let v = await s.views();
    check('E-01 V pressed while the top edge is held: the views are NOT switched (they would be re-created under the pointer) — the drag goes on and is stored once on release',
      mid.arrangement === 'column' && v.arrangement === 'column' && Number(v.fields.height) > Number(h0) && (await total(s)) === 1, { during: mid.arrangement, after: v.arrangement, height: v.fields.height });
    await s.page.keyboard.press('v'); await s.wait(2200);
    v = await s.views();
    check('E-02 … and V after the release switches as always (strip below, 3D view visible)', v.arrangement === 'strip' && v.view3dVisible === 'visible');
    const h1 = v.fields.height;
    await hold(s, 'front', 10);
    check('E-03 … where the next drag works: the editor is not stuck waiting for a release', Number((await s.views()).fields.height) > Number(h1) && (await total(s)) === 1);
    await s.page.keyboard.press('v'); await s.wait(2200);
    await s.page.locator('button[aria-label="Revert to label"]').click(); await s.wait(600);

    await hold(s, 'side', 25, async () => { await s.page.keyboard.press('Escape'); await s.wait(500); return null; });
    check('E-04 Esc pressed while the top edge is held: the editor closes and the half-made change is dropped — nothing is stored',
      (await s.views()).open === false && (await total(s)) === 0, await scopes(s));
    await s.page.keyboard.press('e'); await s.wait(2200);
    await hold(s, 'side', 10);
    check('E-05 … reopened, a drag works again', (await s.views()).open && (await total(s)) === 1);
    await s.page.locator('button[aria-label="Revert to label"]').click(); await s.wait(600);

    // a double click on an edge
    const side = await s.view('side');
    await s.page.mouse.dblclick((side.box.left + side.box.right) / 2 + 20, side.box.top); await s.wait(600);
    check('E-06 a double click on the top edge changes nothing and stores nothing', (await s.views()).fields.height === h0 && (await total(s)) === 0);

    // ---- a box too thin to tell its edges apart --------------------------------------------------
    await s.type('height', '0.1');
    v = await s.views();
    const hints = () => s.page.evaluate(() => [...document.querySelectorAll('[data-part="elevation-zoom-hint"]')].map((e) => e.innerText));
    check('E-07 a 0.10 m box: only the box can be grabbed, and both views say how to get the edges back ("Zoom in for the edges") without any text cut or overlapping',
      v.views.every((x) => x.handles.join() === 'lift' && x.cut.length === 0 && !x.textsOverlap && x.textOutside.length === 0) && (await hints()).join('|') === 'Zoom in for the edges|Zoom in for the edges', await hints());
    await s.shot('E_thin_box_hint');
    const view = await s.view('side');
    await s.page.mouse.move((view.box.left + view.box.right) / 2, view.box.top);
    for (let i = 0; i < 14; i += 1) { await s.page.mouse.wheel(0, -120); await s.wait(40); }
    await s.wait(400);
    const zoomed = await s.view('side');
    check('E-08 … zoomed in, the side view offers its edges again and the hint is gone there (the front view, not zoomed, keeps it)',
      zoomed.handles.slice().sort().join() === 'bottom,lift,top' && (await hints()).length === 1, { handles: zoomed.handles, hints: await hints() });
    await s.page.keyboard.press('Control+z'); await s.wait(600);

    // ---- playing: locked ----------------------------------------------------------------------------
    await s.page.keyboard.press('Escape'); await s.wait(500);
    await s.edit(TRUCK);
    await s.page.locator(`${SEL.frames} button`, { hasText: /^\s*▶?\s*Play/ }).first().click(); await s.wait(250);
    const locked = await s.views();
    await s.page.locator(`${SEL.frames} button`, { hasText: /Pause/ }).first().click(); await s.wait(900);
    const paused = await s.views();
    check('E-09 Play pressed with the editor open: both views are locked while it plays (the handles do not react) and free again after Pause',
      locked.views.length === 2 && locked.views.every((x) => x.locked === true) && paused.views.every((x) => x.locked === false || x.locked === null), { playing: locked.views.map((x) => x.locked), paused: paused.views.map((x) => x.locked) });
    check('E-10 no error was logged', s.errors.length === 0, s.errors.slice(0, 3));
    await s.page.context().close();
  }

  // ---- another frame, a frame without the object ----------------------------------------------------
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    await s.edit(TRUCK);
    const first = await s.views();
    await s.frame(5); await s.wait(2500);
    const fifth = await s.views();
    const a5 = frames[4].annotations.find((x) => x.instanceToken.startsWith(TRUCK));
    check('E-20 frame 5 opened under the editor: the views show the SAME object\'s box of that frame, whole, with that frame\'s points counted (as the panel)',
      !!a5 && fifth.open && fifth.views.length === 2 && fifth.views.every((x) => x.svg && x.boxInside && x.inside === fifth.inView) && fifth.fields.height === a5.size[2].toFixed(2),
      { inView: fifth.inView, views: fifth.views.map((x) => x.inside), wasInFrame1: first.inView });
    // an object that is in frame 1 and not in the last frame
    const last = frames.length;
    const gone = frames[0].annotations.find((a) => !frames[last - 1].annotations.some((b) => b.instanceToken === a.instanceToken));
    await s.page.keyboard.press('Escape'); await s.wait(500);
    await s.frame(1); await s.wait(2500);
    await s.edit(gone.instanceToken.slice(0, 8));
    await s.frame(last); await s.wait(2500);
    const none = await s.views();
    check(`E-21 frame ${last}, where the object has no box: the two views stay in place with their names and draw no box, no handle, no size line — and nothing breaks`,
      none.open && none.views.length === 2 && none.views.every((x) => !x.svg && x.handles.length === 0 && x.sizeLine === null && /VIEW$/.test(x.name)) && !none.viewsOverlap && s.errors.length === 0,
      { views: none.views.map((x) => [x.name, x.svg, x.sizeLine]), errors: s.errors.slice(0, 2) });
    await s.shot('E_frame_without_the_object');
    await s.page.context().close();
  }

  // ---- the points never arrive ----------------------------------------------------------------------
  {
    const context = await browser.newContext({ viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce' });
    await context.addInitScript(INIT);
    await context.route(`**/points/${frames[0].token}.json`, (route) => route.abort());
    const s = bind(await open(browser, { context }));
    await s.page.goto(process.env.CHECK_URL || 'http://localhost:3100', { waitUntil: 'load', timeout: 120000 });
    await s.page.waitForSelector(`${SEL.view3d} canvas`, { timeout: 60000 }); await s.wait(3500);
    await s.edit(TRUCK);
    const v = await s.views();
    check('E-30 the frame\'s points could not be fetched: both views draw the box with no points (0, not a guess) and are not locked',
      v.open && v.views.length === 2 && v.views.every((x) => x.svg && x.boxInside && !x.canvas && x.points === 0 && x.locked === false), v.views.map((x) => [x.kind, x.canvas, x.points, x.locked]));
    await hold(s, 'side', 15);
    check('E-31 … and the height can still be dragged (the photos are still there to check it against)', Number((await s.views()).fields.height) > Number(v.fields.height) && (await total(s)) === 1);
    await s.shot('E_points_unavailable');
    await context.close();
  }

  // ---- the practice set ------------------------------------------------------------------------------
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    await s.practiceBtn().click(); await s.wait(2500);
    await s.rows().first().click(); await s.wait(900);
    await s.page.keyboard.press('e'); await s.wait(2200);
    const v0 = await s.views();
    await hold(s, 'side', 15);
    const v1 = await s.views();
    const sc = await scopes(s);
    check('E-40 practice set: the views open, a drag changes the height, and the edit is stored with the practice edits — none with the real ones',
      v0.open && v0.views.length === 2 && Number(v1.fields.height) > Number(v0.fields.height) && sc['nuscenes-practice'] === 1 && !(sc.nuscenes > 0), sc);
    check('E-41 … the panel names the box it started from "practice label", and the views draw its outline', /practice label|height \+/.test(v1.change) && v1.views.every((x) => !!x.label), v1.change);
    await s.page.context().close();
  }

  // ---- window sizes -----------------------------------------------------------------------------------
  {
    const s = bind(await open(browser, { width: 2560, height: 1300, init: INIT }));
    await s.load();
    await s.mark();
    await s.edit(TRUCK);
    await s.page.keyboard.press('v'); await s.wait(2200);
    const wide = await s.views();
    await s.page.setViewportSize({ width: 1536, height: 700 }); await s.wait(2500);
    const narrow = await s.views();
    check('E-50 2560×1300 with the 3D view next to the editor: the cell is wide enough for a column; the window made 1536×700: the views move below, fitted again, on the same 3D canvas',
      wide.arrangement === 'column' && narrow.arrangement === 'strip' && narrow.topBoxInside && narrow.views.every((x) => x.boxInside && x.cut.length === 0 && !x.textsOverlap) && !narrow.viewsOverlap && (await s.sameCanvas()),
      { wide: [wide.cell, wide.arrangement], narrow: [narrow.cell, narrow.arrangement], top: narrow.top, topBoxInside: narrow.topBoxInside, topBox: narrow.topBox && [Math.round(narrow.topBox.left), Math.round(narrow.topBox.top), Math.round(narrow.topBox.width), Math.round(narrow.topBox.height)], views: narrow.views.map((x) => [x.kind, x.size, x.boxInside, x.cut, x.textsOverlap]), viewsOverlap: narrow.viewsOverlap, sameCanvas: await s.sameCanvas() });
    await hold(s, 'side', 10);
    check('E-51 … and a drag works after the move', (await total(s)) === 1);
    await s.page.keyboard.press('Escape'); await s.wait(500);
    const scrollOf = () => s.page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
    await s.page.setViewportSize({ width: 1024, height: 600 }); await s.wait(1500);
    const before = await scrollOf();
    await s.page.keyboard.press('e'); await s.wait(2200);
    const after = await scrollOf();
    const short = await s.views();
    check('E-52 1024×600 (below the supported height): the editor adds no page scroll to what the window already had, and the views are whole',
      after === before && short.views.every((x) => x.boxInside && x.cut.length === 0 && !x.textsOverlap) && !short.sideScroll, { scrollBefore: before, scrollAfter: after, views: short.views.map((x) => x.size) });
    await s.shot('E_1024x600');
    check('E-53 no error was logged', s.errors.length === 0, s.errors.slice(0, 3));
    await s.page.context().close();
  }

  await browser.close();
  process.exit(finish('edge') ? 1 : 0);
})();
