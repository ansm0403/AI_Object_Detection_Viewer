// Shared by the F10 (3D detection results) checks. Every script drives the real app
// (production build on :3100) in a fresh browser context and prints PASS / FAIL.
//   usage: node <script>.js <repoRoot> <outDir> <megvii_val.json> <megvii_val_mini4.json>
// The two result files are NOT in the repository (see HANDOFF, F10): their paths are arguments,
// and a check that needs a file that was not given is skipped with a NOTE.
const base = require('../../F9/checks/lib9');
const { REPO, fs, path, rawScene } = base;

// ---- the expected boxes, computed from the files with plain JS -------------
// (independent of the app's lib/: if the two disagree, a check fails)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotate = (q, v) => { const u = [q[1], q[2], q[3]]; const t = cross(u, v).map((n) => 2 * n); const c = cross(u, t); return [v[0] + q[0] * t[0] + c[0], v[1] + q[0] * t[1] + c[1], v[2] + q[0] * t[2] + c[2]]; };
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
const unit = (q) => { const n = Math.hypot(q[0], q[1], q[2], q[3]); return q.map((x) => x / n); };
const globalToThree = (p, ego) => { const d = [p[0] - ego.translation[0], p[1] - ego.translation[1], p[2] - ego.translation[2]]; const e = rotate(conj(ego.rotation), d); return [-e[1], e[2], -e[0]]; };
/** The eight corners of a result-file box (global frame, size [w, l, h], rotation [w, x, y, z]) in the render frame of `ego`. */
const cornersThree = (box, ego) => {
  const [w, l, h] = box.size; const q = unit(box.rotation); const out = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const local = rotate(q, [(sx * l) / 2, (sy * w) / 2, (sz * h) / 2]);
    out.push(globalToThree([box.translation[0] + local[0], box.translation[1] + local[1], box.translation[2] + local[2]], ego));
  }
  return out;
};
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Distance from point p to the segment a–b. */
const toSegment = (p, a, b) => {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const t = len2 > 0 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2)) : 0;
  return distance(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]);
};

const resultFiles = new Map();
/** A result file parsed whole in Node (only ever the small ones). */
const readResults = (file) => { if (!resultFiles.has(file)) resultFiles.set(file, JSON.parse(fs.readFileSync(file, 'utf-8'))); return resultFiles.get(file); };
/**
 * What the app should draw for one frame: the file's boxes for it, at or above `minScore` (and of
 * `classes`, when given), with their corners in the frame's render frame.
 */
const expectedBoxes = (file, scene, frameNumber, minScore, classes = null) => {
  const frame = rawScene(scene).frames[frameNumber - 1];
  const all = readResults(file).results[frame.token] || [];
  return all
    .map((box, index) => ({ index, name: box.detection_name, score: box.detection_score, box }))
    .filter((x) => x.score >= minScore && (!classes || classes.includes(x.name)))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => ({ ...x, id: `det3d:${frame.token}:${x.index}`, corners: cornersThree(x.box, frame.egoPose), all: all.length }));
};

// ---- in the page ------------------------------------------------------------
/** The model-box objects of the 3D scene: vertex positions of the wires and of the highlight, or nulls. */
const READ_MODEL = () => {
  const scene = window.__scenes[window.__scenes.length - 1];
  let wires = null; let highlight = null; let named = 0; let pick = null;
  scene.traverse((o) => {
    if (/^model-boxes/.test(o.name || '')) named += 1;
    if (o.name === 'model-boxes') wires = o;
    if (o.name === 'model-boxes-highlight') highlight = o;
    if (o.isInstancedMesh) pick = o;
  });
  const read = (o) => (o ? { positions: Array.from(o.geometry.attributes.position.array), colors: Array.from(o.geometry.attributes.color.array).slice(0, 3), allColors: Array.from(o.geometry.attributes.color.array), visible: o.visible } : null);
  return { wires: read(wires), highlight: read(highlight), objects: named, pick: pick ? { count: pick.count, visible: pick.visible } : null };
};
/** Solid label wires in the scene (one LineSegments each), by colour. */
const READ_LABELS = () => {
  const scene = window.__scenes[window.__scenes.length - 1];
  const colors = {};
  let count = 0;
  scene.traverse((o) => { if (o.isLineSegments && !o.name && o.material && o.material.isLineBasicMaterial && !o.material.vertexColors) { count += 1; const c = `#${o.material.color.getHexString()}`; colors[c] = (colors[c] || 0) + 1; } });
  return { count, colors };
};
/** Where a point of the render frame is on the page (CSS pixels), or null when it is off the canvas. */
const PROJECT = (p) => {
  const scene = window.__scenes[window.__scenes.length - 1];
  const { camera } = scene.__r3f.root.getState();
  const canvas = document.querySelector('section[aria-label="3D view"] canvas');
  const rect = canvas.getBoundingClientRect();
  const v = camera.position.clone().set(p[0], p[1], p[2]).project(camera);
  if (v.z > 1 || Math.abs(v.x) > 0.96 || Math.abs(v.y) > 0.96) return null;
  return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
};
/** Start watching the page's frame gaps (the longest time between two animation frames). */
const WATCH_FRAMES = () => {
  window.__gaps = { worst: 0, frames: 0, running: true };
  let last = performance.now();
  const tick = (now) => { if (!window.__gaps.running) return; window.__gaps.worst = Math.max(window.__gaps.worst, now - last); window.__gaps.frames += 1; last = now; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};
const STOP_FRAMES = () => { window.__gaps.running = false; return { worst: Math.round(window.__gaps.worst), frames: window.__gaps.frames }; };
/** What the screen says while 3D results are (or are not) on it. */
const READ_UI = () => {
  const clean = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null);
  const q = (sel, root = document) => root.querySelector(sel);
  const header = q('header');
  const chip = q('[data-part="model-menu"]');
  const menu = q('[role="menu"][aria-label="Model"]');
  const list = q('section[aria-label="Objects"]');
  const details = q('section[aria-label="Details"]');
  const view = q('section[aria-label="3D view"]');
  const bar = (() => { let el = q('input[type="range"]'); while (el && el.getBoundingClientRect().width < innerWidth * 0.9) el = el.parentElement; return el; })();
  const slider = q('input[type="range"]');
  const rows = list ? [...list.querySelectorAll('li')] : [];
  const cut = (root) => (root ? [...root.querySelectorAll('span, button, p, h2, h3, dt, dd')].filter((e) => e.scrollWidth > e.clientWidth + 1 && !e.className.includes('truncate') && getComputedStyle(e).overflowX !== 'visible').map((e) => clean(e).slice(0, 30)) : []);
  const menuRect = menu ? menu.getBoundingClientRect() : null;
  return {
    // (F13) The top bar ends with the guide's "?" link since 2026-12-04; the checks read the text before it.
    header: (clean(header) || '').replace(/ \?$/, ''),
    headerHeight: Math.round(header.getBoundingClientRect().height),
    chip: chip ? { text: clean(chip), label: chip.getAttribute('aria-label'), expanded: chip.getAttribute('aria-expanded') } : null,
    menu: menu ? {
      text: clean(menu),
      // the first line of each item (its name and tags); a model row is prefixed by its radio state
      items: [...menu.querySelectorAll('[role="menuitemradio"], [role="menuitem"]')].map((b) => `${b.getAttribute('role') === 'menuitemradio' ? (b.getAttribute('aria-checked') === 'true' ? '(•) ' : '( ) ') : ''}${clean(b.querySelector(':scope > span.min-w-0 > span') || b)}`),
      alert: clean(menu.querySelector('[role="alert"]')),
      status: clean(menu.querySelector('[role="status"]')),
      inViewport: menuRect.left >= 0 && menuRect.top >= 0 && menuRect.right <= innerWidth && menuRect.bottom <= innerHeight,
      width: Math.round(menuRect.width),
    } : null,
    count: clean(q('[data-part="model-box-count"]')),
    bar: bar ? { text: clean(bar), height: Math.round(bar.getBoundingClientRect().height), chips: [...bar.querySelectorAll('button[aria-pressed]')].filter((b) => !b.closest('[aria-label="Match within (metres)"]')).map((b) => `${b.getAttribute('aria-pressed') === 'true' ? '+' : '-'}${b.getAttribute('aria-label')}`) } : null,
    slider: slider ? { min: slider.min, max: slider.max, value: slider.value, shown: clean(slider.nextElementSibling) } : null,
    listTitle: list ? clean(list.querySelector('h2')) : null,
    listHeadHeight: list && list.querySelector('h2') ? Math.round(list.querySelector('h2').parentElement.getBoundingClientRect().height) : null,
    rows: rows.map((li) => ({ text: clean(li), kind: li.getAttribute('data-kind'), id: li.querySelector('span.font-mono') ? li.querySelector('span.font-mono').getAttribute('title') : null, selected: li.getAttribute('data-selected') === 'true' })),
    kinds: list ? [...list.querySelectorAll('[aria-label="Outcomes to show"] button')].map((b) => `${b.getAttribute('aria-pressed') === 'true' ? '+' : '-'}${b.getAttribute('aria-label')}`) : [],
    match: (() => { const g = q('[aria-label="Match within (metres)"]'); return g ? [...g.querySelectorAll('button')].map((b) => `${b.getAttribute('aria-pressed') === 'true' ? '+' : '-'}${b.innerText.trim()}`) : null; })(),
    listEmpty: list && rows.length === 0 ? clean(list.querySelector('p')) : null,
    listFoot: list ? clean([...list.querySelectorAll('p')].pop()) : null,
    panelTitle: details ? clean(details.querySelector('h2')) : null,
    panelHead: details ? clean(details.querySelector('h2 + span')) : null,
    selected: clean(q('[data-part="selected-result-3d"]')),
    selectedDetail: q('[data-part="selected-result-3d"]') ? clean(q('[data-part="selected-result-3d"]').nextElementSibling) : null,
    headline: clean(q('[data-part="headline-3d"]')),
    headlineTitle: q('[data-part="headline-3d"]') ? q('[data-part="headline-3d"]').getAttribute('title') : null,
    scene: (() => { const s = q('[data-part="scene-scores"]'); if (!s) return null; const out = { scope: clean(s.querySelector('p')), scopeAmber: /amber/.test((s.querySelector('[data-part="score-scope"]') || {}).className || '') }; s.querySelectorAll('dl dt').forEach((dt) => { out[clean(dt)] = [clean(dt.nextElementSibling), clean(dt.nextElementSibling.nextElementSibling)]; }); return out; })(),
    frameCounts: clean(q('[data-part="frame-counts"]')),
    classRows: [...document.querySelectorAll('[data-part="class-table"] li')].map((li) => clean(li)),
    unlabelled: clean(q('[data-part="unlabelled-classes"]')),
    fileScores: clean(q('[data-part="file-scores"]')),
    syntheticNote: clean(q('[data-part="synthetic-note"]')),
    conditions: details ? clean(details.querySelector('[aria-label="Conditions"]')) : null,
    file: details ? Object.fromEntries([...details.querySelectorAll('dl dt')].filter((dt) => !dt.closest('[data-part="scene-scores"]')).map((dt) => [clean(dt), `${clean(dt.nextElementSibling)} | ${clean(dt.nextElementSibling.nextElementSibling)}`])) : null,
    scenes: details ? [...details.querySelectorAll('[aria-label="Scenes in this file"] li')].map(clean) : [],
    tag3d: view ? clean(view.querySelector('span.absolute')) : null,
    legend3d: view ? clean(view.querySelector('.absolute.top-8')) : null,
    pill: view ? [...view.querySelectorAll('div.pointer-events-none.whitespace-nowrap')].map(clean) : [],
    pathNote: view ? clean(view.querySelector('[data-part="path-note"]')) : null,
    photoLegend: clean(q('section[aria-label="Camera image"] .absolute.bottom-2')),
    // (step C) the dialog of the upload: the question before a file is used, or the reason it cannot be
    dialog: (() => {
      const d = q('[role="dialog"][data-part="result-dialog"]');
      if (!d) return null;
      const r = d.getBoundingClientRect();
      const part = (name) => clean(d.querySelector(`[data-part="${name}"]`));
      const body = d.querySelector('.overflow-y-auto');
      return {
        title: d.getAttribute('aria-label'),
        heading: clean(d.querySelector('h2')),
        file: part('file-line'),
        kind: part('file-kind'),
        rows: Object.fromEntries([...d.querySelectorAll('dd[data-row]')].map((dd) => [dd.getAttribute('data-row'), [clean(dd), clean(dd.nextElementSibling), /amber/.test(dd.className) ? 'warn' : 'plain']])),
        notices: [...d.querySelectorAll('[data-part^="notice-"]')].map((p) => ({ part: p.getAttribute('data-part').slice(7), tone: p.getAttribute('data-tone'), text: clean(p) })),
        replaces: part('replaces'),
        kept: part('kept'),
        alert: clean(d.querySelector('[role="alert"]')),
        accepts: part('accepts'),
        buttons: [...d.querySelectorAll('button')].map((b) => clean(b)),
        focused: document.activeElement && d.contains(document.activeElement) ? clean(document.activeElement) : null,
        inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
        width: Math.round(r.width),
        height: Math.round(r.height),
        scrolls: body ? body.scrollHeight > body.clientHeight + 1 : false,
        // text that is cut sideways anywhere in the dialog (nothing in it is meant to be)
        cut: [...d.querySelectorAll('p, dt, dd, span, h2, button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => clean(e).slice(0, 30)),
      };
    })(),
    shield: !!q('[data-part="click-shield"]'),
    cut: { header: cut(header), bar: cut(bar), list: cut(list), details: cut(details) },
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    pageScroll: document.documentElement.scrollHeight > document.documentElement.clientHeight,
  };
};

/** Bind the F10 page helpers to a session opened with `open(browser, { init: INIT })`. */
const bind = (session) => {
  const s = base.bind(session);
  const ui = () => s.page.evaluate(READ_UI);
  const model = () => s.page.evaluate(READ_MODEL);
  const labels = () => s.page.evaluate(READ_LABELS);
  const project = (p) => s.page.evaluate(PROJECT, p);
  const chip = () => s.page.locator('[data-part="model-menu"]');
  const openMenu = async () => { if ((await chip().getAttribute('aria-expanded')) !== 'true') { await chip().click(); await s.wait(250); } };
  const menuItem = (text) => s.page.locator('[role="menu"][aria-label="Model"] button', { hasText: text }).first();
  const CONFIRM = '[role="dialog"][aria-label="Use these 3D results?"]';
  const REJECTED = '[role="dialog"][aria-label="This file cannot be used"]';
  /** A button of the upload's dialog, by its exact text. */
  const dialogButton = (text) => s.page.locator('[role="dialog"][data-part="result-dialog"] button', { hasText: new RegExp(`^${text}$`) });
  /**
   * Hand a file to the hidden upload input and wait until the app has answered. Since step C the answer is
   * a DIALOG: "Use these 3D results?" for a file that can be used, "This file cannot be used" for one that
   * cannot. `ms` is the time until that dialog is on screen (reading the file).
   *   expect: 'accepted' (default) → the question appears; with `confirm` (default) "Use these results" is
   *           clicked and the call returns once the file is the model on screen AND scored.
   *           { confirm: false } leaves the question open for the script to look at.
   *   expect: 'rejected' → the refusal appears and is left open.
   * `worst` is the longest gap between two frames of the page from the hand-over to the end (ms).
   */
  const upload = async (file, { expect = 'accepted', confirm = true } = {}) => {
    await s.page.evaluate(WATCH_FRAMES);
    const started = Date.now();
    await s.page.setInputFiles('input[aria-label="Upload 3D detection results"]', file);
    await s.page.waitForSelector(expect === 'accepted' ? CONFIRM : REJECTED, { timeout: 180000 });
    const ms = Date.now() - started;
    if (expect === 'accepted' && confirm) {
      await dialogButton('Use these results').click();
      await s.page.waitForFunction((name) => { const c = document.querySelector('[data-part="model-menu"]'); return c && c.innerText.includes(name) && !/reading/.test(c.innerText); }, path.basename(file), { timeout: 120000 });
      // … and until the comparison with the labels is done (the bar says "scoring…" meanwhile)
      await s.page.waitForFunction(() => { const h = document.querySelector('[data-part="headline-3d"]'); return !h || !/scoring/.test(h.innerText); }, null, { timeout: 120000 });
    }
    const gaps = await s.page.evaluate(STOP_FRAMES);
    await s.wait(900);
    return { ms, ...gaps };
  };
  const setScore = async (value) => {
    await s.page.locator('input[type="range"]').evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, value);
    await s.wait(500);
  };
  const classChip = (name) => s.page.locator(`button[aria-pressed][aria-label="${name}"]`);
  /**
   * The scene's model wires against the expected boxes: every corner of every expected box must be a
   * vertex (within 2 mm), and every vertex must lie on an edge of the box it belongs to.
   */
  const compareWires = async (expected) => {
    const got = (await model()).wires;
    if (!got) return { ok: expected.length === 0, why: 'no model-boxes object', boxes: 0 };
    const pos = got.positions; const vertices = pos.length / 3;
    const vertex = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    // The app writes the boxes in list order, each as 12 edges of dashes: walk them in that order.
    let at = 0; let worstCorner = 0; let worstOff = 0; let boxes = 0;
    // the colour each box is drawn in (its first vertex), as "#rrggbb"
    // Vertex colours are stored LINEAR (three.js colour management); the screen and the app's constants are sRGB.
    const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
    const hex = (i) => `#${[0, 1, 2].map((k) => Math.round(toSrgb(got.allColors[i * 3 + k]) * 255).toString(16).padStart(2, '0')).join('')}`;
    const colors = [];
    for (const box of expected) {
      if (at < vertices) colors.push(hex(at));
      for (const [a, b] of EDGES) {
        const A = box.corners[a]; const B = box.corners[b];
        if (at >= vertices) return { ok: false, why: `ran out of vertices at box ${boxes}`, boxes };
        // first vertex of the edge is corner a; then dashes until a vertex reaches corner b
        worstCorner = Math.max(worstCorner, distance(vertex(at), A));
        let guard = 0;
        for (;;) {
          worstOff = Math.max(worstOff, toSegment(vertex(at), A, B), toSegment(vertex(at + 1), A, B));
          at += 2; guard += 1;
          if (distance(vertex(at - 1), B) < 2e-3) break;
          if (at >= vertices || guard > 400) return { ok: false, why: `edge of box ${boxes} never reached its far corner`, boxes };
        }
        worstCorner = Math.max(worstCorner, distance(vertex(at - 1), B));
      }
      boxes += 1;
    }
    const byColor = {}; for (const c of colors) byColor[c] = (byColor[c] || 0) + 1;
    return { ok: at === vertices && worstCorner < 2e-3 && worstOff < 2e-3, boxes, vertices, used: at, worstCorner: Number(worstCorner.toExponential(2)), worstOff: Number(worstOff.toExponential(2)), byColor, colors };
  };
  const storageKeys = () => s.page.evaluate(() => ({ local: Object.keys(localStorage).sort(), session: Object.keys(sessionStorage).sort() }));
  return { ...s, ui, model, labels, project, chip, openMenu, menuItem, upload, dialogButton, setScore, classChip, compareWires, storageKeys };
};

module.exports = { ...base, bind, expectedBoxes, readResults, cornersThree, EDGES, distance, REPO };
