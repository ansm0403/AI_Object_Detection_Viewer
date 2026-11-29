// Shared by the F9 (trajectory view) checks. Every script drives the real app
// (production build on :3100) in a fresh browser context and prints PASS / FAIL.
//   usage: node <script>.js <repoRoot> <outDir>
const base = require('../../fix-usage/checks/lib');
const { REPO, fs, path } = base;

// ---- the expected path, computed from the shipped file with plain JS ----
// (independent of the app's own lib/geometry: if the two disagree, a check fails)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotate = (q, v) => { const u = [q[1], q[2], q[3]]; const t = cross(u, v).map((n) => 2 * n); const c = cross(u, t); return [v[0] + q[0] * t[0] + c[0], v[1] + q[0] * t[1] + c[1], v[2] + q[0] * t[2] + c[2]]; };
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
const globalToThree = (p, ego) => { const d = [p[0] - ego.translation[0], p[1] - ego.translation[1], p[2] - ego.translation[2]]; const e = rotate(conj(ego.rotation), d); return [-e[1], e[2], -e[0]]; };

const rawScenes = new Map();
const rawScene = (name) => {
  if (!rawScenes.has(name)) rawScenes.set(name, JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${name}/frames.json`), 'utf-8')));
  return rawScenes.get(name);
};
/** The full id of the object whose id starts with `prefix`. */
const fullId = (scene, prefix) => {
  for (const frame of rawScene(scene).frames) { const a = frame.annotations.find((x) => x.instanceToken.startsWith(prefix)); if (a) return a.instanceToken; }
  return null;
};
/**
 * Where the object's boxes are (bottom centre), in the render frame of `frameNumber`:
 * [{ frame (1-based), p: [x, y, z] }], in frame order. `moved` = { '<frame>': [dx, dy, dz] } on the map.
 */
const expectedPoints = (scene, objectId, frameNumber, moved = {}) => {
  const raw = rawScene(scene);
  const ego = raw.frames[frameNumber - 1].egoPose;
  const out = [];
  raw.frames.forEach((frame, index) => {
    const a = frame.annotations.find((x) => x.instanceToken === objectId);
    if (!a) return;
    const shift = moved[String(index + 1)] || [0, 0, 0];
    out.push({ frame: index + 1, p: globalToThree([a.translation[0] + shift[0], a.translation[1] + shift[1], a.translation[2] - a.size[2] / 2 + shift[2]], ego) });
  });
  return out;
};
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// ---- in the page ----
const INIT = () => {
  const target = new EventTarget();
  window.__THREE_DEVTOOLS__ = target;
  window.__renderers = []; window.__scenes = [];
  target.addEventListener('observe', (e) => {
    if (e.detail && e.detail.isWebGLRenderer) window.__renderers.push(e.detail);
    if (e.detail && e.detail.isScene) window.__scenes.push(e.detail);
  });
};
/** What the 3D scene holds of the path: positions and colours of the line and of the dots, or nulls. */
const READ_PATH = () => {
  const scene = window.__scenes[window.__scenes.length - 1];
  let line = null; let dots = null; let named = 0;
  scene.traverse((o) => { if (/^track-path/.test(o.name || '')) named += 1; if (o.name === 'track-path-line') line = o; if (o.name === 'track-path-dots') dots = o; });
  const read = (o) => (o ? { positions: Array.from(o.geometry.attributes.position.array), colors: Array.from(o.geometry.attributes.color.array), visible: o.visible } : null);
  return { line: read(line), dots: read(dots), objects: named };
};
const DRAW_CALLS = async () => {
  const renderer = window.__renderers[window.__renderers.length - 1];
  const seen = [];
  for (let i = 0; i < 20; i += 1) { await new Promise((r) => requestAnimationFrame(r)); seen.push(renderer.info.render.calls); }
  seen.sort((a, b) => a - b);
  return seen[Math.floor(seen.length / 2)];
};
/** The switch, the legend and the note, as the screen shows them. */
const READ_UI = () => {
  const clean = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null);
  const view = document.querySelector('section[aria-label="3D view"]');
  const host = view.querySelector('canvas').closest('.relative').getBoundingClientRect();
  const sw = document.querySelector('[data-part="path-switch"]');
  const legend = view.querySelector('[data-part="path-legend"]');
  const note = view.querySelector('[data-part="path-note"]');
  const chips = legend ? [...legend.children] : [];
  const inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= host.left && r.right <= host.right && r.top >= host.top && r.bottom <= host.bottom; };
  const row = sw ? sw.parentElement : null;
  return {
    switch: sw ? { text: clean(sw), pressed: sw.getAttribute('aria-pressed'), label: sw.getAttribute('aria-label'), title: sw.getAttribute('title'), focused: document.activeElement === sw, width: Math.round(sw.getBoundingClientRect().width) } : null,
    rowButtons: row ? [...row.children].map((b) => clean(b)) : [],
    rowOneLine: row ? new Set([...row.children].map((b) => Math.round(b.getBoundingClientRect().top))).size === 1 : null,
    controlsWidth: row ? Math.round(row.parentElement.getBoundingClientRect().width) : null,
    legend: legend ? { chips: chips.map(clean), rows: new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top))).size, inside: chips.every(inside), cut: chips.some((c) => c.scrollWidth > c.clientWidth + 1) } : null,
    note: note ? { text: clean(note), inside: inside(note), cut: note.scrollWidth > note.clientWidth + 1 } : null,
    viewWidth: Math.round(host.width),
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};

/** Bind the page helpers to a session opened with `open(browser, { init: INIT })`. */
const bind = (s) => {
  const readPath = () => s.page.evaluate(READ_PATH);
  const drawCalls = () => s.page.evaluate(DRAW_CALLS);
  const ui = () => s.page.evaluate(READ_UI);
  const pathSwitch = () => s.page.locator('[data-part="path-switch"]');
  const mark = () => s.page.evaluate(() => { document.querySelector('section[aria-label="3D view"] canvas').__mark = 'same'; });
  const sameCanvas = () => s.page.evaluate(() => document.querySelector('section[aria-label="3D view"] canvas').__mark === 'same');
  const frameNumber = async () => { const m = /Frame (\d+)\/(\d+)/.exec(await s.text('header', 300)); return m ? Number(m[1]) : null; };
  /** Largest distance between the scene's path and the expected points; null when the counts differ. */
  const compare = (got, expected, current) => {
    const dots = expected.filter((x) => x.frame !== current);
    const segments = []; for (let i = 1; i < expected.length; i += 1) if (expected[i].frame === expected[i - 1].frame + 1) segments.push([expected[i - 1], expected[i]]);
    if (!got.line || !got.dots) return { ok: false, why: 'no path in the scene' };
    if (got.dots.positions.length !== dots.length * 3) return { ok: false, why: `dots ${got.dots.positions.length / 3} vs ${dots.length}` };
    if (got.line.positions.length !== segments.length * 6) return { ok: false, why: `segments ${got.line.positions.length / 6} vs ${segments.length}` };
    let worst = 0;
    dots.forEach((x, i) => { worst = Math.max(worst, distance(x.p, got.dots.positions.slice(i * 3, i * 3 + 3))); });
    segments.forEach(([a, b], i) => { worst = Math.max(worst, distance(a.p, got.line.positions.slice(i * 6, i * 6 + 3)), distance(b.p, got.line.positions.slice(i * 6 + 3, i * 6 + 6))); });
    const bright = (colors, n, i) => colors[i * n] > 0.9;
    const dotsBright = dots.map((x, i) => bright(got.dots.colors, 3, i));
    const segmentsBright = segments.map((x, i) => bright(got.line.colors, 6, i));
    const dotsRight = dots.every((x, i) => dotsBright[i] === (x.frame < current));
    const segmentsRight = segments.every(([, b], i) => segmentsBright[i] === (b.frame <= current));
    return { ok: worst < 2e-3 && dotsRight && segmentsRight, worst: Number(worst.toExponential(2)), dots: dots.length, segments: segments.length, brightDots: dotsBright.filter(Boolean).length, brightSegments: segmentsBright.filter(Boolean).length, dotsRight, segmentsRight };
  };
  return { ...s, readPath, drawCalls, ui, pathSwitch, mark, sameCanvas, frameNumber, compare };
};

module.exports = { ...base, INIT, bind, fullId, expectedPoints, rawScene, distance, globalToThree };
