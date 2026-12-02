// Shared by the F11 (side / front views of the box editor) checks. Every script drives the real
// app (production build on :3100) in a fresh browser context and prints PASS / FAIL.
//   usage: node <script>.js <repoRoot> <outDir>
const base = require('../../F10/checks/lib10');
const { REPO, fs, path, rawScene } = base;

const SCENE = 'scene-0916';

// ---- the expected numbers, computed from the shipped files with plain JS -------------
// (independent of the app's lib/: if the two disagree, a check fails)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotate = (q, v) => { const u = [q[1], q[2], q[3]]; const t = cross(u, v).map((n) => 2 * n); const c = cross(u, t); return [v[0] + q[0] * t[0] + c[0], v[1] + q[0] * t[1] + c[1], v[2] + q[0] * t[2] + c[2]]; };
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const globalPoints = new Map();
/** The LiDAR points of a frame in the GLOBAL frame (sensor → car at the sweep → map). */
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
/**
 * One box of a frame as the FILE has it, and what a side / front view of it should hold:
 * `inside` = points inside the box; `slab.side` / `slab.front` = points the view draws
 * (as thick as the box + 0.3 m along the view's direction, within 30 m otherwise).
 * `moved` = { height, bottom } overrides (metres) for a box that has been edited.
 */
const expectedBox = (frameNumber, idPrefix, moved = null) => {
  const frame = rawScene(SCENE).frames[frameNumber - 1];
  const a = frame.annotations.find((x) => x.instanceToken.startsWith(idPrefix));
  if (!a) return null;
  const [w, l] = a.size;
  const h = moved ? moved.height : a.size[2];
  const cz = moved ? moved.bottom + h / 2 : a.translation[2];
  const centre = [a.translation[0], a.translation[1], cz];
  let inside = 0; let side = 0; let front = 0;
  for (const g of pointsOf(frame)) {
    const d = rotate(conj(a.rotation), sub(g, centre));
    const f = Math.abs(d[0]); const s = Math.abs(d[1]); const u = Math.abs(d[2]);
    if (f <= l / 2 && s <= w / 2 && u <= h / 2) inside += 1;
    if (s <= w / 2 + 0.3 && f <= l / 2 + 30 && u <= h / 2 + 30) side += 1;
    if (f <= l / 2 + 0.3 && s <= w / 2 + 30 && u <= h / 2 + 30) front += 1;
  }
  return { id: a.instanceToken, length: l, width: w, height: a.size[2], bottom: a.translation[2] - a.size[2] / 2, inside, slab: { side, front } };
};
/** Every box of a frame with the number of points inside it, fewest first. */
const boxesByPoints = (frameNumber) => {
  const frame = rawScene(SCENE).frames[frameNumber - 1];
  return frame.annotations.map((a) => expectedBox(frameNumber, a.instanceToken)).sort((x, y) => x.inside - y.inside);
};

// ---- in the page ------------------------------------------------------------
/** Everything the editor's three views show, as the screen has it. */
const READ_VIEWS = () => {
  const clean = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null);
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
  const size = (r) => (r ? `${Math.round(r.width)}x${Math.round(r.height)}` : null);
  const within = (a, b, slack = 0.5) => !!a && !!b && a.left >= b.left - slack && a.right <= b.right + slack && a.top >= b.top - slack && a.bottom <= b.bottom + slack;
  const apart = (a, b) => !a || !b || a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
  const section = document.querySelector('section[aria-label="Top view"]');
  if (!section) return { open: false };
  const frame = section.querySelector('[data-part="edit-views"]');
  const topSvg = section.querySelector('svg[aria-label="Top view of the frame"]');
  const topRoot = topSvg ? topSvg.parentElement : null;
  const cell = R(section);
  const top = R(topRoot);
  const views = [...section.querySelectorAll('[data-part="elevation"]')].map((el) => {
    const r = R(el);
    const texts = [...el.querySelectorAll('span')];
    const rects = texts.map(R);
    let overlap = false;
    for (let i = 0; i < rects.length; i += 1) for (let j = i + 1; j < rects.length; j += 1) if (!apart(rects[i], rects[j])) overlap = true;
    const box = R(el.querySelector('[data-part="elevation-box"]'));
    const label = R(el.querySelector('[data-part="elevation-label"]'));
    return {
      kind: el.getAttribute('data-kind'),
      rect: r,
      size: size(r),
      svg: !!el.querySelector('svg[role="img"]'),
      aria: el.querySelector('svg[role="img"]') ? el.querySelector('svg[role="img"]').getAttribute('aria-label') : null,
      canvas: !!el.querySelector('canvas'),
      points: Number(el.getAttribute('data-points')),
      inside: Number(el.getAttribute('data-inside')),
      name: clean(el.querySelector('span')),
      note: clean(el.querySelector('[data-part="elevation-note"]')),
      sizeLine: clean(el.querySelector('[data-part="elevation-size"]')),
      box,
      boxInside: within(box, r),
      label,
      front: !!el.querySelector('[data-part="elevation-front"]'),
      handles: [...el.querySelectorAll('[data-handle]')].map((h) => h.getAttribute('data-handle')),
      locked: el.querySelector('[data-part="elevation-target"]') ? el.querySelector('[data-part="elevation-target"]').getAttribute('data-locked') === 'true' : null,
      // text that is cut, text that leaves the view, texts on top of each other (no element is left out)
      cut: texts.filter((t) => t.scrollWidth > t.clientWidth + 1).map(clean),
      textOutside: texts.filter((t) => !within(R(t), r)).map(clean),
      textsOverlap: overlap,
    };
  });
  const all = [top, ...views.map((v) => v.rect)];
  let viewsOverlap = false;
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) if (!apart(all[i], all[j])) viewsOverlap = true;
  const topBox = R(topRoot && topRoot.querySelector('[data-part="box"]'));
  const inView = document.querySelector('[data-part="points-in-view"]');
  const field = (name) => { const i = document.querySelector(`input[data-field="${name}"]`); return i ? i.value : null; };
  return {
    open: true,
    cell: size(cell),
    arrangement: frame ? frame.getAttribute('data-arrangement') : null,
    top: size(top),
    topInside: within(top, cell),
    topBox,
    topBoxInside: within(topBox, top),
    topLegendKeys: !!(topRoot && topRoot.querySelector('[data-part="legend-keys"]')),
    views,
    allInside: views.every((v) => within(v.rect, cell)),
    viewsOverlap,
    inView: inView ? Number((inView.innerText.match(/\d+/) || [NaN])[0]) : null,
    fields: { length: field('length'), width: field('width'), height: field('height'), heading: field('heading'), lift: field('lift') },
    change: clean(document.querySelector('[data-part="change"]')),
    view3dVisible: getComputedStyle(document.querySelector('section[aria-label="3D view"]')).visibility,
    pageScroll: document.documentElement.scrollHeight > document.documentElement.clientHeight,
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};

/** Bind the F11 page helpers to a session opened with `open(browser, { init: INIT })`. */
const bind = (session) => {
  const s = base.bind(session);
  const views = () => s.page.evaluate(READ_VIEWS);
  const view = async (kind) => (await views()).views.find((v) => v.kind === kind);
  const elevation = (kind) => s.page.locator(`[data-part="elevation"][data-kind="${kind}"]`);
  const splitButton = () => s.page.locator('button[aria-label="3D view next to the top view"]');
  /** Select a box by the start of its id and open the editor on it. */
  const edit = async (idPrefix) => { await s.row(idPrefix).click(); await s.wait(900); await s.page.keyboard.press('e'); await s.wait(2200); };
  /** Type a number into one of the panel's fields and press Enter. */
  const type = async (field, text) => { const input = s.page.locator(`input[data-field="${field}"]`); await input.click(); await input.fill(text); await input.press('Enter'); await s.wait(700); };
  const shot = async (name) => { await s.parkMouse(); await s.wait(250); await s.page.screenshot({ path: path.join(base.OUT, `${name}.jpg`), type: 'jpeg', quality: 86 }); };
  const edits = () => s.page.evaluate((key) => { let v = null; try { v = JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } return (v && v.state && v.state.edits && v.state.edits.nuscenes) || {}; }, base.EDIT_KEY || 'ai-detection-viewer.box-edits');
  return { ...s, views, view, elevation, splitButton, edit, type, shot, edits };
};

module.exports = { ...base, bind, SCENE, expectedBox, boxesByPoints };
