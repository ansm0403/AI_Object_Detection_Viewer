// F11 step B — the side view and the front view are DRAWN next to the top view.
// (What a drag does is step C: b.js.) Production build on :3100, a fresh browser.
//   usage: node a.js <repoRoot> <outDir>
const { launch, open, INIT, bind, check, note, finish, expectedBox, boxesByPoints } = require('./lib11');

const FRAME = 1;
const TRUCK = '7a770e';
const CAR = '34daad';
const BUS = '8a26f7';
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;

// What `arrangeEditViews` gave on the mock-ups (design doc §2.1 and mock.txt): the editor's cell,
// the arrangement, the size of one side / front view.
const SIZES = [
  { w: 1536, h: 700, focus: ['1112x508', 'column', '311x250'], split: ['552x508', 'strip', '272x183'] },
  { w: 1400, h: 700, focus: ['976x508', 'column', '273x250'], split: ['484x508', 'strip', '238x183'] },
  { w: 1280, h: 720, focus: ['896x528', 'column', '251x260'], split: ['444x528', 'strip', '218x190'] },
  { w: 1152, h: 720, focus: ['768x528', 'column', '240x260'], split: ['380x528', 'strip', '186x190'] },
  { w: 1024, h: 768, focus: ['640x576', 'column', '240x284'], split: ['316x576', 'strip', '154x207'] },
];

(async () => {
  const browser = await launch();
  const truck = expectedBox(FRAME, TRUCK);

  // ---- every window size, both views of the editor ------------------------------------------
  for (const size of SIZES) {
    const s = bind(await open(browser, { width: size.w, height: size.h, init: INIT }));
    await s.load();
    const tag = `${size.w}x${size.h}`;
    await s.mark();
    await s.edit(TRUCK);
    for (const mode of ['focus', 'split']) {
      if (mode === 'split') { await s.page.keyboard.press('v'); await s.wait(2200); }
      const [cell, arrangement, viewSize] = size[mode];
      const v = await s.views();
      const side = v.views.find((x) => x.kind === 'side');
      const front = v.views.find((x) => x.kind === 'front');
      check(`A-${tag}-${mode}-1 the editor's cell is what it was (${cell}) and holds three views: the top view and two more, ${arrangement === 'column' ? 'in a column on the right' : 'in a strip below'}`,
        v.open && v.cell === cell && v.arrangement === arrangement && v.views.length === 2 && !!side && !!front && side.size === viewSize && front.size === viewSize,
        { cell: v.cell, arrangement: v.arrangement, top: v.top, views: v.views.map((x) => `${x.kind} ${x.size}`) });
      check(`A-${tag}-${mode}-2 the three views are inside the cell, none lies on another, and the page does not scroll`,
        v.topInside && v.allInside && !v.viewsOverlap && !v.pageScroll && !v.sideScroll,
        { topInside: v.topInside, allInside: v.allInside, overlap: v.viewsOverlap, pageScroll: v.pageScroll, sideScroll: v.sideScroll });
      check(`A-${tag}-${mode}-3 no text of the new views is cut, leaves its view, or lies on another text (no element left out of the test)`,
        v.views.every((x) => x.cut.length === 0 && x.textOutside.length === 0 && !x.textsOverlap),
        v.views.map((x) => ({ kind: x.kind, cut: x.cut, outside: x.textOutside, overlap: x.textsOverlap })));
      const roomy = Number(viewSize.split('x')[0]) >= 200;
      check(`A-${tag}-${mode}-4 the views say what they are: name tags, ${roomy ? 'the note "front of the box →" in the side view, and the size line with its names' : 'NO note (the view is under 200 px wide) and the short size line'}`,
        side.name === 'SIDE VIEW' && front.name === 'FRONT VIEW' && front.note === null
          && (roomy ? side.note === 'front of the box →' && side.sizeLine === 'length 5.79 × height 2.98 m' && front.sizeLine === 'width 2.29 × height 2.98 m'
            : side.note === null && side.sizeLine === '5.79 × 2.98 m' && front.sizeLine === '2.29 × 2.98 m'),
        { side: [side.name, side.note, side.sizeLine], front: [front.name, front.note, front.sizeLine] });
      check(`A-${tag}-${mode}-5 the box is whole inside each view and inside the top view; the side view marks its front, the front view does not`,
        side.boxInside && front.boxInside && v.topBoxInside && side.front && !front.front,
        { side: side.boxInside, front: front.boxInside, top: v.topBoxInside });
      check(`A-${tag}-${mode}-6 the rectangles have the box's proportions: length : height in the side view, width : height in the front view (from the file)`,
        near(side.box.width / side.box.height, truck.length / truck.height, 0.02) && near(front.box.width / front.box.height, truck.width / truck.height, 0.02),
        { side: (side.box.width / side.box.height).toFixed(3), wantSide: (truck.length / truck.height).toFixed(3), front: (front.box.width / front.box.height).toFixed(3), wantFront: (truck.width / truck.height).toFixed(3) });
      check(`A-${tag}-${mode}-7 the 3D view is ${mode === 'split' ? 'visible next to the editor' : 'covered'} and its canvas is the same element`,
        v.view3dVisible === (mode === 'split' ? 'visible' : 'hidden') && (await s.sameCanvas()), v.view3dVisible);
      await s.shot(`A_${tag}_${mode}`);
    }
    if (size.w === 1400 || size.w === 1152) {
      // the existing "3D view" button pressed twice in a row: the layout is where it was
      const before = await s.views();
      await s.splitButton().dblclick(); await s.wait(2200);
      const after = await s.views();
      check(`A-${tag}-dbl a double click on "3D view" leaves the arrangement and the sizes as they were`,
        after.arrangement === before.arrangement && after.cell === before.cell && after.views.map((x) => x.size).join() === before.views.map((x) => x.size).join(),
        { before: [before.cell, before.arrangement], after: [after.cell, after.arrangement] });
    }
    check(`A-${tag}-err no error was logged`, s.errors.length === 0, s.errors.slice(0, 3));
    await s.page.context().close();
  }

  // ---- what the views hold --------------------------------------------------------------------
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    const baseCalls = await s.drawCalls();
    check('A-20 with the editor closed the 3D scene is drawn in 43 calls at 1536×700 (the floor is unchanged)', baseCalls === 43, baseCalls);
    await s.mark();
    await s.edit(TRUCK);
    let v = await s.views();
    let side = v.views.find((x) => x.kind === 'side'); let front = v.views.find((x) => x.kind === 'front');
    check('A-21 the names the F8 checks look for are still there: section "Top view" and the svg "Top view of the frame"',
      (await s.page.locator('section[aria-label="Top view"] svg[aria-label="Top view of the frame"]').count()) === 1
      && side.aria === 'Side view of the box' && front.aria === 'Front view of the box', [side.aria, front.aria]);
    check('A-22 truck: the points inside the box are the same number in both views, in the panel ("In view") and in the file',
      side.inside === truck.inside && front.inside === truck.inside && v.inView === truck.inside,
      { side: side.inside, front: front.inside, panel: v.inView, file: truck.inside });
    check('A-23 truck: each view draws the slab the file gives — as thick as the box plus 0.3 m — not every point of the frame',
      side.points === truck.slab.side && front.points === truck.slab.front,
      { side: side.points, wantSide: truck.slab.side, front: front.points, wantFront: truck.slab.front });
    check('A-24 each view offers three things to grab: the top edge, the bottom edge and the box itself',
      [side, front].every((x) => x.handles.slice().sort().join() === 'bottom,lift,top' && x.locked === false), side.handles);
    check('A-25 the label is not outlined while the box IS the label', side.label === null && front.label === null);

    // wheel = zoom about the pointer, in the view under the pointer only
    const before = { side: side.box, front: front.box, top: v.topBox };
    await s.page.mouse.move((side.rect.left + side.rect.right) / 2, (side.rect.top + side.rect.bottom) / 2);
    // Two steps only: zoomed further the box fills the view and there is no background left to
    // grab (the first version of this check pressed on the box and lifted it).
    for (let i = 0; i < 2; i += 1) { await s.page.mouse.wheel(0, -120); await s.wait(60); }
    await s.wait(400);
    v = await s.views(); side = v.views.find((x) => x.kind === 'side'); front = v.views.find((x) => x.kind === 'front');
    check('A-26 the wheel over the side view zooms the side view only (its box grows; the front view and the top view stay)',
      side.box.width > before.side.width * 1.3 && near(front.box.width, before.front.width, 0.5) && near(v.topBox.width, before.top.width, 0.5),
      { side: [before.side.width.toFixed(0), side.box.width.toFixed(0)], front: [before.front.width.toFixed(0), front.box.width.toFixed(0)] });
    // dragging the background pans (pressed BELOW the box)
    const zoomed = side.box;
    const pressY = Math.min(side.rect.bottom - 6, zoomed.bottom + 14);
    await s.page.mouse.move(side.rect.left + 12, pressY);
    await s.page.mouse.down(); await s.page.mouse.move(side.rect.left + 42, pressY - 20, { steps: 4 }); await s.page.mouse.up(); await s.wait(400);
    side = await s.view('side');
    check('A-27 dragging the background of a view moves the view (30 px right, 20 px up) and changes no number',
      near(side.box.left - zoomed.left, 30, 1.5) && near(side.box.top - zoomed.top, -20, 1.5) && (await s.views()).fields.height === '2.98' && Object.keys(await s.edits()).length === 0,
      { dx: (side.box.left - zoomed.left).toFixed(1), dy: (side.box.top - zoomed.top).toFixed(1) });
    await s.shot('A_zoomed_side');

    // another box: the views are fitted again
    await s.page.keyboard.press('Escape'); await s.wait(600);
    const car = expectedBox(FRAME, CAR);
    await s.edit(CAR);
    v = await s.views(); side = v.views.find((x) => x.kind === 'side'); front = v.views.find((x) => x.kind === 'front');
    check('A-28 an ordinary car (4 points inside): the views are fitted to the new box, and show what little there is — the same count as the panel and the file',
      side.boxInside && front.boxInside && side.inside === car.inside && front.inside === car.inside && v.inView === car.inside && car.inside === 4
      && near(side.box.width / side.box.height, car.length / car.height, 0.02) && side.sizeLine === `length ${car.length.toFixed(2)} × height ${car.height.toFixed(2)} m`,
      { side: side.inside, front: front.inside, panel: v.inView, file: car.inside, sizeLine: side.sizeLine });
    await s.shot('A_car_few_points');

    // a box with NO point inside
    const empty = boxesByPoints(FRAME).find((b) => b.inside === 0);
    await s.page.keyboard.press('Escape'); await s.wait(600);
    await s.edit(empty.id.slice(0, 8));
    v = await s.views(); side = v.views.find((x) => x.kind === 'side'); front = v.views.find((x) => x.kind === 'front');
    check('A-29 a box with no point inside: the box is drawn, nothing is yellow, and the views do not pretend otherwise (0 inside, as the panel says)',
      side.svg && front.svg && side.boxInside && side.inside === 0 && front.inside === 0 && v.inView === 0 && side.points === empty.slab.side && front.points === empty.slab.front,
      { id: empty.id.slice(0, 6), side: [side.points, side.inside], front: [front.points, front.inside], panel: v.inView });
    await s.shot('A_box_without_points');

    // an edited box: the label stays as a dashed outline
    await s.page.keyboard.press('Escape'); await s.wait(600);
    await s.edit(TRUCK);
    const plain = await s.view('side');
    await s.type('height', '3.38');
    v = await s.views(); side = v.views.find((x) => x.kind === 'side'); front = v.views.find((x) => x.kind === 'front');
    const moved = expectedBox(FRAME, TRUCK, { height: 3.38, bottom: truck.bottom });
    check('A-30 Height typed as 3.38: both views draw the taller box (bottom where it was) and the label as a dashed outline of the old height',
      !!side.label && !!front.label && near(side.box.bottom, plain.box.bottom, 0.6) && near(side.box.height / plain.box.height, 3.38 / truck.height, 0.01)
      && near(side.label.height, plain.box.height, 1.5) && near(side.label.bottom, plain.box.bottom, 1) && side.sizeLine === 'length 5.79 × height 3.38 m',
      { box: side.box.height.toFixed(1), was: plain.box.height.toFixed(1), label: side.label && side.label.height.toFixed(1), sizeLine: side.sizeLine });
    check('A-31 … and the yellow points are counted for the box as it is now (panel = both views = the file with the taller box)',
      side.inside === moved.inside && front.inside === moved.inside && v.inView === moved.inside,
      { side: side.inside, front: front.inside, panel: v.inView, file: moved.inside });
    await s.shot('A_edited_label_outline');
    await s.page.keyboard.press('Control+z'); await s.wait(700);
    side = await s.view('side');
    check('A-32 Undo: the box is the label again and the dashed outline is gone', side.label === null && near(side.box.height, plain.box.height, 0.6) && Object.keys(await s.edits()).length === 0);

    // draw calls with the 3D view next to the editor: the new views add nothing to the 3D scene
    await s.page.keyboard.press('v'); await s.wait(2500);
    const withViews = await s.drawCalls();
    await s.page.evaluate(() => { document.querySelectorAll('[data-part="elevation"]').forEach((el) => { el.style.display = 'none'; }); });
    await s.wait(600);
    const without = await s.drawCalls();
    await s.page.evaluate(() => { document.querySelectorAll('[data-part="elevation"]').forEach((el) => { el.style.display = ''; }); });
    check('A-33 3D view next to the editor: the same number of draw calls with the two views and with them taken away', withViews === without && withViews > 0, { withViews, without });
    await s.page.keyboard.press('Escape'); await s.wait(900);
    const closed = await s.drawCalls();
    check('A-34 after closing the editor the 3D scene is drawn in 43 calls again, on the same canvas', closed === 43 && (await s.sameCanvas()), closed);
    check('A-35 no error was logged', s.errors.length === 0, s.errors.slice(0, 3));
    await s.page.context().close();
  }

  // ---- the floor at 1440×900 --------------------------------------------------------------------
  {
    const s = bind(await open(browser, { width: 1440, height: 900, init: INIT }));
    await s.load();
    check('A-40 with the editor closed the 3D scene is drawn in 42 calls at 1440×900', (await s.drawCalls()) === 42, await s.drawCalls());
    await s.edit(TRUCK);
    const v = await s.views();
    check('A-41 1440×900: a column on the right, the views are taller there (the cell is 708 px high) and the box is still whole',
      v.arrangement === 'column' && v.views.every((x) => x.boxInside && x.cut.length === 0 && !x.textsOverlap) && !v.viewsOverlap && !v.pageScroll, { cell: v.cell, views: v.views.map((x) => x.size) });
    await s.page.context().close();
  }

  // ---- the longest box in the narrowest editor ------------------------------------------------
  {
    const s = bind(await open(browser, { width: 1024, height: 768, init: INIT }));
    await s.load();
    await s.edit(BUS);
    let v = await s.views();
    check('A-50 the 12 m bus, 1024×768, focus view: whole in the top view and in both new views',
      v.topBoxInside && v.views.every((x) => x.boxInside && x.cut.length === 0 && x.textOutside.length === 0 && !x.textsOverlap), { top: v.topBoxInside, views: v.views.map((x) => [x.kind, x.boxInside, x.sizeLine]) });
    await s.page.keyboard.press('v'); await s.wait(2200);
    v = await s.views();
    check('A-51 … and with the 3D view next to it (316 px): the top view is FITTED AGAIN to its lower cell, so the bus is whole there too (it ran out of the view on the mock-up)',
      v.topBoxInside && v.views.every((x) => x.boxInside && x.cut.length === 0 && x.textOutside.length === 0 && !x.textsOverlap), { top: v.top, topBox: v.topBox && `${Math.round(v.topBox.width)}x${Math.round(v.topBox.height)}`, views: v.views.map((x) => [x.kind, x.size, x.sizeLine]) });
    await s.shot('A_bus_1024_split');
    await s.page.keyboard.press('v'); await s.wait(2200);
    v = await s.views();
    check('A-52 back to the focus view: fitted again, whole again', v.arrangement === 'column' && v.topBoxInside && v.views.every((x) => x.boxInside));
    await s.page.context().close();
  }

  // ---- a phone-wide window: nothing runs out sideways ------------------------------------------
  {
    const s = bind(await open(browser, { width: 390, height: 844, init: INIT }));
    await s.load();
    await s.rows().first().click(); await s.wait(900);
    await s.page.keyboard.press('e'); await s.wait(2200);
    const v = await s.views();
    check('A-60 390 px (the zones are stacked): the views lie in a strip under the top view and nothing runs out sideways',
      v.open && v.arrangement === 'strip' && !v.sideScroll && v.views.length === 2 && v.views.every((x) => x.rect.width > 100 && x.rect.height >= 170 && x.boxInside), { cell: v.cell, top: v.top, views: v.views.map((x) => x.size), sideScroll: v.sideScroll });
    await s.shot('A_390');
    await s.page.context().close();
  }

  await browser.close();
  process.exit(finish('a') ? 1 : 0);
})();
