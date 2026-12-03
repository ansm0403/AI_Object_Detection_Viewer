// #25 — the arrow keys act in the view under the pointer. Top view: as before (screen up = the
// car's front). Side view: ← → the box's back / front, ↑ ↓ up / down. Front view: ← → as that view
// shows it (it faces the box: → = the box's LEFT), ↑ ↓ up / down. The view that has the keys says
// so (sky border + a keys line). Production build on :3100.
//   usage: node c.js <repoRoot> <outDir>
const path = require('path');
const { launch, open, INIT, bind, check, finish, rawScene, SCENE } = require('../../F11/checks/lib11');

const OUT = process.argv[3];
const WINDOWS = [[1536, 700], [1400, 700], [1280, 720], [1152, 720], [1024, 768]];
const BUS = '8a26f7'; // the most oblique long box of frame 1 (32.6° to the car)

const READ = () => {
  const R = (el) => (el ? el.getBoundingClientRect() : null);
  const hits = (a, b) => !!a && !!b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
  const views = {};
  for (const kind of ['side', 'front']) {
    const v = document.querySelector(`[data-part="elevation"][data-kind="${kind}"]`);
    if (!v) { views[kind] = null; continue; }
    const keys = v.querySelector('[data-part="elevation-keys"]');
    const vr = R(v); const kr = R(keys);
    const others = [...v.querySelectorAll('span')].filter((s) => s !== keys && R(s).width > 0);
    const label = v.querySelector('[data-part="elevation-label"]');
    const box = v.querySelector('[data-part="elevation-box"]');
    views[kind] = {
      keysAttr: v.getAttribute('data-keys'),
      border: getComputedStyle(v).borderTopColor,
      keys: keys ? keys.innerText.trim() : null,
      keysTitle: keys ? keys.getAttribute('title') : null,
      keysInside: !!kr && kr.left >= vr.left && kr.right <= vr.right && kr.top >= vr.top && kr.bottom <= vr.bottom,
      keysCut: keys ? keys.scrollWidth > keys.clientWidth + 1 : null,
      keysOver: keys ? others.filter((o) => hits(kr, R(o))).map((o) => o.getAttribute('data-part') || o.innerText.trim()) : [],
      width: Math.round(vr.width),
      rect: vr ? { left: vr.left, top: vr.top, width: vr.width, height: vr.height } : null,
      labelX: label ? (R(label).left + R(label).right) / 2 : null,
      boxX: box ? (R(box).left + R(box).right) / 2 : null,
      boxTitle: box ? (box.querySelector('title') || {}).textContent : null,
    };
  }
  const legendKeys = document.querySelector('[data-part="legend-keys"]');
  return { views, legendKeys: legendKeys ? legendKeys.innerText.trim() : null, editing: !!document.querySelector('section[aria-label="Top view"]') };
};

(async () => {
  const browser = await launch();
  const frame1 = rawScene(SCENE).frames[0];
  const ann = frame1.annotations.find((a) => a.instanceToken.startsWith(BUS));
  const LABEL = ann.translation;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const r4 = (v) => v.map((x) => Number(x.toFixed(4)));

  // ======================================================================== the flow, 1536×700
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    const read = () => s.page.evaluate(READ);
    const stored = async () => { const all = await s.edits(); const e = Object.values(all).find((x) => x.objectId === ann.instanceToken); return e ? e.translation : LABEL; };
    const storedYaw = async () => { const all = await s.edits(); const e = Object.values(all).find((x) => x.objectId === ann.instanceToken); return e ? e.yaw : null; };
    const centreOf = async (kind) => { const r = (await read()).views[kind].rect; return [r.left + r.width / 2, r.top + r.height / 2]; };
    const topViewPoint = async () => { const b = await s.page.locator('section[aria-label="Top view"] svg[aria-label="Top view of the frame"]').boundingBox(); return [b.x + 40, b.y + b.height / 2]; };
    const shot = async (name) => { await s.wait(250); await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 86 }); };

    await s.edit(BUS);
    let r = await read();
    check('C-01 the editor is open; no view has the keys before the pointer goes to one', r.editing && r.views.side.keysAttr === null && r.views.front.keysAttr === null && r.views.side.keys === null, r.views);

    // ---- top view: as before
    const [tx, ty] = await topViewPoint();
    await s.page.mouse.move(tx, ty); await s.wait(300);
    await s.page.keyboard.press('ArrowUp'); await s.wait(700);
    let p0 = LABEL; let p1 = await stored();
    let d = sub(p1, p0);
    check('C-02 pointer over the top view: ↑ moves 5 cm on the ground, the height stays (as before)', Math.abs(Math.hypot(d[0], d[1]) - 0.05) < 0.0005 && Math.abs(d[2]) < 1e-9, r4(d));
    const yaw = await storedYaw();
    const front = [Math.cos(yaw), Math.sin(yaw)];
    const left = [-Math.sin(yaw), Math.cos(yaw)];
    const along = (v, u) => v[0] * u[0] + v[1] * u[1];
    check('C-03 (the finding) that top-view ↑ is NOT along the box: on the oblique bus it moves both forward and sideways', Math.abs(along(d, left)) > 0.01 && Math.abs(along(d, front)) > 0.01, { front: along(d, front).toFixed(4), left: along(d, left).toFixed(4) });
    r = await read();
    check('C-04 pointer over the top view: no side / front view is marked', r.views.side.keysAttr === null && r.views.front.keysAttr === null);

    // ---- side view
    const [sx, sy] = await centreOf('side');
    await s.page.mouse.move(sx, sy); await s.wait(300);
    r = await read();
    const sky = (c) => /rgba?\(56, 189, 248/.test(c);
    check('C-05 pointer over the side view: it is marked (sky border) and says "← → back / front · ↑ ↓ up / down"', r.views.side.keysAttr === 'true' && sky(r.views.side.border) && r.views.side.keys === '← → back / front · ↑ ↓ up / down' && r.views.front.keysAttr === null && !sky(r.views.front.border), { side: r.views.side, frontBorder: r.views.front.border });
    check('C-06 the keys line: inside the view, not cut, over no other text of the view', r.views.side.keysInside && r.views.side.keysCut === false && r.views.side.keysOver.length === 0, r.views.side);
    check('C-07 the box\'s tooltip in the side view names the arrow keys', /Arrow keys, while the pointer is here: ← → the box's back \/ front, ↑ ↓ up \/ down/.test(r.views.side.boxTitle || ''), r.views.side.boxTitle);
    await shot('c_1536_side_keys');
    p0 = await stored();
    const labelX0 = r.views.side.labelX;
    await s.page.keyboard.press('ArrowRight'); await s.wait(700);
    p1 = await stored(); d = sub(p1, p0);
    check('C-08 side view →: 5 cm toward the box\'s FRONT (along its heading, from the stored edit), height and the sideways position stay', Math.abs(along(d, front) - 0.05) < 0.0005 && Math.abs(along(d, left)) < 0.0005 && Math.abs(d[2]) < 1e-9, { front: along(d, front).toFixed(5), left: along(d, left).toFixed(5), up: d[2] });
    r = await read();
    check('C-09 on screen: the dashed label moved LEFT in the side view (the box went right of it), the box stayed', r.views.side.labelX !== null && r.views.side.labelX < (labelX0 ?? r.views.side.boxX) - 0.5, { before: labelX0, after: r.views.side.labelX, box: r.views.side.boxX });
    p0 = p1;
    await s.page.keyboard.press('ArrowUp'); await s.wait(700);
    p1 = await stored(); d = sub(p1, p0);
    check('C-10 side view ↑: the whole box 5 cm up, x / y stay', Math.abs(d[2] - 0.05) < 1e-6 && Math.hypot(d[0], d[1]) < 1e-9, r4(d));
    p0 = p1;
    await s.page.keyboard.press('Shift+ArrowLeft'); await s.wait(700);
    p1 = await stored(); d = sub(p1, p0);
    check('C-11 side view Shift+←: 50 cm toward the box\'s BACK', Math.abs(along(d, front) + 0.5) < 0.0005 && Math.abs(along(d, left)) < 0.0005 && Math.abs(d[2]) < 1e-9, { front: along(d, front).toFixed(5) });
    p0 = p1;
    await s.page.keyboard.press('ArrowDown'); await s.wait(700);
    p1 = await stored(); d = sub(p1, p0);
    check('C-12 side view ↓: 5 cm down', Math.abs(d[2] + 0.05) < 1e-6 && Math.hypot(d[0], d[1]) < 1e-9, r4(d));
    const yawNow = await storedYaw();
    check('C-13 heading never changes by the keys', Math.abs(yawNow - yaw) < 1e-12, { yaw, yawNow });

    // ---- front view
    const [fx, fy] = await centreOf('front');
    await s.page.mouse.move(fx, fy); await s.wait(300);
    r = await read();
    check('C-14 pointer over the front view: it is marked, the side view no longer, and it says "← → right / left · ↑ ↓ up / down"', r.views.front.keysAttr === 'true' && sky(r.views.front.border) && r.views.front.keys === '← → right / left · ↑ ↓ up / down' && r.views.side.keysAttr === null && r.views.side.keys === null, { front: r.views.front.keys, side: r.views.side.keysAttr });
    check('C-15 the front view\'s keys tooltip explains why ← is the box\'s right', /this view faces the box, so its right side is on your left/.test(r.views.front.keysTitle || ''), r.views.front.keysTitle);
    await shot('c_1536_front_keys');
    const flabelX0 = r.views.front.labelX;
    p0 = await stored();
    await s.page.keyboard.press('ArrowRight'); await s.wait(700);
    p1 = await stored(); d = sub(p1, p0);
    check('C-16 front view →: 5 cm toward the box\'s LEFT side (= the right of a view that faces it), no forward / up move', Math.abs(along(d, left) - 0.05) < 0.0005 && Math.abs(along(d, front)) < 0.0005 && Math.abs(d[2]) < 1e-9, { left: along(d, left).toFixed(5), front: along(d, front).toFixed(5) });
    r = await read();
    check('C-17 on screen: the dashed label moved LEFT in the front view — the box went where → points', r.views.front.labelX !== null && flabelX0 !== null && r.views.front.labelX < flabelX0 - 0.5, { before: flabelX0, after: r.views.front.labelX });
    p0 = p1;
    await s.page.keyboard.press('Shift+ArrowUp'); await s.wait(700);
    p1 = await stored(); d = sub(p1, p0);
    check('C-18 front view Shift+↑: 50 cm up', Math.abs(d[2] - 0.5) < 1e-6 && Math.hypot(d[0], d[1]) < 1e-9, r4(d));

    // ---- one run of presses = one undo step (as before), also in a side view
    await s.page.mouse.move(sx, sy); await s.wait(1000);
    p0 = await stored();
    for (let i = 0; i < 4; i += 1) { await s.page.keyboard.press('ArrowRight'); await s.wait(80); }
    await s.wait(300);
    const pRun = await stored();
    await s.page.keyboard.press('Control+z'); await s.wait(700);
    const pUndo = await stored();
    check('C-19 four quick → in the side view are ONE undo step: Ctrl+Z goes back to before all four', Math.abs(along(sub(pRun, p0), front) - 0.2) < 0.001 && Math.hypot(...sub(pUndo, p0)) < 1e-6, { run: along(sub(pRun, p0), front).toFixed(4), undo: r4(sub(pUndo, p0)) });

    // ---- leaving: to the panel → the top view has the keys again
    const panel = await s.page.locator('section[aria-label="Details"]').boundingBox();
    await s.page.mouse.move(panel.x + panel.width / 2, panel.y + 30); await s.wait(300);
    r = await read();
    check('C-20 pointer over the panel: no view is marked', r.views.side.keysAttr === null && r.views.front.keysAttr === null && !sky(r.views.side.border) && !sky(r.views.front.border));
    p0 = await stored();
    await s.page.keyboard.press('ArrowUp'); await s.wait(700);
    p1 = await stored(); d = sub(p1, p0);
    check('C-21 then ↑ is the top view\'s again: 5 cm on the ground, height stays', Math.abs(Math.hypot(d[0], d[1]) - 0.05) < 0.0005 && Math.abs(d[2]) < 1e-9, r4(d));

    // ---- the top view's legend is unchanged
    r = await read();
    check('C-22 the top view\'s legend line is as before', r.legendKeys === 'Arrow keys: move 5 cm · with Shift: 50 cm', r.legendKeys);

    // ---- V with the pointer over a side view: the views are re-created; whichever view is marked is the one under the pointer
    await s.page.mouse.move(sx, sy); await s.wait(300);
    await s.page.keyboard.press('v'); await s.wait(2200);
    await s.page.mouse.move(sx + 1, sy + 1); await s.wait(400);
    const under = await s.page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); const v = el && el.closest('[data-part="elevation"]'); return v ? v.getAttribute('data-kind') : null; }, [sx + 1, sy + 1]);
    r = await read();
    const marked = ['side', 'front'].filter((k) => r.views[k] && r.views[k].keysAttr === 'true');
    check('C-23 after V (split): the marked view is exactly the one under the pointer (none if it is over the top view)', JSON.stringify(marked) === JSON.stringify(under ? [under] : []), { under, marked });
    await shot('c_1536_split_after_v');
    p0 = await stored();
    await s.page.keyboard.press('ArrowUp'); await s.wait(700);
    p1 = await stored(); d = sub(p1, p0);
    check('C-24 and ↑ does what the marked view says', under ? Math.abs(d[2] - 0.05) < 1e-6 && Math.hypot(d[0], d[1]) < 1e-9 : Math.abs(Math.hypot(d[0], d[1]) - 0.05) < 0.0005 && Math.abs(d[2]) < 1e-9, { under, d: r4(d) });
    await s.page.keyboard.press('v'); await s.wait(2200);

    // ---- closing the editor with the pointer over a side view, then opening again elsewhere
    const [sx2, sy2] = await centreOf('side');
    await s.page.mouse.move(sx2, sy2); await s.wait(300);
    await s.page.keyboard.press('Escape'); await s.wait(1300);
    await s.page.mouse.move(5, 5); await s.wait(200);
    await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read();
    check('C-25 the editor opened again with the pointer away from the views: no view is marked', r.editing && r.views.side.keysAttr === null && r.views.front.keysAttr === null, r.views.side.keysAttr);
    p0 = await stored();
    await s.page.keyboard.press('ArrowUp'); await s.wait(700);
    p1 = await stored(); d = sub(p1, p0);
    check('C-26 and ↑ is the top view\'s', Math.abs(Math.hypot(d[0], d[1]) - 0.05) < 0.0005 && Math.abs(d[2]) < 1e-9, r4(d));

    // ---- the 0.4 s rule: Revert, then a key straight after opening the editor on another box is not taken
    await s.page.keyboard.press('Escape'); await s.wait(1200);
    const otherId = frame1.annotations.find((a) => !a.instanceToken.startsWith(BUS)).instanceToken;
    const before = JSON.stringify(await s.edits());
    await s.row(otherId.slice(0, 6)).click(); await s.wait(800);
    await s.page.keyboard.press('e'); await s.wait(250);
    const [sx3, sy3] = await centreOf('side');
    await s.page.mouse.move(sx3, sy3);
    await s.page.keyboard.press('ArrowUp'); await s.wait(700);
    check('C-27 a key within 0.4 s of a box becoming the one edited is not taken, also in a side view', JSON.stringify(await s.edits()) === before);
    // …and it is not "nothing works": the same key a moment later is taken, as the side view's ↑
    await s.page.keyboard.press('ArrowUp'); await s.wait(700);
    const late = Object.values(await s.edits()).find((x) => x.objectId === otherId);
    const otherLabel = frame1.annotations.find((a) => a.instanceToken === otherId).translation;
    const dl = late ? sub(late.translation, otherLabel) : null;
    check('C-27b the same ↑ after 0.4 s is taken — 5 cm up, as the side view under the pointer says', dl !== null && Math.abs(dl[2] - 0.05) < 1e-6 && Math.hypot(dl[0], dl[1]) < 1e-9, dl && r4(dl));
    check('C-28 no page errors', s.errors.length === 0, s.errors);
    await s.page.context().close();
  }

  // ======================================================================== widths
  for (const [w, h] of WINDOWS) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load();
    const read = () => s.page.evaluate(READ);
    await s.edit(BUS);
    for (const layout of ['focus', 'split']) {
      for (const kind of ['side', 'front']) {
        const rr = (await read()).views[kind].rect;
        await s.page.mouse.move(rr.left + rr.width / 2, rr.top + rr.height / 2); await s.wait(300);
        const v = (await read()).views[kind];
        const long = v.width >= 200;
        const want = long ? (kind === 'side' ? '← → back / front · ↑ ↓ up / down' : '← → right / left · ↑ ↓ up / down') : '← → · ↑ ↓';
        check(`C-W ${w}x${h} ${layout} ${kind} (${v.width} px): "${want}", inside, not cut, over no other text`, v.keysAttr === 'true' && v.keys === want && v.keysInside && v.keysCut === false && v.keysOver.length === 0, { keys: v.keys, inside: v.keysInside, cut: v.keysCut, over: v.keysOver });
        if ((w === 1536 || w === 1024) && kind === 'side') { await s.wait(200); await s.page.screenshot({ path: path.join(OUT, `c_${w}_${layout}_side.jpg`), type: 'jpeg', quality: 86 }); }
      }
      await s.page.mouse.move(5, 5); await s.wait(200);
      await s.page.keyboard.press('v'); await s.wait(2200);
    }
    check(`C-W ${w}x${h} no page errors`, s.errors.length === 0, s.errors);
    await s.page.context().close();
  }

  await browser.close();
  process.exit(finish('c') > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
