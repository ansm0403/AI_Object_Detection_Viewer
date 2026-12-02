// F11 step C — dragging in the side view and in the front view: the top edge, the bottom
// edge, the box itself. Production build on :3100, a fresh browser.
//   usage: node b.js <repoRoot> <outDir>
const { launch, open, INIT, bind, check, finish, expectedBox, fs, path, OUT, rawScene, SCENE } = require('./lib11');

const FRAME = 1;
const TRUCK = '7a770e';
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
const raw = rawScene(SCENE).frames[FRAME - 1].annotations.find((x) => x.instanceToken.startsWith(TRUCK));
const LABEL = { x: raw.translation[0], y: raw.translation[1], z: raw.translation[2], width: raw.size[0], length: raw.size[1], height: raw.size[2], yaw: 2 * Math.atan2(raw.rotation[3], raw.rotation[0]) };
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** What moves with a box that is being changed: the photo's overlay and the 3D scene's box wires. */
const FOLLOWERS = () => {
  const photo = document.querySelector('section[aria-label="Camera image"] svg');
  const scene = window.__scenes[window.__scenes.length - 1];
  let wires = 0; let sum = 0;
  scene.traverse((o) => {
    if (!o.isLineSegments) return;
    wires += 1;
    o.updateWorldMatrix(true, false);
    for (const n of o.matrixWorld.elements) sum += n;
    const p = o.geometry && o.geometry.attributes.position ? o.geometry.attributes.position.array : [];
    for (let i = 0; i < Math.min(p.length, 72); i += 1) sum += p[i] * (i + 1);
  });
  return { photo: photo ? photo.innerHTML : null, wires, scene: Number(sum.toFixed(4)) };
};

(async () => {
  const browser = await launch();
  const truck = expectedBox(FRAME, TRUCK);

  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    // the evaluation before anything is edited
    await s.mode('Evaluate'); await s.wait(1500);
    const evalBefore = await s.text('header', 400);
    await s.mode('Review');
    await s.mark();
    await s.edit(TRUCK);

    /** The stored edit of the truck, or null. */
    const stored = async () => Object.values(await s.edits()).find((e) => e.objectId.startsWith(TRUCK)) || null;
    /**
     * Press on a handle of a view, move `up` pixels up, and release. `during` runs while the
     * button is still down. Returns the scale of the view (metres per pixel) at the press.
     */
    const drag = async (kind, handle, up, during = null) => {
      const v = await s.view(kind);
      const cx = (v.box.left + v.box.right) / 2;
      const from = handle === 'top' ? [cx + 20, v.box.top] : handle === 'bottom' ? [cx + 20, v.box.bottom] : [cx + v.box.width / 4, (v.box.top + v.box.bottom) / 2];
      const fieldHeight = Number((await s.views()).fields.height);
      const metresPerPixel = fieldHeight / v.box.height;
      await s.page.mouse.move(from[0], from[1]);
      await s.page.mouse.down();
      await s.page.mouse.move(from[0], from[1] - up, { steps: 6 });
      await s.wait(350);
      const mid = during ? await during() : null;
      await s.page.mouse.up();
      await s.wait(600);
      return { metresPerPixel, mid, from };
    };

    const cursors = await s.page.evaluate(() => {
      const view = document.querySelector('[data-part="elevation"][data-kind="side"]');
      const c = (sel) => getComputedStyle(view.querySelector(sel)).cursor;
      const t = (sel) => view.querySelector(`${sel} title`).textContent;
      return { lift: c('[data-handle="lift"]'), top: c('[data-handle="top"]'), bottom: c('[data-handle="bottom"]'), titles: [t('[data-handle="top"]'), t('[data-handle="bottom"]'), t('[data-handle="lift"]')] };
    });
    check('C-01 the pointer says what a press will do: an up-down arrow on the box, a row arrow on its top and bottom edge; each has a tooltip',
      cursors.lift === 'ns-resize' && cursors.top === 'row-resize' && cursors.bottom === 'row-resize' && cursors.titles.every((t) => /^Drag: /.test(t)), cursors);

    // ---- the top edge, in the side view ----------------------------------------------------
    const v0 = await s.views();
    const side0 = v0.views.find((x) => x.kind === 'side');
    const followers0 = await s.page.evaluate(FOLLOWERS);
    const top = await drag('side', 'top', 20, async () => ({ v: await s.views(), followers: await s.page.evaluate(FOLLOWERS), edits: Object.keys(await s.edits()).length }));
    const grew = 20 * top.metresPerPixel;
    check('C-02 while the top edge is held 20 px higher: the Height field already shows the new height, the photo has redrawn the box — and nothing is stored yet',
      near(Number(top.mid.v.fields.height), LABEL.height + grew, 0.011) && top.mid.followers.photo !== followers0.photo && top.mid.edits === 0,
      { field: top.mid.v.fields.height, want: (LABEL.height + grew).toFixed(3), photoChanged: top.mid.followers.photo !== followers0.photo, stored: top.mid.edits });
    let v = await s.views(); let side = v.views.find((x) => x.kind === 'side'); let front = v.views.find((x) => x.kind === 'front');
    let edit = await stored();
    check('C-03 released: Height grew by 20 px worth of metres, Up/down is still 0.00 — the bottom did not move',
      near(Number(v.fields.height), LABEL.height + grew, 0.011) && v.fields.lift === '0.00' && near(side.box.bottom, side0.box.bottom, 0.6) && near(side0.box.top - side.box.top, 20, 1),
      { height: v.fields.height, want: (LABEL.height + grew).toFixed(3), lift: v.fields.lift, movedPx: (side0.box.top - side.box.top).toFixed(1) });
    check('C-04 … Length, Width and Heading are what they were, and the box has not moved in the top view',
      v.fields.length === v0.fields.length && v.fields.width === v0.fields.width && v.fields.heading === v0.fields.heading
      && near(v.topBox.left, v0.topBox.left, 0.5) && near(v.topBox.top, v0.topBox.top, 0.5) && near(v.topBox.width, v0.topBox.width, 0.5),
      v.fields);
    check('C-05 … one edit is stored: the file\'s x, y, width, length and yaw to the last digit; the height and the centre\'s z changed so that the bottom is the file\'s bottom',
      !!edit && near(edit.translation[0], LABEL.x, 1e-6) && near(edit.translation[1], LABEL.y, 1e-6) && near(edit.size[0], LABEL.width, 1e-9) && near(edit.size[1], LABEL.length, 1e-9)
      && near(angle(edit.yaw - LABEL.yaw), 0, 1e-6) && near(edit.size[2], LABEL.height + grew, 2e-3) && near(edit.translation[2] - edit.size[2] / 2, truck.bottom, 1e-6),
      edit && { size: edit.size, z: edit.translation[2], bottom: edit.translation[2] - edit.size[2] / 2 });
    check('C-06 … the front view shows the same box (same top, same bottom on its own scale), the label is outlined in both, and the panel says what changed',
      !!side.label && !!front.label && near(front.box.height / front.box.width, (LABEL.height + grew) / LABEL.width, 0.02) && /height \+0\.\d\d m/.test(v.change), v.change);
    await s.shot('C_top_dragged');

    await s.page.keyboard.press('Control+z'); await s.wait(700);
    v = await s.views();
    check('C-07 Ctrl+Z once: the label\'s height is back and no edit is stored (one drag = one undo step)', v.fields.height === v0.fields.height && (await stored()) === null, v.fields.height);
    await s.page.keyboard.press('Control+Shift+z'); await s.wait(700);
    v = await s.views();
    check('C-08 Ctrl+Shift+Z: the dragged height is back', near(Number(v.fields.height), LABEL.height + grew, 0.011) && (await stored()) !== null, v.fields.height);
    await s.page.keyboard.press('Control+z'); await s.wait(700);

    // ---- the bottom edge, in the front view -----------------------------------------------
    const front0 = await s.view('front');
    const bottom = await drag('front', 'bottom', -15);
    const sank = 15 * bottom.metresPerPixel;
    v = await s.views(); front = v.views.find((x) => x.kind === 'front'); edit = await stored();
    check('C-09 the bottom edge dragged 15 px DOWN in the front view: Height grows and Up/down goes down by the same metres — the top did not move',
      near(Number(v.fields.height), LABEL.height + sank, 0.011) && near(Number(v.fields.lift), -sank, 0.011) && near(front.box.top, front0.box.top, 0.6) && near(front.box.bottom - front0.box.bottom, 15, 1)
      && !!edit && near(edit.translation[2] + edit.size[2] / 2, LABEL.z + LABEL.height / 2, 1e-6),
      { height: v.fields.height, lift: v.fields.lift, want: [(LABEL.height + sank).toFixed(3), (-sank).toFixed(3)], top: edit && edit.translation[2] + edit.size[2] / 2 });
    await s.shot('C_bottom_dragged');

    // ---- the box itself ---------------------------------------------------------------------
    const afterBottom = { height: v.fields.height, lift: Number(v.fields.lift) };
    const lift = await drag('side', 'lift', 25);
    const rose = 25 * lift.metresPerPixel;
    v = await s.views(); edit = await stored();
    check('C-10 the box itself dragged 25 px UP in the side view: Up/down rises by those metres and the size is untouched',
      v.fields.height === afterBottom.height && near(Number(v.fields.lift), afterBottom.lift + rose, 0.011) && v.fields.length === v0.fields.length && v.fields.width === v0.fields.width
      && !!edit && near(edit.translation[0], LABEL.x, 1e-6) && near(edit.translation[1], LABEL.y, 1e-6),
      { height: v.fields.height, lift: v.fields.lift, want: (afterBottom.lift + rose).toFixed(3) });
    await s.shot('C_box_lifted');
    await s.page.keyboard.press('Control+z'); await s.wait(600);
    await s.page.keyboard.press('Control+z'); await s.wait(600);
    v = await s.views();
    check('C-11 two Ctrl+Z take back the two drags, one each: the box is the label again', v.fields.height === v0.fields.height && v.fields.lift === '0.00' && (await stored()) === null, v.fields);

    // ---- a drag that comes back --------------------------------------------------------------
    {
      const view = await s.view('side');
      const x = (view.box.left + view.box.right) / 2 + 20;
      await s.page.mouse.move(x, view.box.top); await s.page.mouse.down();
      await s.page.mouse.move(x, view.box.top - 30, { steps: 5 }); await s.wait(250);
      await s.page.mouse.move(x, view.box.top, { steps: 5 }); await s.wait(250);
      await s.page.mouse.up(); await s.wait(600);
      v = await s.views();
      check('C-12 a drag that ends where it began stores nothing and adds no undo step', v.fields.height === v0.fields.height && (await stored()) === null
        && (await s.page.locator('button[aria-label="Undo"]').isDisabled()), v.fields.height);
    }

    // ---- a number being typed, then a drag without Enter --------------------------------------
    {
      const input = s.page.locator('input[data-field="length"]');
      await input.click(); await input.fill('6.00'); await s.wait(350);
      const d = await drag('side', 'top', 10);
      v = await s.views(); edit = await stored();
      check('C-13 "6.00" typed into Length and, without Enter, the top edge dragged: both are kept — the length and the new height',
        v.fields.length === '6.00' && near(Number(v.fields.height), LABEL.height + 10 * d.metresPerPixel, 0.011) && !!edit && near(edit.size[1], 6, 1e-9), v.fields);
      await s.page.keyboard.press('Control+z'); await s.wait(500);
      v = await s.views();
      check('C-14 … as two undo steps: one Ctrl+Z takes back the drag only', v.fields.length === '6.00' && v.fields.height === v0.fields.height, v.fields);
      await s.page.keyboard.press('Control+z'); await s.wait(500);
      check('C-15 … and the second one the number', (await s.views()).fields.length === v0.fields.length && (await stored()) === null);
    }

    // ---- the limits ---------------------------------------------------------------------------
    {
      await drag('side', 'top', -400);
      v = await s.views(); side = v.views.find((x) => x.kind === 'side'); edit = await stored();
      check('C-16 the top edge dragged far below the bottom: the box stops at the smallest height, 0.10 m, on its bottom — and both views still draw',
        v.fields.height === '0.10' && v.fields.lift === '0.00' && !!edit && near(edit.size[2], 0.1, 1e-9) && v.views.every((x) => x.svg && x.box.height > 0), { height: v.fields.height, handles: side.handles });
      check('C-17 … a box that thin on screen offers only itself to grab (its edges are closer than a pointer can tell apart)', side.handles.join() === 'lift', side.handles);
      await s.shot('C_smallest_box');
      await s.page.keyboard.press('Control+z'); await s.wait(600);
      // zoomed far out, the pointer can travel more than 20 m
      const view = await s.view('side');
      await s.page.mouse.move((view.rect.left + view.rect.right) / 2, (view.rect.top + view.rect.bottom) / 2);
      for (let i = 0; i < 16; i += 1) { await s.page.mouse.wheel(0, 240); await s.wait(40); }
      await s.wait(400);
      const out = await drag('side', 'lift', 110);
      v = await s.views();
      check('C-18 zoomed out and the box dragged up further than 20 m: Up/down stops at 20.00, the limit of the number field',
        110 * out.metresPerPixel > 20 && v.fields.lift === '20.00' && v.fields.height === v0.fields.height, { wouldBe: (110 * out.metresPerPixel).toFixed(1), lift: v.fields.lift });
      await s.page.locator('button[aria-label="Revert to label"]').click(); await s.wait(700);
      check('C-19 "Revert to label": the box is the label again, nothing is stored', (await s.views()).fields.lift === '0.00' && (await stored()) === null);
    }

    // ---- with the 3D view next to the editor ---------------------------------------------------
    await s.page.keyboard.press('Escape'); await s.wait(600);
    await s.edit(TRUCK);
    await s.page.keyboard.press('v'); await s.wait(2500);
    {
      const calls = await s.drawCalls();
      const before = await s.page.evaluate(FOLLOWERS);
      const d = await drag('front', 'top', 18, async () => ({ followers: await s.page.evaluate(FOLLOWERS), calls: await s.drawCalls(), edits: Object.keys(await s.edits()).length }));
      check('C-20 3D view next to the editor (strip below): while the top edge is held in the front view, the 3D box and the photo follow, with the same number of draw calls and nothing stored',
        d.mid.followers.scene !== before.scene && d.mid.followers.wires === before.wires && d.mid.followers.photo !== before.photo && d.mid.calls === calls && d.mid.edits === 0,
        { sceneChanged: d.mid.followers.scene !== before.scene, calls: [calls, d.mid.calls], stored: d.mid.edits });
      v = await s.views();
      check('C-21 … released: stored once, the height is the dragged one, and the 3D canvas is the same element',
        near(Number(v.fields.height), LABEL.height + 18 * d.metresPerPixel, 0.011) && Object.keys(await s.edits()).length === 1 && (await s.sameCanvas()), v.fields.height);
      await s.shot('C_split_dragged');
    }

    // ---- a drag in the top view still does what it did ----------------------------------------
    {
      const beforeTop = await s.views();
      const b = beforeTop.topBox;
      await s.page.mouse.move((b.left + b.right) / 2, (b.top + b.bottom) / 2); await s.page.mouse.down();
      await s.page.mouse.move((b.left + b.right) / 2 + 24, (b.top + b.bottom) / 2 + 10, { steps: 5 }); await s.wait(300);
      await s.page.mouse.up(); await s.wait(600);
      v = await s.views(); edit = await stored();
      check('C-22 the box dragged in the TOP view: it moves there, its height and Up/down stay, and it stays put in the side and front views (they follow the box)',
        near(v.topBox.left - b.left, 24, 1.5) && v.fields.height === beforeTop.fields.height && v.fields.lift === beforeTop.fields.lift
        && near(v.views[0].box.left, beforeTop.views[0].box.left, 0.6) && !!edit && !near(edit.translation[0], LABEL.x, 1e-3),
        { dx: (v.topBox.left - b.left).toFixed(1), height: v.fields.height });
    }

    // ---- the export and the evaluation ---------------------------------------------------------
    await s.page.keyboard.press('Escape'); await s.wait(700);
    {
      edit = await stored();
      await s.page.getByRole('button', { name: /^Export/ }).click();
      const [file] = await Promise.all([s.page.waitForEvent('download'), s.page.getByRole('menuitem', { name: /Download JSON/ }).click()]);
      const target = path.join(OUT, `export_${file.suggestedFilename()}`);
      await file.saveAs(target);
      const json = JSON.parse(fs.readFileSync(target, 'utf8'));
      const rows = (json.reviews || json.rows || []).filter((r) => r.objectId && r.objectId.startsWith(TRUCK));
      const row = rows[0];
      check('C-23 the exported file is review@3 as before, with one row for the truck: `edit.edited` is the stored box (height and z from the drags), `edit.original` the file\'s label; the fields of an edit are the same four',
        json.format === 'ai-detection-viewer/review@3' && rows.length === 1 && !!row.edit
        && Object.keys(row.edit).sort().join() === 'change,edited,editedAt,original'
        && near(row.edit.edited.size[2], edit.size[2], 1e-6) && near(row.edit.edited.translation[2], edit.translation[2], 1e-6)
        && near(row.edit.original.size[2], LABEL.height, 1e-6) && near(row.edit.original.translation[2], LABEL.z, 1e-6)
        && near(row.edit.change.sizeDelta[2], edit.size[2] - LABEL.height, 1e-5),
        row && row.edit && { format: json.format, edited: row.edit.edited.size, change: row.edit.change });
      fs.unlinkSync(target);
    }
    await s.mode('Evaluate'); await s.wait(1500);
    const evalAfter = await s.text('header', 400);
    check('C-24 Evaluate, with a box edited in height: the header is word for word what it was before any edit (Precision 77% Recall 68%)',
      evalAfter === evalBefore && /Precision 77%/.test(evalAfter) && /Recall 68%/.test(evalAfter), evalAfter.slice(-80));
    check('C-25 no error was logged', s.errors.length === 0, s.errors.slice(0, 3));
    await s.page.context().close();
  }

  // ---- the narrowest views: 1024×768 with the 3D view next to the editor -------------------------
  {
    const s = bind(await open(browser, { width: 1024, height: 768, init: INIT }));
    await s.load();
    await s.edit(TRUCK);
    await s.page.keyboard.press('v'); await s.wait(2200);
    const before = await s.views();
    const view = before.views.find((x) => x.kind === 'side');
    const mpp = Number(before.fields.height) / view.box.height;
    const x = (view.box.left + view.box.right) / 2 + 12;
    await s.page.mouse.move(x, view.box.top); await s.page.mouse.down();
    await s.page.mouse.move(x, view.box.top - 12, { steps: 4 }); await s.wait(300); await s.page.mouse.up(); await s.wait(600);
    const after = await s.views();
    check('C-30 1024×768, the 154 px side view: the top edge can be grabbed and dragged 12 px — the height follows by 12 px worth of metres',
      near(Number(after.fields.height), LABEL.height + 12 * mpp, 0.011) && after.fields.lift === '0.00', { height: after.fields.height, cmPerPixel: (mpp * 100).toFixed(1) });
    check('C-31 … and nothing is cut, overlapping or outside after the change', after.views.every((v) => v.cut.length === 0 && v.textOutside.length === 0 && !v.textsOverlap && v.boxInside) && !after.pageScroll && !after.sideScroll);
    await s.shot('C_1024_split_dragged');
    await s.page.context().close();
  }

  await browser.close();
  process.exit(finish('b') ? 1 : 0);
})();
