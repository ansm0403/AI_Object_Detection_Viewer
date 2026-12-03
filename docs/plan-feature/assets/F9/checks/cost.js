// Trajectory view, design phase (2026-11-30): what does drawing trajectories COST?
// Nothing in the app is changed: the lines are injected into the running three.js
// scene of the production build (:3100) and measured there.
//   usage: node cost.js <repoRoot> <outDir> [gl: soft|gpu]
// Results of 2026-11-30: ../2026-11-30_measure/cost_soft.txt and cost_gpu.txt.
const { launch, open, OUT, REPO, fs, path } = require('../../fix-usage/checks/lib');
const { chromium } = require(REPO + '/node_modules/playwright');
const GL = process.argv[4] || 'soft';
const log = [];
const say = (...a) => { const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); log.push(line); console.log(line); };

// ---- plain-JS coordinate math (the app's own is lib/geometry/transforms) ----
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotate = (q, v) => { // q = [w, x, y, z]
  const u = [q[1], q[2], q[3]];
  const t = cross(u, v).map((n) => 2 * n);
  const c = cross(u, t);
  return [v[0] + q[0] * t[0] + c[0], v[1] + q[0] * t[1] + c[1], v[2] + q[0] * t[2] + c[2]];
};
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
const globalToThree = (p, ego) => {
  const d = [p[0] - ego.translation[0], p[1] - ego.translation[1], p[2] - ego.translation[2]];
  const e = rotate(conj(ego.rotation), d);
  return [-e[1], e[2], -e[0]];
};

function trajectories(sceneName, frameNumber) {
  const raw = JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${sceneName}/frames.json`), 'utf-8'));
  const current = raw.frames[frameNumber - 1];
  const tracks = new Map();
  raw.frames.forEach((frame, index) => {
    for (const a of frame.annotations) {
      if (!tracks.has(a.instanceToken)) tracks.set(a.instanceToken, []);
      tracks.get(a.instanceToken).push({ index, p: globalToThree(a.translation, current.egoPose) });
    }
  });
  const inFrame = new Set(current.annotations.map((a) => a.instanceToken));
  const all = [...tracks.entries()].filter(([, t]) => t.length >= 2);
  const strips = (list) => list.map(([, t]) => t.flatMap((x) => x.p));
  const merged = (list) => list.flatMap(([, t]) => { const out = []; for (let i = 1; i < t.length; i += 1) out.push(...t[i - 1].p, ...t[i].p); return out; });
  const ofFrame = all.filter(([id]) => inFrame.has(id));
  const longest = [...ofFrame].sort((a, b) => b[1].length - a[1].length)[0];
  return {
    boxesInFrame: current.annotations.length,
    all: { objects: all.length, strips: strips(all), merged: merged(all) },
    frame: { objects: ofFrame.length, strips: strips(ofFrame), merged: merged(ofFrame) },
    one: { objects: 1, strips: strips([longest]), merged: merged([longest]) },
  };
}

const INIT = () => {
  const target = new EventTarget();
  window.__THREE_DEVTOOLS__ = target;
  window.__renderers = []; window.__scenes = [];
  target.addEventListener('observe', (e) => {
    if (e.detail && e.detail.isWebGLRenderer) window.__renderers.push(e.detail);
    if (e.detail && e.detail.isScene) window.__scenes.push(e.detail);
  });
};

// In the page: replace the injected trajectory objects by a variant.
const SET_VARIANT = ([kind, data]) => {
  const scene = window.__scenes[window.__scenes.length - 1];
  let wire = null;
  scene.traverse((o) => { if (!wire && o.isLineSegments && o.material && o.material.isLineBasicMaterial) wire = o; });
  const LineSegments = wire.constructor;
  const Line = Object.getPrototypeOf(LineSegments.prototype).constructor;
  const Material = wire.material.constructor;
  const Attribute = wire.geometry.attributes.position.constructor;
  const Geometry = Object.getPrototypeOf(wire.geometry.constructor.prototype).constructor;
  const Group = Object.getPrototypeOf(scene.constructor.prototype).constructor; // Object3D
  if (window.__traj) { scene.remove(window.__traj); window.__traj.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); }); window.__traj = null; }
  if (kind === 'none') return { added: 0, names: [Line.name, LineSegments.name, Geometry.name] };
  const root = new Group();
  const geometryOf = (flat) => { const g = new Geometry(); g.setAttribute('position', new Attribute(flat, 3)); return g; };
  let added = 0;
  if (kind === 'perObject') {
    for (const flat of data) { root.add(new Line(geometryOf(flat), new Material({ color: '#facc15' }))); added += 1; }
  } else if (kind === 'merged') {
    root.add(new LineSegments(geometryOf(data), new Material({ color: '#facc15' }))); added = 1;
  } else if (kind === 'mergedPastFuture') {
    // two objects that share ONE geometry and differ in draw range + material
    const g = geometryOf(data);
    const half = Math.floor(data.length / 6 / 2) * 2;
    const past = new LineSegments(g, new Material({ color: '#facc15' }));
    const future = new LineSegments(g, new Material({ color: '#facc15', transparent: true, opacity: 0.35 }));
    // draw range is per geometry, so the two halves need geometry groups + a material array instead
    g.addGroup(0, half, 0); g.addGroup(half, data.length / 3 - half, 1);
    const both = new LineSegments(g, [past.material, future.material]);
    root.add(both); added = 1;
  }
  scene.add(root); window.__traj = root;
  return { added };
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
async function jsPerSecond(client, page, ms = 4000) {
  await client.send('Profiler.start');
  await page.waitForTimeout(ms);
  const { profile } = await client.send('Profiler.stop');
  const self = new Map(profile.nodes.map((n) => [n.id, 0]));
  const dt = profile.timeDeltas; const samples = profile.samples;
  for (let i = 0; i < samples.length; i += 1) self.set(samples[i], (self.get(samples[i]) || 0) + (dt[i] || 0));
  let total = 0; let js = 0;
  for (const node of profile.nodes) {
    const t = self.get(node.id) || 0; total += t;
    const name = node.callFrame.functionName;
    if (name !== '(idle)' && name !== '(program)') js += t;
  }
  return Math.round((js / total) * 10000) / 10; // ms of JS per second
}

(async () => {
  const args = GL === 'gpu'
    ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await chromium.launch({ args: ['--lang=en-US', ...args] });
  say(`# trajectory draw cost · ${GL} · ${new Date().toISOString()}`);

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

  for (const [sceneName, frameNumber] of [['scene-0916', 1], ['scene-0061', 20]]) {
    const data = trajectories(sceneName, frameNumber);
    const s = await open(browser, { width: 1536, height: 700, init: INIT });
    await s.load();
    if (sceneName !== 'scene-0916') await s.scene(sceneName);
    if (frameNumber !== 1) { await s.frame(frameNumber); }
    await s.wait(4000);
    const header = await s.text('header', 200);
    say(`\n## ${sceneName} frame ${frameNumber} · ${(/Frame \d+\/\d+ · \d+ boxes/.exec(header) || [header])[0]} · boxes in file ${data.boxesInFrame}`);
    say(`objects with a trajectory (≥ 2 frames): whole scene ${data.all.objects} (${data.all.merged.length / 6} segments) · in this frame ${data.frame.objects} (${data.frame.merged.length / 6} segments) · one object ${data.one.merged.length / 6} segments`);
    const client = await s.page.context().newCDPSession(s.page);
    await client.send('Profiler.enable');
    await client.send('Profiler.setSamplingInterval', { interval: 200 });
    await s.page.evaluate(() => { document.querySelector('canvas').__mark = 'same'; });

    const variants = [
      ['off', 'none', null],
      ['one object · 1 line', 'perObject', data.one.strips],
      ['objects of this frame · one line each', 'perObject', data.frame.strips],
      ['objects of this frame · merged', 'merged', data.frame.merged],
      ['objects of this frame · merged, past/future as 2 groups', 'mergedPastFuture', data.frame.merged],
      ['whole scene · one line each', 'perObject', data.all.strips],
      ['whole scene · merged', 'merged', data.all.merged],
    ];
    for (let round = 1; round <= 2; round += 1) {
      for (const [label, kind, payload] of variants) {
        const info = await s.page.evaluate(SET_VARIANT, [kind, payload]);
        await s.wait(700);
        const calls = await drawCalls(s.page);
        const fps = await framesPerSecond(s.page);
        const js = await jsPerSecond(client, s.page);
        say(`round ${round} | ${label.padEnd(58)} | objects added ${String(info.added).padStart(3)} | draw calls ${String(calls).padStart(3)} | ${String(fps).padStart(5)} fps | JS ${String(js).padStart(6)} ms/s`);
      }
    }
    // leave one variant on for a picture, then switch it off and confirm the floor is back
    await s.page.evaluate(SET_VARIANT, ['merged', data.frame.merged]);
    await s.wait(800);
    await s.page.screenshot({ path: path.join(OUT, `cost_${GL}_${sceneName}_merged.jpg`), type: 'jpeg', quality: 86 });
    await s.page.evaluate(SET_VARIANT, ['none', null]);
    await s.wait(700);
    const mark = await s.page.evaluate(() => document.querySelector('canvas').__mark);
    say(`after switching off: ${await drawCalls(s.page)} draw calls · same canvas: ${mark === 'same'} · page errors: ${s.errors.length}${s.errors.length ? ' ' + s.errors.slice(0, 2).join(' | ') : ''}`);
    await s.context.close();
  }
  fs.writeFileSync(path.join(OUT, `cost_${GL}.txt`), log.join('\n') + '\n');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
