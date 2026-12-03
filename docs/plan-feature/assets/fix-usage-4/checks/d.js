// #26 — hovering or focusing the Length / Width field lights that size's edges in the top view
// (with its name, "Width 4.74 m", away from the rotate knob) and in the side / front view that
// shows it across; the field tooltips say front-back vs left-right. Production build on :3100.
//   usage: node d.js <repoRoot> <outDir>
const path = require('path');
const { launch, open, INIT, bind, check, finish, rawScene, SCENE } = require('../../F11/checks/lib11');

const OUT = process.argv[3];
const WINDOWS = [[1536, 700], [1400, 700], [1280, 720], [1152, 720], [1024, 768]];
const RACK = '44ee4e'; // bicycle rack: wider (4.74 m) than long (1.34 m)
const BUS = '8a26f7';

const READ = () => {
  const R = (el) => (el ? el.getBoundingClientRect() : null);
  const hits = (a, b) => !!a && !!b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
  const svg = document.querySelector('svg[aria-label="Top view of the frame"]');
  const root = svg ? svg.parentElement : null;
  const toScreen = (el, x, y) => { const m = el.getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(m); return [p.x, p.y]; };
  const lineOf = (l) => ({ a: [+l.getAttribute('x1'), +l.getAttribute('y1')], b: [+l.getAttribute('x2'), +l.getAttribute('y2')] });
  const metres = (l) => { const { a, b } = lineOf(l); return Math.hypot(b[0] - a[0], b[1] - a[1]); };
  const top = root ? root.querySelector('[data-part="size-edges"]') : null;
  const topLines = top ? [...top.querySelectorAll('line')] : [];
  const front = svg ? svg.querySelector('[data-part="front"]') : null;
  const frontLine = front ? lineOf(front) : null;
  const same = (p, q) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
  const label = root ? root.querySelector('[data-part="size-label"]') : null;
  const lr = R(label); const rr = R(root);
  // the box polygon on screen, to tell whether the name lies on the box
  const boxEl = svg ? svg.querySelector('[data-part="box"]') : null;
  const poly = boxEl ? boxEl.getAttribute('points').trim().split(/\s+/).map((s) => toScreen(boxEl, ...s.split(',').map(Number))) : [];
  const inside = (pt) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i]; const [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
  // does a segment cross the label rectangle? (the label must not lie on the box's edges)
  const segHitsRect = (p, q, r) => { for (let t = 0; t <= 1; t += 0.02) { const x = p[0] + (q[0] - p[0]) * t; const y = p[1] + (q[1] - p[1]) * t; if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true; } return false; };
  const onEdges = lr && poly.length === 4 ? poly.some((p, i) => segHitsRect(p, poly[(i + 1) % 4], lr)) : null;
  const knob = svg ? svg.querySelector('[data-handle="rotate"]') : null;
  const name = root ? [...root.querySelectorAll('span')].find((s) => /^top view/i.test((s.innerText || '').trim())) : null;
  const compass = root ? root.querySelector('[data-part="compass"]') : null;
  const legend = root ? root.querySelector('[data-part="legend"]') : null;
  const scale = root ? root.querySelector('[data-part="scale"]') : null;
  const views = {};
  for (const kind of ['side', 'front']) {
    const v = document.querySelector(`[data-part="elevation"][data-kind="${kind}"]`);
    const g = v ? v.querySelector('[data-part="size-edges"]') : null;
    const rect = v ? v.querySelector('[data-part="elevation-box"]') : null;
    const sizeLine = v ? v.querySelector('[data-part="elevation-size"]') : null;
    views[kind] = {
      lit: !!g,
      lines: g ? [...g.querySelectorAll('line')].map((l) => Number(metres(l).toFixed(4))) : [],
      rectWidth: rect ? Number((+rect.getAttribute('width')).toFixed(4)) : null,
      sizeLit: sizeLine ? sizeLine.getAttribute('data-lit') === 'true' : null,
      sizeText: sizeLine ? sizeLine.innerText.trim() : null,
    };
  }
  const title = (field) => { const i = document.querySelector(`input[data-field="${field}"]`); return i ? i.closest('label').getAttribute('title') : null; };
  return {
    editing: !!document.querySelector('section[aria-label="Top view"]'),
    field: top ? top.getAttribute('data-field') : null,
    lines: topLines.map((l) => Number(metres(l).toFixed(4))),
    oneIsFront: !!frontLine && topLines.some((l) => { const s = lineOf(l); return (same(s.a, frontLine.a) && same(s.b, frontLine.b)) || (same(s.a, frontLine.b) && same(s.b, frontLine.a)); }),
    label: label ? label.innerText.trim() : null,
    labelInside: !!lr && !!rr && lr.left >= rr.left && lr.right <= rr.right && lr.top >= rr.top && lr.bottom <= rr.bottom,
    labelOnBox: lr ? [[lr.left, lr.top], [lr.right, lr.top], [lr.left, lr.bottom], [lr.right, lr.bottom], [(lr.left + lr.right) / 2, (lr.top + lr.bottom) / 2]].some(inside) || onEdges : null,
    labelOverKnob: hits(lr, R(knob)),
    labelOver: lr ? [['name', name], ['compass', compass], ['legend', legend], ['scale', scale]].filter(([, el]) => hits(lr, R(el))).map(([n]) => n) : [],
    labelCut: label ? label.scrollWidth > label.clientWidth + 1 : null,
    views,
    titles: { length: title('length'), width: title('width') },
    activeField: document.activeElement && document.activeElement.getAttribute('data-field'),
  };
};

(async () => {
  const browser = await launch();
  const frame1 = rawScene(SCENE).frames[0];
  const sizeOf = (prefix) => frame1.annotations.find((a) => a.instanceToken.startsWith(prefix)).size; // [width, length, height]

  // ======================================================================== the flow, 1536×700
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    const read = () => s.page.evaluate(READ);
    const fieldLabel = (f) => s.page.locator(`input[data-field="${f}"]`).locator('xpath=..');
    const shot = async (name) => { await s.wait(250); await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 86 }); };
    const [W, L] = sizeOf(RACK);
    await s.edit(RACK);
    let r = await read();
    check('D-01 the editor is open; nothing is lit before a size field is touched', r.editing && r.field === null && r.label === null && !r.views.side.lit && !r.views.front.lit, r);
    check('D-02 the Width tooltip: left to right, as long as the sky (front) edge', /Width of the box, metres: from its left side to its right — as long as the sky \(front\) edge/.test(r.titles.width || ''), r.titles.width);
    check('D-03 the Length tooltip: back to front, the edges that run back from the sky edge', /Length of the box, metres: from its back to its front — the edges that run back from the sky \(front\) edge/.test(r.titles.length || ''), r.titles.length);

    // ---- hover Width
    await fieldLabel('width').hover(); await s.wait(300);
    r = await read();
    check(`D-04 hover Width: the top view lights two edges, each as long as the rack's width in the file (${W} m)`, r.field === 'width' && r.lines.length === 2 && r.lines.every((m) => Math.abs(m - W) < 0.001), { field: r.field, lines: r.lines });
    check('D-05 one of the two is the sky (front) edge — "Width = the length of the sky edge"', r.oneIsFront, r.oneIsFront);
    check(`D-06 its name: "Width ${W.toFixed(2)} m", inside the view, not on the box, not over the rotate knob / name tag / compass / legend / scale, not cut`, r.label === `Width ${W.toFixed(2)} m` && r.labelInside && r.labelOnBox === false && !r.labelOverKnob && r.labelOver.length === 0 && r.labelCut === false, { label: r.label, inside: r.labelInside, onBox: r.labelOnBox, knob: r.labelOverKnob, over: r.labelOver });
    check('D-07 the front view lights its top and bottom edges (as long as the width) and its size line; the side view nothing', r.views.front.lit && r.views.front.lines.length === 2 && r.views.front.lines.every((m) => Math.abs(m - W) < 0.001) && r.views.front.sizeLit && !r.views.side.lit && !r.views.side.sizeLit, r.views);
    await shot('d_1536_rack_width');

    // ---- leave
    await s.page.mouse.move(5, 5); await s.wait(300);
    r = await read();
    check('D-08 pointer away: nothing lit', r.field === null && r.label === null && !r.views.front.lit && !r.views.front.sizeLit);

    // ---- focus Length (click into it)
    await s.page.locator('input[data-field="length"]').click(); await s.page.mouse.move(5, 5); await s.wait(300);
    r = await read();
    check(`D-09 Length focused (pointer away): the two side edges, each ${L} m; the side view lights; "Length ${L.toFixed(2)} m"`, r.activeField === 'length' && r.field === 'length' && r.lines.every((m) => Math.abs(m - L) < 0.001) && !r.oneIsFront && r.views.side.lit && r.views.side.lines.every((m) => Math.abs(m - L) < 0.001) && !r.views.front.lit && r.label === `Length ${L.toFixed(2)} m`, { field: r.field, lines: r.lines, side: r.views.side, label: r.label });
    check('D-10 the Length name: inside, not on the box, not over the knob or other text', r.labelInside && r.labelOnBox === false && !r.labelOverKnob && r.labelOver.length === 0, { onBox: r.labelOnBox, over: r.labelOver });
    await shot('d_1536_rack_length');
    // hover Width while Length is focused: the pointer wins; leaving goes back to Length
    await fieldLabel('width').hover(); await s.wait(300);
    check('D-11 hover Width while Length is being typed in: Width is lit (the pointer wins)', (await read()).field === 'width');
    await s.page.mouse.move(5, 5); await s.wait(300);
    check('D-12 pointer away again: back to Length (still focused)', (await read()).field === 'length');
    // typing previews the size: the edges and the name follow before anything is stored
    await s.page.keyboard.type('2'); await s.wait(600);
    r = await read();
    check('D-13 typing "2" in Length: the edges and the name follow the preview (2.00 m), nothing stored', r.label === 'Length 2.00 m' && r.lines.every((m) => Math.abs(m - 2) < 0.001) && Object.keys(await s.edits()).length === 0, { label: r.label, lines: r.lines });
    await s.page.keyboard.press('Escape'); await s.wait(500);
    r = await read();
    check('D-14 Escape in the field: the number goes back, the field is left, nothing lit — and the editor is still open', r.editing && r.activeField === null && r.field === null && r.label === null && Object.keys(await s.edits()).length === 0, { editing: r.editing, field: r.field, active: r.activeField });

    // ---- other fields light nothing
    for (const f of ['height', 'heading', 'lift']) {
      await fieldLabel(f).hover(); await s.wait(250);
      r = await read();
      check(`D-15 hover ${f}: nothing lit`, r.field === null && !r.views.side.lit && !r.views.front.lit, r.field);
    }

    // ---- the editor closes while hovered: nothing stays lit when it opens again
    await fieldLabel('width').hover(); await s.wait(250);
    await s.page.keyboard.press('Escape'); await s.wait(1200);
    await s.page.mouse.move(5, 5);
    await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read();
    check('D-16 closed while Width was hovered, opened again: nothing lit', r.editing && r.field === null && !r.views.front.lit, r.field);

    // ---- the bus (long, oblique): the edges are its own whatever the angle
    await s.page.keyboard.press('Escape'); await s.wait(1200);
    await s.edit(BUS);
    const [bw, bl] = sizeOf(BUS);
    for (const [f, m] of [['width', bw], ['length', bl]]) {
      await fieldLabel(f).hover(); await s.wait(300);
      r = await read();
      check(`D-17 bus (32.6°), hover ${f}: edges ${m} m, name inside / clear`, r.field === f && r.lines.every((x) => Math.abs(x - m) < 0.001) && r.labelInside && r.labelOnBox === false && !r.labelOverKnob && r.labelOver.length === 0, { lines: r.lines, label: r.label, onBox: r.labelOnBox, knob: r.labelOverKnob, over: r.labelOver });
      await shot(`d_1536_bus_${f}`);
    }
    check('D-18 no page errors', s.errors.length === 0, s.errors);
    await s.page.context().close();
  }

  // ======================================================================== widths × layouts × boxes
  for (const [w, h] of WINDOWS) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load();
    const read = () => s.page.evaluate(READ);
    for (const id of [RACK, BUS]) {
      await s.edit(id);
      for (const layout of ['focus', 'split']) {
        for (const f of ['width', 'length']) {
          await s.page.locator(`input[data-field="${f}"]`).locator('xpath=..').hover(); await s.wait(300);
          const r = await read();
          check(`D-W ${w}x${h} ${id} ${layout} ${f}: lit, name inside the view, not on the box, clear of the knob / name tag / compass / legend / scale, not cut`,
            r.field === f && r.lines.length === 2 && r.label !== null && r.labelInside && r.labelOnBox === false && !r.labelOverKnob && r.labelOver.length === 0 && r.labelCut === false,
            { label: r.label, inside: r.labelInside, onBox: r.labelOnBox, knob: r.labelOverKnob, over: r.labelOver });
          if ((w === 1024 && id === RACK) || (w === 1536 && layout === 'split')) { await s.wait(200); await s.page.screenshot({ path: path.join(OUT, `d_${w}_${layout}_${id === RACK ? 'rack' : 'bus'}_${f}.jpg`), type: 'jpeg', quality: 86 }); }
        }
        await s.page.mouse.move(5, 5); await s.wait(200);
        await s.page.keyboard.press('v'); await s.wait(2200);
      }
      await s.page.keyboard.press('Escape'); await s.wait(1200);
    }
    check(`D-W ${w}x${h} no page errors`, s.errors.length === 0, s.errors);
    await s.page.context().close();
  }

  await browser.close();
  process.exit(finish('d') > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
