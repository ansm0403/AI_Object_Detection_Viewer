// MOCK-UPS, not a check (2026-12-02): where the side / front views of F11 could sit,
// drawn ON the real app (production build on :3100) and photographed. Nothing in the
// source is changed: the top-view editor is resized by script after it has opened and
// the proposed views are added as elements with inline styles. The points in the
// mock views are REAL — computed here from the shipped files with plain JS (not with
// the app's lib/), for the box that is open in the editor.
//   usage: node mock.js <repoRoot> <outDir>
//   MOCK=ABC picks the layouts (default: all).
const { launch, open, OUT, fs, path, INIT, bind, rawScene, REPO } = require('../../F10/checks/lib10');

const SCENE = 'scene-0916';
const lines = [];
const say = (label, value = '') => {
  const v = typeof value === 'string' ? value : JSON.stringify(value);
  const line = `${label}${v !== '' ? `  ->  ${v}` : ''}`;
  lines.push(line);
  console.log(line);
};

// ---- the points around a box, in the box's own axes (front, left, up) ----------
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotate = (q, v) => { const u = [q[1], q[2], q[3]]; const t = cross(u, v).map((n) => 2 * n); const c = cross(u, t); return [v[0] + q[0] * t[0] + c[0], v[1] + q[0] * t[1] + c[1], v[2] + q[0] * t[2] + c[2]]; };
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const globalPoints = new Map();
const pointsOf = (frame) => {
  if (!globalPoints.has(frame.token)) {
    const file = JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${SCENE}/points/${frame.token}.json`), 'utf-8'));
    const L = file.lidar; const out = [];
    for (let i = 0; i + 2 < L.points.length; i += 3) {
      const ego = add(rotate(L.calibratedSensor.rotation, [L.points[i], L.points[i + 1], L.points[i + 2]]), L.calibratedSensor.translation);
      out.push(add(rotate(L.egoPose.rotation, ego), L.egoPose.translation));
    }
    globalPoints.set(frame.token, out);
  }
  return globalPoints.get(frame.token);
};
/** The box (by the start of its id) of a frame, and the points within `reach` metres of it in its own axes. */
const boxWithPoints = (frameNumber, idPrefix, reach = 4) => {
  const frame = rawScene(SCENE).frames[frameNumber - 1];
  const a = frame.annotations.find((x) => x.instanceToken.startsWith(idPrefix));
  const [w, l, h] = a.size;
  const pts = []; let inside = 0;
  for (const g of pointsOf(frame)) {
    const d = rotate(conj(a.rotation), sub(g, a.translation));
    if (Math.abs(d[0]) > l / 2 + reach || Math.abs(d[1]) > w / 2 + reach || Math.abs(d[2]) > h / 2 + reach) continue;
    const isIn = Math.abs(d[0]) <= l / 2 && Math.abs(d[1]) <= w / 2 && Math.abs(d[2]) <= h / 2;
    if (isIn) inside += 1;
    pts.push([Number(d[0].toFixed(3)), Number(d[1].toFixed(3)), Number(d[2].toFixed(3)), isIn ? 1 : 0]);
  }
  return { id: a.instanceToken, length: l, width: w, height: h, pts, inside };
};

// ---- in the page ---------------------------------------------------------------
/**
 * Lay the proposed views next to (or under) the top view.
 *   layout 'A' = two views in a column on the right when the editor is at least 600 px wide, else in a strip below
 *   layout 'B' = two views in a strip below, always
 *   layout 'C' = ONE view with a Side | Front switch (column when wide, strip when narrow)
 *   edited     = metres the box is taller than its label (draws the label as a dashed outline), or 0
 */
const DRAW = ({ layout, box, edited = 0, shown = 'side' }) => {
  const section = document.querySelector('section[aria-label="Top view"]');
  const root = section.firstElementChild;
  section.querySelectorAll('[data-mock]').forEach((e) => e.remove());
  root.style.width = ''; root.style.height = '';
  const W = section.clientWidth; const H = section.clientHeight; const GAP = 8;
  const wide = W >= 600;
  const column = layout !== 'B' && wide;
  const col = Math.max(240, Math.min(320, Math.round(W * 0.28)));
  const strip = Math.max(170, Math.min(220, Math.round(H * 0.36)));
  const cells = [];
  if (column) {
    root.style.width = `${W - col - GAP}px`;
    if (layout === 'C') cells.push({ kind: shown, left: W - col, top: 0, width: col, height: H });
    else {
      const h = Math.floor((H - GAP) / 2);
      cells.push({ kind: 'side', left: W - col, top: 0, width: col, height: h });
      cells.push({ kind: 'front', left: W - col, top: h + GAP, width: col, height: H - h - GAP });
    }
  } else {
    root.style.height = `${H - strip - GAP}px`;
    if (layout === 'C') cells.push({ kind: shown, left: 0, top: H - strip, width: W, height: strip });
    else {
      const w = Math.floor((W - GAP) / 2);
      cells.push({ kind: 'side', left: 0, top: H - strip, width: w, height: strip });
      cells.push({ kind: 'front', left: w + GAP, top: H - strip, width: W - w - GAP, height: strip });
    }
  }
  const NS = 'http://www.w3.org/2000/svg';
  const out = [];
  for (const cell of cells) {
    const side = cell.kind === 'side';
    const extent = side ? box.length : box.width; // what the view shows across
    const depth = side ? box.width : box.length; // what it looks along
    const el = document.createElement('div');
    el.setAttribute('data-mock', cell.kind);
    el.style.cssText = `position:absolute;left:${cell.left}px;top:${cell.top}px;width:${cell.width}px;height:${cell.height}px;overflow:hidden;border-radius:8px;border:1px solid #27272a;background:#0a0a0a;user-select:none`;
    const w = cell.width - 2; const h = cell.height - 2;
    // fitted to the box: the box plus a margin on every side, the name tag and the legend kept clear
    const margin = Math.max(0.5, Math.min(1.5, 0.3 * Math.max(extent, box.height)));
    const mpp = Math.max((extent + 2 * margin) / w, (box.height + 2 * margin) / Math.max(40, h - 56));
    const cx = w / 2; const cy = h / 2 + 4;
    const X = (m) => cx + m / mpp; const Y = (m) => cy - m / mpp;
    const canvas = document.createElement('canvas');
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    canvas.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px`;
    const g = canvas.getContext('2d'); g.setTransform(ratio, 0, 0, ratio, 0, 0);
    let drawn = 0; let yellow = 0;
    const marked = [];
    g.fillStyle = 'rgba(125, 211, 252, 0.6)';
    for (const [f, l, u, isIn] of box.pts) {
      const across = side ? f : l; const along = side ? l : f;
      if (Math.abs(along) > depth / 2 + 0.3) continue; // a slab as deep as the box (+0.3 m): a neighbour's points are not drawn
      const x = X(across); const y = Y(u);
      if (x < -2 || y < -2 || x > w + 2 || y > h + 2) continue;
      drawn += 1;
      if (isIn) { marked.push(x, y); yellow += 1; continue; }
      g.fillRect(x - 1, y - 1, 2, 2);
    }
    g.fillStyle = '#fde047';
    for (let i = 0; i < marked.length; i += 2) g.fillRect(marked[i] - 1.5, marked[i + 1] - 1.5, 3, 3);
    el.appendChild(canvas);

    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    svg.style.cssText = 'position:absolute;left:0;top:0';
    const mk = (name, attrs) => { const n = document.createElementNS(NS, name); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); svg.appendChild(n); return n; };
    const left = X(-extent / 2); const right = X(extent / 2); const top = Y(box.height / 2); const bottom = Y(-box.height / 2);
    if (edited) mk('rect', { x: left, y: Y(box.height / 2 - edited), width: right - left, height: bottom - Y(box.height / 2 - edited), fill: 'none', stroke: '#a1a1aa', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' });
    mk('rect', { x: left, y: top, width: right - left, height: bottom - top, fill: 'rgba(255,255,255,0.07)', stroke: '#ffffff', 'stroke-width': 2 });
    // the front of the box: its right edge in the side view (the front view looks AT the front)
    if (side) mk('line', { x1: right, y1: top, x2: right, y2: bottom, stroke: '#38bdf8', 'stroke-width': 4 });
    for (const y of [top, bottom]) mk('rect', { x: (left + right) / 2 - 4, y: y - 4, width: 8, height: 8, fill: '#e4e4e7', stroke: '#18181b', 'stroke-width': 1 });
    el.appendChild(svg);

    const tag = (text, css) => { const t = document.createElement('span'); t.innerHTML = text; t.style.cssText = `position:absolute;z-index:2;pointer-events:none;border-radius:4px;padding:2px 6px;font-size:10px;line-height:15px;white-space:nowrap;background:rgba(9,9,11,.7);box-shadow:0 0 0 1px #3f3f46;${css}`; el.appendChild(t); return t; };
    const name = tag(side ? 'Side view' : 'Front view', 'top:8px;left:8px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:#d4d4d8');
    const dims = tag(side ? `length ${box.length.toFixed(2)} × height ${box.height.toFixed(2)} m` : `width ${box.width.toFixed(2)} × height ${box.height.toFixed(2)} m`, 'bottom:8px;left:8px;color:#a1a1aa;font-variant-numeric:tabular-nums');
    let hint = null;
    if (side || layout === 'C') hint = tag(side ? 'front of the box →' : 'seen from the front', 'top:8px;right:8px;color:#d4d4d8;font-weight:500');
    if (layout === 'C') {
      // the switch between the two views (C only), under the name tag
      const sw = document.createElement('span');
      sw.setAttribute('data-mock-switch', '1');
      sw.style.cssText = 'position:absolute;z-index:2;top:32px;left:8px;display:inline-flex;border-radius:5px;overflow:hidden;box-shadow:0 0 0 1px #52525b;font-size:11px;line-height:18px';
      sw.innerHTML = ['side', 'front'].map((k) => `<span style="padding:0 7px;${k === cell.kind ? 'background:rgba(14,165,233,.2);color:#bae6fd' : 'background:rgba(39,39,42,.7);color:#a1a1aa'}">${k === 'side' ? 'Side' : 'Front'}</span>`).join('');
      el.appendChild(sw);
    }
    section.appendChild(el);
    const r = (t) => (t ? t.getBoundingClientRect() : null);
    const tagsOverlap = hint ? r(name).right + 4 > r(hint).left : false;
    const insideCell = [name, dims, hint].filter(Boolean).every((t) => r(t).left >= el.getBoundingClientRect().left && r(t).right <= el.getBoundingClientRect().right);
    out.push({ view: cell.kind, size: `${cell.width}x${cell.height}`, boxPx: `${Math.round(right - left)}x${Math.round(bottom - top)}`, cmPerPixel: Number((mpp * 100).toFixed(1)), pointsDrawn: drawn, pointsInside: yellow, tagsOverlap, tagsInsideCell: insideCell });
  }
  // the first view also says how it is operated — only where it fits (like the top view's own legend)
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const top = root.getBoundingClientRect();
    const legend = root.querySelector('[data-part="legend"]');
    const keys = root.querySelector('[data-part="legend-keys"]');
    resolve({
      editor: `${W}x${H}`,
      arrangement: column ? 'column' : 'strip',
      topView: `${Math.round(top.width)}x${Math.round(top.height)}`,
      topViewHasOperatingHints: !!keys,
      topViewLegend: legend ? `${Math.round(legend.getBoundingClientRect().width)}x${Math.round(legend.getBoundingClientRect().height)}` : null,
      topViewBoxPx: (() => { const b = root.querySelector('[data-part="box"]'); if (!b) return null; const q = b.getBoundingClientRect(); return `${Math.round(q.width)}x${Math.round(q.height)}`; })(),
      topViewBoxInside: (() => { const b = root.querySelector('[data-part="box"]'); if (!b) return null; const q = b.getBoundingClientRect(); return q.left >= top.left && q.right <= top.right && q.top >= top.top && q.bottom <= top.bottom; })(),
      views: out,
      pageScrolls: document.documentElement.scrollHeight > document.documentElement.clientHeight,
      sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    });
  })));
};

const SIZES = [[1536, 700], [1280, 720], [1024, 768]];
const BETWEEN = [[1400, 700], [1152, 720]];
const ONLY = process.env.MOCK || 'ABC';
const FRAME = 1;
const BOXES = { truck: '7a770e', car: '34daad', person: 'fd4862', bus: '8a26f7' };

(async () => {
  const browser = await launch();
  const start = async (width, height, idPrefix) => {
    const s = bind(await open(browser, { width, height, init: INIT }));
    await s.load();
    await s.row(idPrefix).click(); await s.wait(900);
    await s.page.keyboard.press('e'); await s.wait(2200);
    const shot = async (name) => { await s.parkMouse(); await s.wait(250); await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 86 }); };
    return { ...s, shot };
  };
  const truck = boxWithPoints(FRAME, BOXES.truck);
  say('the box of the mock-ups', { id: truck.id.slice(0, 6), length: truck.length, width: truck.width, height: truck.height, pointsInside: truck.inside });

  for (const layout of ['A', 'B', 'C']) {
    if (!ONLY.includes(layout)) continue;
    for (const [w, h] of SIZES) {
      const s = await start(w, h, BOXES.truck);
      const tag = `${w}x${h}`;
      say(`${layout} ${tag} focus`, await s.page.evaluate(DRAW, { layout, box: truck }));
      await s.shot(`${layout}_${tag}_focus`);
      await s.page.keyboard.press('v'); await s.wait(2200);
      say(`${layout} ${tag} split`, await s.page.evaluate(DRAW, { layout, box: truck }));
      await s.shot(`${layout}_${tag}_split`);
      if (layout === 'C') {
        say(`${layout} ${tag} split, Front chosen`, await s.page.evaluate(DRAW, { layout, box: truck, shown: 'front' }));
        await s.shot(`${layout}_${tag}_split_front`);
      }
      await s.page.context().close();
    }
  }

  if (ONLY.includes('A')) {
    // widths BETWEEN the three (a layout that depends on the width breaks there first)
    for (const [w, h] of BETWEEN) {
      const s = await start(w, h, BOXES.truck);
      const tag = `${w}x${h}`;
      say(`A ${tag} focus (between)`, await s.page.evaluate(DRAW, { layout: 'A', box: truck }));
      await s.shot(`A_${tag}_focus`);
      await s.page.keyboard.press('v'); await s.wait(2200);
      say(`A ${tag} split (between)`, await s.page.evaluate(DRAW, { layout: 'A', box: truck }));
      await s.shot(`A_${tag}_split`);
      // the existing "3D view" button pressed twice in a row: the layout is back where it was
      await s.page.locator('button[aria-label="3D view next to the top view"]').dblclick(); await s.wait(2200);
      say(`A ${tag} after a double click on "3D view"`, await s.page.evaluate(DRAW, { layout: 'A', box: truck }));
      await s.page.context().close();
    }
    // other boxes: an ordinary car (few points), a pedestrian, the longest box, and an edited box
    for (const [name, prefix] of [['car', BOXES.car], ['person', BOXES.person], ['bus', BOXES.bus]]) {
      const box = boxWithPoints(FRAME, prefix);
      for (const [w, h] of [[1536, 700], [1024, 768]]) {
        const s = await start(w, h, prefix);
        say(`A ${w}x${h} focus, ${name} (${box.length.toFixed(2)} x ${box.width.toFixed(2)} x ${box.height.toFixed(2)} m, ${box.inside} points inside)`, await s.page.evaluate(DRAW, { layout: 'A', box }));
        await s.shot(`A_${w}x${h}_focus_${name}`);
        if (w === 1024) {
          await s.page.keyboard.press('v'); await s.wait(2200);
          say(`A ${w}x${h} split, ${name}`, await s.page.evaluate(DRAW, { layout: 'A', box }));
          await s.shot(`A_${w}x${h}_split_${name}`);
        }
        await s.page.context().close();
      }
    }
    {
      const s = await start(1536, 700, BOXES.truck);
      say('A 1536x700 focus, the box 0.4 m taller than its label', await s.page.evaluate(DRAW, { layout: 'A', box: { ...truck, height: truck.height + 0.4, pts: truck.pts.map(([f, l, u, i]) => [f, l, u - 0.2, i]) }, edited: 0.4 }));
      await s.shot('A_1536x700_focus_edited');
      await s.page.context().close();
    }
  }
  fs.writeFileSync(path.join(OUT, 'mock.txt'), lines.join('\n') + '\n');
  await browser.close();
})();
