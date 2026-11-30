// F10 (3D detection results), design phase (2026-11-30): MOCK-UPS drawn on the real app.
// Nothing in the app is changed. The production build (:3100) is opened, and
//  - real model boxes (a public result file, NOT in the repository) are put into the running
//    three.js scene and into the camera photo's SVG, coloured by a real matching (centre distance,
//    the benchmark's rule) computed here from the shipped labels;
//  - the texts of the header, the filter bar, the list and the panel are replaced in the DOM.
//   usage: node mock.js <repoRoot> <outDir> <result.json> [screens: e.g. A,B,C,D,E]
const { launch, open, OUT, REPO, SEL, fs, path } = require('../../fix-usage/checks/lib');
const RESULT = process.argv[4];
const WANT = (process.argv[5] || 'A,B,C,D,E').split(',');
const SCENE = 'scene-0916';
const FRAME = 19;
const MIN_SCORE = 0.3;
const MATCH_M = 2;
const FILE_NAME = 'megvii_val.json';
// Scene numbers at these rules, from the reference calculation (../2026-11-30_measure/reference_megvii_mini4.txt)
const SCENE_NUMBERS = { found: 1534, missed: 370, falseAlarm: 240, labels: 1904, modelBoxes: 1774, precision: 86, recall: 81, map: 72, mapClasses: 6 };
const FILE_NUMBERS = { found: 3607, missed: 1224, falseAlarm: 625, labels: 4831, precision: 85, recall: 75, frames: 162 };
const SCENE_ROWS = [['scene-0103', 78, '1,166/1,489'], ['scene-0553', 57, '595/1,040'], ['scene-0796', 78, '312/398'], ['scene-0916', 81, '1,534/1,904']];
const AP_ROWS = [['car', 1183, 0.865, 0.18], ['truck', 79, 0.825, 0.19], ['bus', 33, 0.983, 0.20], ['pedestrian', 397, 0.853, 0.17], ['motorcycle', 197, 0.744, 0.19], ['bicycle', 15, 0.067, 0.25]];

const say = (...a) => console.log(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));

// ---------------------------------------------------------------- data (Node side)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotate = (q, v) => { const u = [q[1], q[2], q[3]]; const t = cross(u, v).map((n) => 2 * n); const c = cross(u, t); return [v[0] + q[0] * t[0] + c[0], v[1] + q[0] * t[1] + c[1], v[2] + q[0] * t[2] + c[2]]; };
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const globalToEgo = (p, ego) => rotate(conj(ego.rotation), sub(p, ego.translation));
const globalToThree = (p, ego) => { const e = globalToEgo(p, ego); return [-e[1], e[2], -e[0]]; };
const EDGES = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const cornersGlobal = (box) => {
  const [w, l, h] = box.size; const out = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const local = rotate(box.rotation, [(sx * l) / 2, (sy * w) / 2, (sz * h) / 2]);
    out.push([box.translation[0] + local[0], box.translation[1] + local[1], box.translation[2] + local[2]]);
  }
  return out;
};
const edges3 = (box, ego) => { const c = cornersGlobal(box).map((p) => globalToThree(p, ego)); return EDGES.flatMap(([a, b]) => [...c[a], ...c[b]]); };
const dashed = (flat, on = 0.4, off = 0.28) => {
  const out = [];
  for (let i = 0; i < flat.length; i += 6) {
    const a = flat.slice(i, i + 3); const b = flat.slice(i + 3, i + 6);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let s = 0; s < len; s += on + off) out.push(...at(s / len), ...at(Math.min(len, s + on) / len));
  }
  return out;
};
/** Pixel corners of a box in one camera's photo, or null when a corner is behind the lens. */
const projectCorners = (box, cam) => {
  const K = cam.calibratedSensor.cameraIntrinsic; const out = [];
  for (const p of cornersGlobal(box)) {
    const e = globalToEgo(p, cam.egoPose);
    const c = rotate(conj(cam.calibratedSensor.rotation), sub(e, cam.calibratedSensor.translation));
    if (c[2] < 0.5) return null;
    out.push([(K[0][0] * c[0]) / c[2] + K[0][2], (K[1][1] * c[1]) / c[2] + K[1][2]]);
  }
  return out;
};
const NAME = { 'movable_object.barrier': 'barrier', 'vehicle.bicycle': 'bicycle', 'vehicle.bus.bendy': 'bus', 'vehicle.bus.rigid': 'bus', 'vehicle.car': 'car', 'vehicle.construction': 'construction_vehicle', 'vehicle.motorcycle': 'motorcycle', 'human.pedestrian.adult': 'pedestrian', 'human.pedestrian.child': 'pedestrian', 'human.pedestrian.construction_worker': 'pedestrian', 'human.pedestrian.police_officer': 'pedestrian', 'movable_object.trafficcone': 'traffic_cone', 'vehicle.trailer': 'trailer', 'vehicle.truck': 'truck' };
const RANGE = { car: 50, truck: 50, bus: 50, trailer: 50, construction_vehicle: 50, pedestrian: 40, motorcycle: 40, bicycle: 40, traffic_cone: 30, barrier: 30 };
const CLASS_COLOR = { car: '#fca5a5', pedestrian: '#86efac', bicycle: '#fde047', truck: '#fdba74', bus: '#c4b5fd', motorcycle: '#f9a8d4', trailer: '#94a3b8', barrier: '#94a3b8', traffic_cone: '#94a3b8', construction_vehicle: '#94a3b8' };

const raw = JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${SCENE}/frames.json`), 'utf-8'));
const frame = raw.frames[FRAME - 1];
const fileBoxes = JSON.parse(fs.readFileSync(RESULT, 'utf-8')).results[frame.token];
const ego = frame.egoPose;
const dist = (t) => Math.hypot(t[0] - ego.translation[0], t[1] - ego.translation[1]);

const labels = frame.annotations.map((a) => {
  const name = NAME[a.category] || null;
  const d = dist(a.translation);
  const why = !name ? 'class not scored' : d >= RANGE[name] ? `beyond ${RANGE[name]} m` : a.numLidarPts === 0 ? 'no LiDAR points' : null;
  return { id: a.instanceToken, name: name || a.category.split('.').pop(), scored: !why, why, d, box: a, center3: globalToThree(a.translation, ego), outcome: why ? 'not-scored' : 'missed' };
});
const preds = fileBoxes.map((b, index) => {
  const d = dist(b.translation);
  return { id: `det3d:${index}`, name: b.detection_name, score: b.detection_score, d, box: b, scored: d < RANGE[b.detection_name], outcome: 'false-alarm' };
}).filter((p) => p.score >= MIN_SCORE);
// the benchmark's matching: highest score first, the nearest unmatched label of the same class, closer than the threshold
for (const p of [...preds].filter((x) => x.scored).sort((a, b) => b.score - a.score)) {
  let best = null; let min = Infinity;
  for (const l of labels) {
    if (!l.scored || l.name !== p.name || l.matched) continue;
    const dd = Math.hypot(l.box.translation[0] - p.box.translation[0], l.box.translation[1] - p.box.translation[1]);
    if (dd < min) { min = dd; best = l; }
  }
  if (best && min < MATCH_M) { best.matched = p; best.outcome = 'found'; p.outcome = 'found'; p.label = best; p.off = min; }
  else { p.nearest = best ? { d: min, name: best.name } : null; }
}
for (const p of preds) if (!p.scored) p.outcome = 'not-scored';
const count = (list, o) => list.filter((x) => x.outcome === o).length;
const frameCounts = { found: count(labels, 'found'), missed: count(labels, 'missed'), falseAlarm: count(preds, 'false-alarm'), notScored: count(labels, 'not-scored') + count(preds, 'not-scored') };
say(`frame ${FRAME} of ${SCENE}: labels ${labels.length} (scored ${labels.filter((l) => l.scored).length}), model boxes ≥ ${MIN_SCORE}: ${preds.length} →`, frameCounts);

// the false alarm the mock "selects": the highest-scoring one that the front or a side camera sees
const cams = frame.cameras;
const visibleIn = (box) => cams.map((cam) => ({ cam, c: projectCorners(box, cam) })).filter((x) => x.c && x.c.some(([u, v]) => u > 60 && u < 1540 && v > 40 && v < 860));
const falseAlarms = preds.filter((p) => p.outcome === 'false-alarm').sort((a, b) => b.score - a.score);
const selected = falseAlarms.find((p) => visibleIn(p.box).some((x) => x.cam.channel === 'CAM_FRONT')) || falseAlarms[0];
say('selected false alarm:', { name: selected.name, score: selected.score.toFixed(2), d: selected.d.toFixed(1), nearest: selected.nearest, cams: visibleIn(selected.box).map((x) => x.cam.channel) });

const OUTCOME = { found: '#34d399', missed: '#fb7185', 'false-alarm': '#fbbf24', 'not-scored': '#71717a' };
const scene3d = (variant, withSelection) => {
  const groups = [];
  const add = (color, flat, opacity = 1) => { if (flat.length) groups.push({ color, flat, opacity }); };
  const of = (o, dash) => preds.filter((p) => p.outcome === o && !(withSelection && p === selected)).flatMap((p) => (dash ? dashed(edges3(p.box, ego)) : edges3(p.box, ego)));
  if (variant === 'dashed') { add(OUTCOME.found, of('found', true)); add(OUTCOME['false-alarm'], of('false-alarm', true)); add(OUTCOME['not-scored'], of('not-scored', true)); }
  if (variant === 'solid') { add('#a78bfa', of('found', false)); add('#a78bfa', of('false-alarm', false)); add('#a78bfa', of('not-scored', false), 0.45); }
  if (variant === 'fa-only') { add(OUTCOME['false-alarm'], of('false-alarm', true)); }
  if (withSelection) add('#ffffff', variant === 'solid' ? edges3(selected.box, ego) : dashed(edges3(selected.box, ego), 0.5, 0.18));
  return { groups, labels: labels.map((l) => ({ p: l.center3, color: OUTCOME[l.outcome] })) };
};
const photo = (mode, withSelection) => {
  const cam = cams.find((c) => c.channel === 'CAM_FRONT');
  const lines = [];
  const wire = (box, color, width, dash) => { const c = projectCorners(box, cam); if (!c) return; if (!c.some(([u, v]) => u > 0 && u < 1600 && v > 0 && v < 900)) return; for (const [a, b] of EDGES) lines.push({ a: c[a], b: c[b], color, width, dash }); };
  const rect = (box, color) => { const c = projectCorners(box, cam); if (!c) return; const xs = c.map((p) => p[0]); const ys = c.map((p) => p[1]); const x0 = Math.max(0, Math.min(...xs)); const x1 = Math.min(1600, Math.max(...xs)); const y0 = Math.max(0, Math.min(...ys)); const y1 = Math.min(900, Math.max(...ys)); if (x1 - x0 < 4 || y1 - y0 < 4) return; lines.push({ rect: [x0, y0, x1 - x0, y1 - y0], color }); };
  for (const l of labels) rect(l.box, OUTCOME[l.outcome]);
  if (mode === 'all') for (const p of preds) if (!(withSelection && p === selected)) wire(p.box, OUTCOME[p.outcome], 1.3, false);
  if (mode !== 'none' && withSelection) wire(selected.box, '#ffffff', 2, false);
  return lines;
};
const rowsData = [
  ...labels.filter((l) => l.outcome === 'missed').sort((a, b) => a.d - b.d).map((l) => ({ kind: 'missed', name: l.name, d: l.d, score: null, id: l.id.slice(0, 6) })),
  ...falseAlarms.map((p) => ({ kind: 'false-alarm', name: p.name, d: p.d, score: p.score, id: 'model', selected: p === selected })),
  ...labels.filter((l) => l.outcome === 'found').sort((a, b) => a.d - b.d).map((l) => ({ kind: 'found', name: l.name, d: l.d, score: l.matched.score, id: l.id.slice(0, 6) })),
  ...labels.filter((l) => l.outcome === 'not-scored').sort((a, b) => a.d - b.d).map((l) => ({ kind: 'not-scored', name: l.name, d: l.d, score: null, id: l.id.slice(0, 6) })),
];

// ---------------------------------------------------------------- in the page
const INIT = () => {
  const target = new EventTarget();
  window.__THREE_DEVTOOLS__ = target; window.__renderers = []; window.__scenes = [];
  target.addEventListener('observe', (e) => { if (e.detail && e.detail.isWebGLRenderer) window.__renderers.push(e.detail); if (e.detail && e.detail.isScene) window.__scenes.push(e.detail); });
};
const DRAW3D = (spec) => {
  const scene = window.__scenes[window.__scenes.length - 1];
  const wires = [];
  scene.traverse((o) => { if (o.isLineSegments && o.material && o.material.isLineBasicMaterial && !o.userData.mock) wires.push(o); });
  const wire = wires[0];
  const LineSegments = wire.constructor; const Material = wire.material.constructor;
  const Attribute = wire.geometry.attributes.position.constructor;
  const Geometry = Object.getPrototypeOf(wire.geometry.constructor.prototype).constructor;
  const Group = Object.getPrototypeOf(scene.constructor.prototype).constructor;
  const Vector = wire.position.constructor;
  if (window.__pred) { scene.remove(window.__pred); window.__pred.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); window.__pred = null; }
  // the label boxes: colour by the 3D outcome (found by position — the wires have no names)
  let recoloured = 0;
  for (const w of wires) {
    const p = new Vector(); w.getWorldPosition(p);
    let best = null; let min = 0.6;
    for (const l of spec.labels) { const d = Math.hypot(l.p[0] - p.x, l.p[1] - p.y, l.p[2] - p.z); if (d < min) { min = d; best = l; } }
    if (best) { w.material.color.set(best.color); recoloured += 1; }
  }
  const root = new Group();
  for (const g of spec.groups) {
    const geometry = new Geometry(); geometry.setAttribute('position', new Attribute(new Float32Array(g.flat), 3));
    const object = new LineSegments(geometry, new Material({ color: g.color, transparent: g.opacity < 1, opacity: g.opacity }));
    object.userData.mock = true; root.add(object);
  }
  scene.add(root); window.__pred = root;
  return { recoloured, wires: wires.length, groups: spec.groups.length };
};
const DRAW_PHOTO = ([lines, legend]) => {
  const cam = document.querySelector('section[aria-label="Camera image"]');
  const svg = cam.querySelector('svg');
  svg.querySelectorAll('rect, polygon, polyline, line, g:not(defs g), text').forEach((e) => e.remove());
  const NS = 'http://www.w3.org/2000/svg';
  for (const l of lines) {
    const el = document.createElementNS(NS, l.rect ? 'rect' : 'line');
    if (l.rect) { el.setAttribute('x', l.rect[0]); el.setAttribute('y', l.rect[1]); el.setAttribute('width', l.rect[2]); el.setAttribute('height', l.rect[3]); el.setAttribute('stroke-dasharray', '5 3'); el.setAttribute('stroke-width', '1.5'); el.setAttribute('stroke-opacity', '0.95'); }
    else { el.setAttribute('x1', l.a[0]); el.setAttribute('y1', l.a[1]); el.setAttribute('x2', l.b[0]); el.setAttribute('y2', l.b[1]); el.setAttribute('stroke-width', String(l.width)); }
    el.setAttribute('fill', 'transparent'); el.setAttribute('stroke', l.color); el.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.appendChild(el);
  }
  const tag = [...cam.querySelectorAll('span')].find((s) => /approx\./.test(s.innerText));
  if (tag) tag.innerHTML = legend;
  return lines.length;
};
/** Replace the texts of the header, the filter bar, the list and the panel by the 3D-results version. */
const MOCK_UI = (d) => {
  const Z = { 900: '#18181b', 800: '#27272a', 700: '#3f3f46', 600: '#52525b', 500: '#71717a', 400: '#a1a1aa', 300: '#d4d4d8', 200: '#e4e4e7', 100: '#f4f4f5' };
  const q = (sel, root = document) => root.querySelector(sel);
  // ---- header: the model chip becomes the model picker; the YOLO report button goes
  const header = q('header');
  const report = [...header.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Report');
  if (report) report.style.display = 'none';
  const chip = [...header.querySelectorAll('span')].find((s) => s.innerText.trim() === 'yolov8n' && s.className.includes('ring-1'));
  if (chip) {
    chip.outerHTML = `<button data-mock="model-picker" type="button" style="display:inline-flex;align-items:center;gap:6px;border-radius:4px;padding:2px 7px;font-size:11px;line-height:16px;color:${Z[200]};background:rgba(56,189,248,.10);box-shadow:inset 0 0 0 1px rgba(56,189,248,.45);white-space:nowrap"><span style="font-size:9px;font-weight:600;letter-spacing:.06em;color:#7dd3fc">3D</span>${d.file}<span style="color:${Z[400]};font-size:9px">▼</span></button>`;
  }
  const headline = q('header [title*="evaluated photos"]');
  if (headline) {
    headline.setAttribute('title', '');
    const spans = headline.querySelectorAll('span.font-semibold');
    if (spans[0]) spans[0].textContent = `${d.scene.precision}%`;
    if (spans[1]) spans[1].textContent = `${d.scene.recall}%`;
  }
  const modeBtn = [...header.querySelectorAll('[aria-label="Mode"] button')].find((b) => b.innerText.trim() === 'Evaluate');
  // ---- filter bar: IoU → match distance; no sample check
  const iou = q('[aria-label="Minimum overlap (IoU)"]');
  if (iou) {
    const group = iou.parentElement;
    const label = group.querySelector('span');
    label.innerHTML = 'Match<span class="hidden xl:inline"> within</span>';
    group.setAttribute('title', '');
    const [on, off] = iou.querySelectorAll('button');
    iou.innerHTML = '';
    for (const v of ['0.5', '1', '2', '4']) { const b = (v === String(d.matchM) ? on : off).cloneNode(true); b.textContent = v; iou.appendChild(b); }
    const tail = group.querySelector('span.text-zinc-500, span[class*="min-[1440px]"]');
    if (tail) { tail.textContent = 'm · centre distance'; tail.className = 'hidden min-[1440px]:inline text-[11px] whitespace-nowrap text-zinc-500'; }
    else group.insertAdjacentHTML('beforeend', `<span style="font-size:11px;color:${Z[500]}">m</span>`);
  }
  const slider = q('input[type="range"]');
  if (slider) { slider.min = '0.1'; slider.value = String(d.minScore); slider.nextElementSibling.textContent = d.minScore.toFixed(2); }
  const sample = q('button[aria-label="Sample check"]'); if (sample) sample.style.display = 'none';
  const chipsRow = [...document.querySelectorAll('span')].find((s) => s.innerText.trim().toUpperCase() === 'CLASSES' && s.className.includes('uppercase'));
  if (chipsRow) {
    const row = chipsRow.parentElement; const proto = row.querySelector('button');
    [...row.querySelectorAll('button')].forEach((b) => b.remove());
    for (const [name, color] of d.classes) { const b = proto.cloneNode(true); b.setAttribute('aria-label', name); b.removeAttribute('title'); b.lastChild.textContent = name; b.querySelector('span').style.backgroundColor = color; row.appendChild(b); }
  }
  const counter = [...document.querySelectorAll('span')].find((s) => /^\d+\/\d+ results$/.test(s.innerText.trim()));
  if (counter) counter.textContent = `${d.rows.length}/${d.rows.length} results`;
  // ---- list: the frame's 3D results
  const list = q('section[aria-label="Objects"]');
  const lis = [...list.querySelectorAll('li')];
  const proto = {};
  for (const li of lis) { const kind = { Missed: 'missed', 'False alarm': 'false-alarm', Found: 'found', 'Not scored': 'not-scored' }[li.querySelector('[role="img"]').getAttribute('aria-label')]; if (kind && !proto[kind]) proto[kind] = li; }
  const ul = list.querySelector('ul');
  ul.innerHTML = '';
  for (const r of d.rows) {
    const li = (proto[r.kind] || proto.found).cloneNode(true);
    li.removeAttribute('data-selected');
    const spans = li.querySelectorAll(':scope > span');
    spans[1].style.backgroundColor = r.color;
    spans[2].textContent = r.name; spans[2].setAttribute('title', r.name);
    spans[3].textContent = `${Math.round(r.d)} m`; spans[3].className = 'text-[11px] text-zinc-500 tabular-nums w-9 text-right shrink-0'; spans[3].setAttribute('title', '');
    spans[4].textContent = r.score === null ? '—' : r.score.toFixed(2); spans[4].className = `text-[11px] tabular-nums w-7 text-right shrink-0 ${r.score === null ? 'text-zinc-600' : 'text-zinc-300'}`;
    spans[5].textContent = r.id; spans[5].setAttribute('title', '');
    if (r.selected && d.select) { li.style.background = 'rgba(56,189,248,.14)'; li.style.boxShadow = 'inset 2px 0 0 #38bdf8'; li.setAttribute('data-mock-selected', '1'); }
    ul.appendChild(li);
  }
  const sel = ul.querySelector('[data-mock-selected]'); if (sel) sel.scrollIntoView({ block: 'center' });
  const h2 = list.querySelector('h2'); if (h2) h2.querySelector('span').textContent = String(d.rows.length);
  const scope = [...list.querySelectorAll('span')].find((s) => /photo$/.test(s.innerText.trim()) && s.className.includes('ring-1'));
  if (scope) { scope.textContent = 'frame · 3D'; scope.setAttribute('title', ''); }
  const kinds = list.querySelectorAll('[aria-label="Outcomes to show"] button');
  [d.frame.missed, d.frame.falseAlarm, d.frame.found, d.frame.notScored].forEach((n, i) => { if (kinds[i]) kinds[i].lastChild.textContent = String(n); });
  const foot = list.querySelector('p span.truncate');
  if (foot) { foot.textContent = `${d.labels} labels · ${d.modelBoxes} model boxes`; foot.setAttribute('title', ''); }
  // ---- 3D view: the legend
  const view = q('section[aria-label="3D view"]');
  const legend = view.querySelector('.absolute.top-8 > span');
  if (legend) {
    const sw = (c, dash) => `<span style="display:inline-block;width:11px;height:9px;border:1.5px ${dash ? 'dashed' : 'solid'} ${c};border-radius:1px"></span>`;
    const item = (html) => `<span style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap">${html}</span>`;
    legend.style.flexWrap = 'wrap'; legend.style.rowGap = '2px';
    legend.innerHTML = d.legend === 'solid'
      ? [item(`${sw('#34d399')}label found`), item(`${sw('#fb7185')}label missed`), item(`${sw('#71717a')}not scored`), item(`${sw('#a78bfa')}model box`)].join('')
      : [item(`${sw('#34d399')}label found`), item(`${sw('#fb7185')}label missed`), item(`${sw('#71717a')}not scored`), item(`<span style="color:${Z[500]}">model:</span>${d.legend === 'fa-only' ? '' : `${sw('#34d399', true)}matched`}${sw('#fbbf24', true)}false alarm`)].join('');
  }
  // ---- panel
  const details = q('section[aria-label="Details"]');
  const head = details.querySelector('h2 + span'); if (head) { head.textContent = `${d.sceneFrames} frames · 3D boxes`; head.setAttribute('title', ''); }
  const selBlock = details.querySelector('.bg-zinc-950\\/40');
  if (selBlock && d.select) {
    selBlock.firstElementChild.innerHTML = `<span style="color:#fbbf24;font-weight:600">False alarm</span><span style="color:${Z[500]}">·</span><span style="color:${Z[100]}">${d.selected.name}</span><span style="color:${Z[500]}">·</span><span style="color:${Z[300]}">score ${d.selected.score}</span><span style="color:${Z[500]}">·</span><span style="color:${Z[300]}">${d.selected.d} m</span>`;
    const p = selBlock.querySelector('p'); p.textContent = d.selected.why; p.setAttribute('title', '');
  }
  const cond = details.querySelector('[aria-label="Conditions"]');
  if (cond) { cond.setAttribute('title', ''); cond.innerHTML = `<span>${d.file}</span> · <span class="text-zinc-200">3D boxes</span> · <span class="whitespace-nowrap">score ≥ ${d.minScore.toFixed(2)}</span> · <span class="whitespace-nowrap">centre &lt; ${d.matchM} m</span>`; }
  const dl = details.querySelector('dl');
  if (dl) {
    const dds = dl.querySelectorAll('dd');
    dds[0].textContent = `${d.scene.precision}%`; dds[1].textContent = `${d.scene.found.toLocaleString()} of ${(d.scene.found + d.scene.falseAlarm).toLocaleString()} model boxes matched a label`;
    dds[2].textContent = `${d.scene.recall}%`; dds[3].textContent = `${d.scene.found.toLocaleString()} of ${d.scene.labels.toLocaleString()} labels in ${d.sceneFrames} frames were found`;
    const dt = dl.querySelector('dt').cloneNode(true); dt.textContent = 'mAP'; dt.setAttribute('title', '');
    const big = dds[0].cloneNode(true); big.textContent = `${d.scene.map}%`;
    const small = dds[1].cloneNode(true); small.textContent = `mean AP of the ${d.scene.mapClasses} classes labelled here · every score in the file`;
    dl.append(dt, big, small);
  }
  const frameLine = [...details.querySelectorAll('section')].find((s) => /^Frame \d+/.test(s.innerText.trim()));
  if (frameLine) {
    const nums = frameLine.querySelectorAll('span.text-zinc-200');
    [d.frame.missed, d.frame.falseAlarm, d.frame.found, d.frame.notScored].forEach((n, i) => { if (nums[i]) nums[i].textContent = String(n); });
    frameLine.firstElementChild.setAttribute('title', '');
    // AP by class, under the frame line
    const cell = (t, w, right, color) => `<span style="width:${w};flex-shrink:0;text-align:${right ? 'right' : 'left'};color:${color || Z[300]}">${t}</span>`;
    const rows = d.ap.map(([name, n, ap, ate]) => `<div style="display:flex;align-items:center;gap:8px;font-size:12px;line-height:18px;font-variant-numeric:tabular-nums">${cell(name, '5.6rem')}<span style="flex:1;height:6px;border-radius:3px;background:${Z[800]};overflow:hidden"><span style="display:block;height:100%;border-radius:3px;background:#38bdf8;width:${Math.round(ap * 100)}%"></span></span>${cell(`${Math.round(ap * 100)}%`, '2.2rem', true, Z[200])}${cell(`${ate.toFixed(2)} m`, '3rem', true, Z[500])}${cell(n.toLocaleString(), '2.6rem', true, Z[500])}</div>`).join('');
    frameLine.insertAdjacentHTML('afterend', `<section data-mock="ap" style="padding:8px 12px;border-top:1px solid ${Z[800]}"><div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:4px"><h3 style="font-size:11px;font-weight:600;color:${Z[400]};text-transform:uppercase;letter-spacing:.05em">AP by class</h3><span style="font-size:11px;color:${Z[600]}">AP · centre error · labels</span></div>${rows}<p style="margin-top:4px;font-size:11px;line-height:15px;color:${Z[500]}">trailer, barrier, traffic_cone, construction_vehicle: no scored label in this scene — left out of the mean (the benchmark counts them as 0: mAP ${d.officialMap}%).</p></section>`);
  }
  const all = [...details.querySelectorAll('section')].find((s) => s.querySelector('h3') && /All scenes/i.test(s.querySelector('h3').innerText));
  if (all) {
    all.querySelector('h3').textContent = 'Scenes in this file';
    all.querySelector('h3 + span').textContent = `${d.fileScenes.length} of 10 scenes · ${d.file_.frames} frames`;
    const p = all.querySelector('p');
    p.innerHTML = `Precision <span class="font-semibold text-zinc-100">${d.file_.precision}%</span><span class="mx-1.5 text-zinc-700">·</span>Recall <span class="font-semibold text-zinc-100">${d.file_.recall}%</span><span class="ml-2 text-[11px] text-zinc-500">${d.file_.found.toLocaleString()} of ${d.file_.labels.toLocaleString()} labels found</span>`;
    const items = [...all.querySelectorAll('li')];
    for (const li of items) {
      const name = li.querySelector('span').innerText.trim();
      const hit = d.fileScenes.find((s) => s[0] === name);
      const spans = li.querySelectorAll('button > span');
      li.querySelector('button').setAttribute('title', '');
      spans[1].textContent = hit ? 'val' : 'train'; spans[1].style.color = hit ? '#7dd3fc' : Z[600]; spans[1].className = 'w-8 shrink-0 text-[10px]';
      if (hit) { spans[2].firstElementChild.style.width = `${hit[1]}%`; spans[3].textContent = `${hit[1]}%`; spans[4].textContent = hit[2]; }
      else { spans[2].firstElementChild.style.width = '0%'; spans[3].textContent = '—'; spans[3].style.color = Z[600]; spans[4].textContent = 'not in file'; spans[4].style.color = Z[600]; spans[0].style.color = Z[600]; }
    }
  }
  // ---- timeline badges are YOLO's "missed per frame": leave them (the mock does not recompute 41 frames)
  return { chip: !!chip, iou: !!iou, rows: d.rows.length, legend: !!legend, dl: !!dl, all: !!all, modeBtn: !!modeBtn };
};
const MENU = (d) => {
  const btn = document.querySelector('[data-mock="model-picker"]');
  const r = btn.getBoundingClientRect();
  const Z = { 900: '#18181b', 800: '#27272a', 700: '#3f3f46', 500: '#71717a', 400: '#a1a1aa', 300: '#d4d4d8', 100: '#f4f4f5' };
  const radio = (on) => `<span style="flex-shrink:0;margin-top:3px;width:11px;height:11px;border-radius:50%;box-shadow:inset 0 0 0 1.5px ${on ? '#38bdf8' : Z[500]};display:inline-flex;align-items:center;justify-content:center">${on ? '<span style="width:5px;height:5px;border-radius:50%;background:#38bdf8"></span>' : ''}</span>`;
  const tag = (t, c) => `<span style="font-size:9px;font-weight:600;letter-spacing:.06em;color:${c};box-shadow:inset 0 0 0 1px ${c}55;border-radius:3px;padding:0 4px;line-height:14px">${t}</span>`;
  const model = (on, name, t, sub) => `<div style="display:flex;gap:8px;padding:6px 10px;border-radius:5px;${on ? 'background:rgba(56,189,248,.10);' : ''}">${radio(on)}<div style="min-width:0"><div style="display:flex;align-items:center;gap:6px;font-size:12px;line-height:17px;color:${Z[100]}">${name}${t}</div><div style="font-size:11px;line-height:15px;color:${Z[400]}">${sub}</div></div></div>`;
  const action = (name, sub, color) => `<div style="padding:5px 10px;border-radius:5px"><div style="font-size:12px;line-height:17px;color:${color || Z[100]}">${name}</div><div style="font-size:11px;line-height:15px;color:${Z[500]}">${sub}</div></div>`;
  const width = 330;
  const left = Math.max(8, Math.min(r.left, innerWidth - width - 8));
  document.body.insertAdjacentHTML('beforeend', `<div data-mock="menu" style="position:fixed;z-index:60;top:${r.bottom + 6}px;left:${left}px;width:${width}px;background:${Z[900]};border:1px solid ${Z[700]};border-radius:8px;box-shadow:0 12px 32px rgba(0,0,0,.55);padding:6px">
    <div style="padding:4px 10px 3px;font-size:10px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:${Z[500]}">Model to score</div>
    ${model(true, d.file, tag('3D', '#7dd3fc') + tag('UPLOADED', Z[400]), `${d.file_.frames} of 404 frames · 4 of 10 scenes · kept until this tab is reloaded`)}
    ${model(false, 'yolov8n', tag('2D', Z[400]) + tag('SHIPPED', Z[400]), 'camera detector · boxes on the 6 photos · 404 frames')}
    <div style="height:1px;background:${Z[800]};margin:6px 4px"></div>
    ${action('Upload 3D results…', 'a nuScenes detection result file (.json) — read in this browser, not sent anywhere')}
    ${action('Download sample results', 'synthetic: made from the labels, not a model’s output (1.4 MB)')}
    ${action('Remove uploaded results', 'back to the shipped camera detector', '#fda4af')}
  </div>`);
  const m = document.querySelector('[data-mock="menu"]').getBoundingClientRect();
  return { left: Math.round(m.left), right: Math.round(m.right), bottom: Math.round(m.bottom), inViewport: m.right <= innerWidth && m.bottom <= innerHeight };
};
const DIALOG = (kind) => {
  const Z = { 950: '#09090b', 900: '#18181b', 800: '#27272a', 700: '#3f3f46', 600: '#52525b', 500: '#71717a', 400: '#a1a1aa', 300: '#d4d4d8', 200: '#e4e4e7', 100: '#f4f4f5' };
  const row = (a, b, c) => `<tr><td style="padding:3px 12px 3px 0;color:${Z[400]};white-space:nowrap;vertical-align:top">${a}</td><td style="padding:3px 12px 3px 0;color:${Z[100]};text-align:right;white-space:nowrap;vertical-align:top;font-variant-numeric:tabular-nums">${b}</td><td style="padding:3px 0;color:${Z[500]}">${c}</td></tr>`;
  const button = (t, primary) => `<span style="display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:6px;font-size:12px;${primary ? 'background:#0ea5e9;color:#fff;font-weight:600' : `color:${Z[300]};box-shadow:inset 0 0 0 1px ${Z[700]}`}">${t}</span>`;
  const accept = `
    <h2 style="font-size:14px;font-weight:600;color:${Z[100]}">Use these 3D results?</h2>
    <p style="margin-top:8px;font-family:ui-monospace,monospace;font-size:12px;color:${Z[200]}">megvii_val.json <span style="color:${Z[500]}">· 214 MB · read in 0.8 s</span></p>
    <p style="margin-top:2px;font-size:11px;color:${Z[400]}">nuScenes detection results · the file says: LiDAR only · no model name in the file</p>
    <table style="margin-top:10px;font-size:12px;line-height:17px;border-collapse:collapse;width:100%"><tbody>
      ${row('Frames in the file', '6,019', '')}
      ${row('Used', '162', 'frames of this app · scene-0103 40/40 · scene-0553 41/41 · scene-0796 40/40 · scene-0916 41/41')}
      ${row('Skipped', '5,857', 'frames of scenes this app does not hold (it holds 10 nuScenes-mini scenes)')}
      ${row('Not covered', '242', 'frames of this app that the file has no entry for (6 scenes) — they stay unscored')}
      ${row('Boxes read', '13,279', '10 classes · score 0.10 – 1.00 · 0 boxes left out as unreadable')}
    </tbody></table>
    <p style="margin-top:10px;padding:7px 9px;border-radius:6px;font-size:11px;line-height:16px;color:#bae6fd;background:rgba(56,189,248,.08);box-shadow:inset 0 0 0 1px rgba(56,189,248,.25)">All 4 scenes are in nuScenes’ <b>validation</b> split. The numbers compare this file with this app’s labels by the benchmark’s matching rule — 162 frames, not a statement about the model.</p>
    <p style="margin-top:8px;font-size:11px;color:${Z[500]}">Kept in this tab only: a reload removes it. Nothing is uploaded to a server.</p>
    <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px">${button('Cancel')}${button('Use these results', true)}</div>`;
  const reject = `
    <h2 style="font-size:14px;font-weight:600;color:${Z[100]}">This file cannot be used</h2>
    <p style="margin-top:8px;font-family:ui-monospace,monospace;font-size:12px;color:${Z[200]}">results_kitti.json <span style="color:${Z[500]}">· 3.1 MB</span></p>
    <p role="alert" style="margin-top:10px;padding:7px 9px;border-radius:6px;font-size:12px;line-height:17px;color:#fecdd3;background:rgba(244,63,94,.08);box-shadow:inset 0 0 0 1px rgba(244,63,94,.3)">None of the file’s 3,769 frames is a frame of this app. The file is in the nuScenes result format, but its frame ids (<span style="font-family:ui-monospace,monospace">sample_token</span>) belong to other scenes.</p>
    <p style="margin-top:10px;font-size:11px;line-height:16px;color:${Z[400]}"><b style="color:${Z[300]}">What this accepts.</b> A nuScenes detection result file — <span style="font-family:ui-monospace,monospace">{"meta": …, "results": {sample_token: [boxes]}}</span>, as nuscenes-devkit, MMDetection3D or OpenPCDet write it — with results for at least one frame of the 10 nuScenes-mini scenes shown here. This app cannot take in a new dataset.</p>
    <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px">${button('Close', true)}</div>`;
  document.body.insertAdjacentHTML('beforeend', `<div data-mock="dialog-back" style="position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px"><div role="dialog" style="width:min(560px,100%);max-height:100%;overflow:auto;background:${Z[900]};border:1px solid ${Z[700]};border-radius:10px;box-shadow:0 20px 50px rgba(0,0,0,.6);padding:16px 18px">${kind === 'accept' ? accept : reject}</div></div>`);
  const r = document.querySelector('[data-mock="dialog-back"] [role="dialog"]').getBoundingClientRect();
  return { width: Math.round(r.width), height: Math.round(r.height), inViewport: r.top >= 0 && r.bottom <= innerHeight };
};
const CLEAR_OVERLAYS = () => document.querySelectorAll('[data-mock="menu"], [data-mock="dialog-back"]').forEach((e) => e.remove());
const MEASURE = () => {
  const header = document.querySelector('header');
  const [left, right] = header.children;
  const l = left.getBoundingClientRect(); const r = right.getBoundingClientRect();
  const view = document.querySelector('section[aria-label="3D view"]');
  const legend = view.querySelector('.absolute.top-8 > span');
  const lr = legend ? legend.getBoundingClientRect() : null;
  const vr = view.getBoundingClientRect();
  const slider = document.querySelector('input[type="range"]'); let bar = slider; while (bar && bar.getBoundingClientRect().width < innerWidth * 0.9) bar = bar.parentElement;
  const cut = [...document.querySelectorAll('header span, header button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText.slice(0, 20));
  return { width: innerWidth, headerHeight: Math.round(header.getBoundingClientRect().height), headerGap: Math.round(r.left - l.right), barHeight: bar ? Math.round(bar.getBoundingClientRect().height) : null, legend: lr ? { width: Math.round(lr.width), height: Math.round(lr.height), inside: lr.right <= vr.right - 8 } : null, viewWidth: Math.round(vr.width), cut, sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth, pageScroll: document.documentElement.scrollHeight > document.documentElement.clientHeight };
};

// ---------------------------------------------------------------- run
(async () => {
  const browser = await launch();
  const uiData = (variant, select) => ({
    file: FILE_NAME, minScore: MIN_SCORE, matchM: MATCH_M, scene: SCENE_NUMBERS, file_: FILE_NUMBERS, frame: frameCounts, sceneFrames: raw.frames.length,
    fileScenes: SCENE_ROWS, ap: AP_ROWS, officialMap: 43, legend: variant, select,
    labels: labels.length, modelBoxes: preds.length,
    classes: ['car', 'pedestrian', 'bicycle', 'motorcycle', 'truck', 'bus', 'trailer', 'barrier', 'traffic_cone', 'construction_vehicle'].map((n) => [n, CLASS_COLOR[n]]),
    rows: rowsData.map((r) => ({ ...r, color: CLASS_COLOR[r.name] || '#94a3b8' })),
    selected: { name: selected.name, score: selected.score.toFixed(2), d: selected.d.toFixed(1), why: selected.nearest ? `No unmatched ${selected.nearest.name} label within ${MATCH_M} m of its centre. The nearest one is ${selected.nearest.d.toFixed(1)} m away.` : `No ${selected.name} label is left to match in this frame.` },
  });
  const LEGEND_PHOTO = '<span class="inline-flex items-center gap-1"><span class="w-3.5 border-t-2 border-zinc-300"></span>model · 3D box in the photo</span><span class="inline-flex items-center gap-1"><span class="w-3.5 border-t-2 border-dashed border-zinc-300"></span>label · approx.</span>';
  const start = async (w, h) => {
    const s = await open(browser, { width: w, height: h, init: INIT });
    await s.load(); await s.mode('Evaluate'); await s.frame(FRAME); await s.wait(3500);
    await s.page.locator(`${SEL.camera} button[aria-label="Show the full camera image"]`).click().catch(() => {});
    await s.wait(500);
    return s;
  };
  const dress = async (s, { variant = 'dashed', select = false, photoMode = 'selected' } = {}) => {
    say('  ui:', await s.page.evaluate(MOCK_UI, uiData(variant, select)));
    say('  3d:', await s.page.evaluate(DRAW3D, scene3d(variant, select)));
    say('  photo:', await s.page.evaluate(DRAW_PHOTO, [photo(photoMode, select), LEGEND_PHOTO]));
    await s.wait(900); await s.parkMouse();
  };
  const shot = async (s, name) => { await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 86 }); say(`  shot ${name}`, await s.page.evaluate(MEASURE)); };

  if (WANT.includes('A')) {
    for (const [variant, name] of [['dashed', 'A1_3d_model_dashed_by_outcome'], ['solid', 'A2_3d_model_solid_one_colour'], ['fa-only', 'A3_3d_false_alarms_only']]) {
      const s = await start(1536, 700);
      await dress(s, { variant });
      await shot(s, name);
      await s.context.close();
    }
  }
  if (WANT.includes('B')) {
    const s = await start(1536, 700);
    await dress(s, { variant: 'dashed' });
    say('  menu:', await s.page.evaluate(MENU, uiData('dashed', false)));
    await shot(s, 'B1_model_menu_open');
    await s.context.close();
  }
  if (WANT.includes('C')) {
    for (const [photoMode, name] of [['none', 'C1_photo_labels_only'], ['selected', 'C2_photo_selected_model_box'], ['all', 'C3_photo_all_model_boxes']]) {
      const s = await start(1536, 700);
      await dress(s, { variant: 'dashed', select: true, photoMode });
      await shot(s, name);
      await s.context.close();
    }
  }
  if (WANT.includes('D')) {
    const s = await start(1536, 700);
    await dress(s, { variant: 'dashed' });
    say('  dialog:', await s.page.evaluate(DIALOG, 'accept'));
    await shot(s, 'D1_upload_dialog');
    await s.page.evaluate(CLEAR_OVERLAYS);
    say('  dialog:', await s.page.evaluate(DIALOG, 'reject'));
    await shot(s, 'D2_rejected_file');
    await s.context.close();
  }
  if (WANT.includes('E')) {
    for (const [w, h] of [[1280, 720], [1024, 768], [1536, 900]]) {
      const s = await start(w, h);
      await dress(s, { variant: 'dashed', select: true, photoMode: 'selected' });
      await shot(s, `E_${w}x${h}_selected`);
      if (w === 1024) {
        say('  menu:', await s.page.evaluate(MENU, uiData('dashed', true)));
        await shot(s, 'E_1024x768_menu');
        await s.page.evaluate(CLEAR_OVERLAYS);
        say('  dialog:', await s.page.evaluate(DIALOG, 'accept'));
        await shot(s, 'E_1024x768_dialog');
      }
      await s.context.close();
    }
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
