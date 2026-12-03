// F10 (3D detection results), design phase (2026-11-30): what does DRAWING the model's 3D boxes cost?
// Nothing in the app is changed: wire boxes built from a real result file are injected into the
// running three.js scene of the production build (:3100) and measured there.
//   usage: node cost.js <repoRoot> <outDir> <result.json> [gl: soft|gpu]
// The result file is NOT in the repository (see ../2026-11-30_prep/megvii_facts.txt).
const { open, OUT, REPO, fs, path } = require('../../fix-usage/checks/lib');
const { chromium } = require(REPO + '/node_modules/playwright');
const RESULT = process.argv[4];
const GL = process.argv[5] || 'soft';
const log = [];
const say = (...a) => { const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); log.push(line); console.log(line); };

// ---- plain-JS coordinate math (the app's own is lib/geometry/transforms) ----
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotate = (q, v) => { const u = [q[1], q[2], q[3]]; const t = cross(u, v).map((n) => 2 * n); const c = cross(u, t); return [v[0] + q[0] * t[0] + c[0], v[1] + q[0] * t[1] + c[1], v[2] + q[0] * t[2] + c[2]]; };
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
const globalToThree = (p, ego) => { const d = [p[0] - ego.translation[0], p[1] - ego.translation[1], p[2] - ego.translation[2]]; const e = rotate(conj(ego.rotation), d); return [-e[1], e[2], -e[0]]; };
const EDGES = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
/** The 12 edges of a result box as 24 points (72 numbers), in the render frame of `ego`. size = [w, l, h]. */
const boxEdges = (box, ego) => {
  const [w, l, h] = box.size;
  const corners = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const local = rotate(box.rotation, [(sx * l) / 2, (sy * w) / 2, (sz * h) / 2]);
    corners.push(globalToThree([box.translation[0] + local[0], box.translation[1] + local[1], box.translation[2] + local[2]], ego));
  }
  return EDGES.flatMap(([a, b]) => [...corners[a], ...corners[b]]);
};
/** The same edges cut into dashes of `on` metres with gaps of `off` metres. */
const dashed = (flat, on = 0.35, off = 0.25) => {
  const out = [];
  for (let i = 0; i < flat.length; i += 6) {
    const a = flat.slice(i, i + 3); const b = flat.slice(i + 3, i + 6);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let s = 0; s < len; s += on + off) out.push(...at(s / len), ...at(Math.min(len, s + on) / len));
  }
  return out;
};

const result = JSON.parse(fs.readFileSync(RESULT, 'utf-8')).results;
const sceneFile = (name) => JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${name}/frames.json`), 'utf-8'));

const INIT = () => {
  const target = new EventTarget();
  window.__THREE_DEVTOOLS__ = target;
  window.__renderers = []; window.__scenes = [];
  target.addEventListener('observe', (e) => {
    if (e.detail && e.detail.isWebGLRenderer) window.__renderers.push(e.detail);
    if (e.detail && e.detail.isScene) window.__scenes.push(e.detail);
  });
};
// In the page: replace the injected boxes by a variant. `data` = one flat array per box.
const SET_VARIANT = ([kind, data]) => {
  const scene = window.__scenes[window.__scenes.length - 1];
  let wire = null;
  scene.traverse((o) => { if (!wire && o.isLineSegments && o.material && o.material.isLineBasicMaterial) wire = o; });
  const LineSegments = wire.constructor;
  const Material = wire.material.constructor;
  const Attribute = wire.geometry.attributes.position.constructor;
  const Geometry = Object.getPrototypeOf(wire.geometry.constructor.prototype).constructor;
  const Group = Object.getPrototypeOf(scene.constructor.prototype).constructor;
  if (window.__pred) { scene.remove(window.__pred); window.__pred.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); }); window.__pred = null; }
  if (kind === 'none') return { added: 0, vertices: 0 };
  const root = new Group();
  const geometryOf = (flat) => { const g = new Geometry(); g.setAttribute('position', new Attribute(new Float32Array(flat), 3)); return g; };
  let added = 0; let vertices = 0;
  if (kind === 'perBox') {
    for (const flat of data) { root.add(new LineSegments(geometryOf(flat), new Material({ color: '#f59e0b' }))); added += 1; vertices += flat.length / 3; }
  } else {
    const flat = data.flat();
    root.add(new LineSegments(geometryOf(flat), new Material({ color: '#f59e0b' }))); added = 1; vertices = flat.length / 3;
  }
  scene.add(root); window.__pred = root;
  return { added, vertices };
};
const drawCalls = (page) => page.evaluate(async () => {
  const renderer = window.__renderers[window.__renderers.length - 1];
  const seen = [];
  for (let i = 0; i < 20; i += 1) { await new Promise((r) => requestAnimationFrame(r)); seen.push(renderer.info.render.calls); }
  seen.sort((a, b) => a - b);
  return seen[Math.floor(seen.length / 2)];
});
const framesPerSecond = (page, ms = 3000) => page.evaluate(async (ms) => {
  let n = 0; const start = performance.now();
  while (performance.now() - start < ms) { await new Promise((r) => requestAnimationFrame(r)); n += 1; }
  return Math.round((n / (performance.now() - start)) * 10000) / 10;
}, ms);

(async () => {
  const args = GL === 'gpu' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await chromium.launch({ args: ['--lang=en-US', ...args] });
  say(`# F10 · cost of drawing the model's 3D boxes · ${GL} · ${new Date().toISOString()}`);

  // the frame of each val scene with the most boxes in the file
  const targets = [];
  for (const name of ['scene-0916', 'scene-0103', 'scene-0553', 'scene-0796']) {
    const raw = sceneFile(name);
    let best = 0;
    raw.frames.forEach((f, i) => { if ((result[f.token] || []).length > (result[raw.frames[best].token] || []).length) best = i; });
    targets.push({ name, frameNumber: best + 1, raw });
  }
  targets.sort((a, b) => (result[b.raw.frames[b.frameNumber - 1].token] || []).length - (result[a.raw.frames[a.frameNumber - 1].token] || []).length);
  const runs = [{ name: 'scene-0916', frameNumber: 1, raw: sceneFile('scene-0916') }, targets[0]];

  // 0. the floor, as recorded: scene-0916 frame 1 (40 boxes) → 41 calls at 1440×900, 42 at 1536×700
  for (const [w, h] of [[1440, 900], [1536, 700]]) {
    const s = await open(browser, { width: w, height: h, init: INIT });
    await s.load(); await s.wait(3000);
    const header = await s.text('header', 200);
    say(`FLOOR ${w}×${h}: ${await drawCalls(s.page)} draw calls · ${(/Frame \d+\/\d+ · \d+ boxes/.exec(header) || [header])[0]}`);
    if (w === 1440) {
      const renderer = await s.page.evaluate(() => { const c = document.querySelector('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; }).catch(() => 'unreadable');
      say(`RENDERER ${renderer}`);
    }
    await s.context.close();
  }

  for (const { name, frameNumber, raw } of runs) {
    const frame = raw.frames[frameNumber - 1];
    const boxes = result[frame.token] || [];
    const edges = (min) => boxes.filter((b) => b.detection_score >= min).map((b) => boxEdges(b, frame.egoPose));
    const all = edges(0); const strong = edges(0.3);
    const s = await open(browser, { width: 1536, height: 700, init: INIT });
    await s.load();
    if (name !== 'scene-0916') await s.scene(name);
    if (frameNumber !== 1) await s.frame(frameNumber);
    await s.wait(4000);
    const header = await s.text('header', 200);
    say(`\n## ${name} frame ${frameNumber} · ${(/Frame \d+\/\d+ · \d+ boxes/.exec(header) || [header])[0]} · model boxes in the file ${all.length} (score ≥ 0.3: ${strong.length})`);
    await s.page.evaluate(() => { document.querySelector('canvas').__mark = 'same'; });
    const variants = [
      ['off', 'none', null],
      ['score ≥ 0.3 · one object per box', 'perBox', strong],
      ['score ≥ 0.3 · all boxes in ONE object', 'merged', strong],
      ['all in the file · one object per box', 'perBox', all],
      ['all in the file · all boxes in ONE object', 'merged', all],
      ['all in the file · ONE object, dashed (edges cut into dashes)', 'merged', all.map((flat) => dashed(flat))],
    ];
    for (let round = 1; round <= 2; round += 1) {
      for (const [label, kind, payload] of variants) {
        const info = await s.page.evaluate(SET_VARIANT, [kind, payload]);
        await s.wait(700);
        const calls = await drawCalls(s.page);
        const fps = await framesPerSecond(s.page);
        say(`round ${round} | ${label.padEnd(62)} | objects ${String(info.added).padStart(3)} | vertices ${String(info.vertices).padStart(6)} | draw calls ${String(calls).padStart(3)} | ${String(fps).padStart(5)} fps`);
      }
    }
    await s.page.evaluate(SET_VARIANT, ['merged', all.map((flat) => dashed(flat))]);
    await s.wait(800);
    await s.page.screenshot({ path: path.join(OUT, `cost_${GL}_${name}_all_dashed.jpg`), type: 'jpeg', quality: 86 });
    await s.page.evaluate(SET_VARIANT, ['none', null]);
    await s.wait(700);
    const mark = await s.page.evaluate(() => document.querySelector('canvas').__mark);
    say(`after switching off: ${await drawCalls(s.page)} draw calls · same canvas: ${mark === 'same'} · page errors: ${s.errors.length}${s.errors.length ? ' ' + s.errors.slice(0, 2).join(' | ') : ''}`);
    await s.context.close();
  }
  fs.writeFileSync(path.join(OUT, `cost_${GL}.txt`), log.join('\n') + '\n');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
