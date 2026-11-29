// MOCKUPS, not checks (2026-11-30): what a trajectory view could look like, drawn
// onto the real app (production build on :3100) before any source file is touched.
//  - 3D: real three.js lines and points are added to the RUNNING scene (so they sit
//    exactly where the app would draw them: 1px WebGL lines, the real camera).
//  - Top view: SVG elements are added to the editor's own <svg>.
//  - Buttons / legends: small DOM elements with inline styles.
// "now" shots are the app as it is. Nothing here is the implementation.
//   usage: node mock.js <repoRoot> <outDir> [screens, e.g. A,B]
const { SEL, launch, open, OUT, REPO, fs, path } = require('../../fix-usage/checks/lib');
const WANT = (process.argv[4] || 'A,B,C,D,E,R,F').split(',');
const SCENE = 'scene-0916';
const BUS = '8a26f7';
const log = [];
const say = (...a) => { const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); log.push(line); console.log(line); };

// ---- plain-JS coordinate math (the app's own is lib/geometry/transforms) ----
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotate = (q, v) => { const u = [q[1], q[2], q[3]]; const t = cross(u, v).map((n) => 2 * n); const c = cross(u, t); return [v[0] + q[0] * t[0] + c[0], v[1] + q[0] * t[1] + c[1], v[2] + q[0] * t[2] + c[2]]; };
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
const globalToThree = (p, ego) => { const d = [p[0] - ego.translation[0], p[1] - ego.translation[1], p[2] - ego.translation[2]]; const e = rotate(conj(ego.rotation), d); return [-e[1], e[2], -e[0]]; };

const CLASS_COLOR = { 'vehicle.car': '#fda4af', 'human.pedestrian': '#86efac', 'vehicle.bicycle': '#fde047', 'static_object.bicycle_rack': '#38bdf8', 'vehicle.truck': '#fdba74', 'vehicle.bus': '#c4b5fd', 'vehicle.motorcycle': '#f9a8d4' };
const colorOf = (category) => { const key = Object.keys(CLASS_COLOR).find((k) => category.startsWith(k)); return key ? CLASS_COLOR[key] : '#a1a1aa'; };

const raw = JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${SCENE}/frames.json`), 'utf-8'));

/** Every object's positions over the scene, in the render frame of `frameNumber`. The point is the box's BOTTOM centre. */
function tracksAt(frameNumber, moved = {}) {
  const ego = raw.frames[frameNumber - 1].egoPose;
  const tracks = new Map();
  raw.frames.forEach((frame, index) => {
    for (const a of frame.annotations) {
      const bottom = [a.translation[0], a.translation[1], a.translation[2] - a.size[2] / 2];
      const shift = moved[`${a.instanceToken.slice(0, 6)}@${index + 1}`];
      if (shift) { bottom[0] += shift[0]; bottom[1] += shift[1]; }
      if (!tracks.has(a.instanceToken)) tracks.set(a.instanceToken, { id: a.instanceToken, category: a.category, points: [] });
      tracks.get(a.instanceToken).points.push({ frame: index + 1, p: globalToThree(bottom, ego) });
    }
  });
  const egoPath = raw.frames.map((frame, index) => ({ frame: index + 1, p: globalToThree(frame.egoPose.translation, ego) }));
  const inFrame = new Set(raw.frames[frameNumber - 1].annotations.map((a) => a.instanceToken));
  return { tracks, egoPath, inFrame };
}
const flat = (points) => points.flatMap((x) => x.p);
const find = (tracks, prefix) => [...tracks.values()].find((t) => t.id.startsWith(prefix));

// ---- in the page ----
const INIT = () => {
  const target = new EventTarget();
  window.__THREE_DEVTOOLS__ = target;
  window.__scenes = [];
  target.addEventListener('observe', (e) => { if (e.detail && e.detail.isScene) window.__scenes.push(e.detail); });
};
/** Replace the injected 3D objects. spec = { lines: [{ pts, color, opacity, loop }], dots: [{ pts, color, size, opacity }] } */
const DRAW3D = (spec) => {
  const scene = window.__scenes[window.__scenes.length - 1];
  let wire = null; let cloud = null;
  scene.traverse((o) => { if (!wire && o.isLineSegments && o.material && o.material.isLineBasicMaterial) wire = o; if (!cloud && o.isPoints) cloud = o; });
  const LineSegments = wire.constructor;
  const Line = Object.getPrototypeOf(LineSegments.prototype).constructor;
  const LineMaterial = wire.material.constructor;
  const Attribute = wire.geometry.attributes.position.constructor;
  const Geometry = Object.getPrototypeOf(wire.geometry.constructor.prototype).constructor;
  const Object3D = Object.getPrototypeOf(scene.constructor.prototype).constructor;
  if (window.__traj) { scene.remove(window.__traj); window.__traj.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); }); window.__traj = null; }
  if (!spec) return 'cleared';
  const root = new Object3D();
  const geometryOf = (pts) => { const g = new Geometry(); g.setAttribute('position', new Attribute(pts, 3)); return g; };
  for (const line of spec.lines || []) {
    if (line.pts.length < 6) continue;
    const material = new LineMaterial({ color: line.color, transparent: (line.opacity ?? 1) < 1, opacity: line.opacity ?? 1, depthTest: false });
    const object = new (line.segments ? LineSegments : Line)(geometryOf(line.pts), material);
    object.renderOrder = 10; root.add(object);
  }
  if (cloud && spec.dots) {
    const Points = cloud.constructor; const PointsMaterial = cloud.material.constructor;
    for (const dot of spec.dots) {
      if (dot.pts.length < 3) continue;
      const material = new PointsMaterial({ color: dot.color, size: dot.size, sizeAttenuation: false, transparent: (dot.opacity ?? 1) < 1, opacity: dot.opacity ?? 1, depthTest: false });
      const object = new Points(geometryOf(dot.pts), material);
      object.renderOrder = 11; root.add(object);
    }
  }
  scene.add(root); window.__traj = root;
  return `lines ${(spec.lines || []).length}, dot sets ${(spec.dots || []).length}, points object found: ${!!cloud}`;
};
/** Put the 3D camera somewhere (position + where it looks). */
const CAMERA = ([position, target]) => {
  const scene = window.__scenes[window.__scenes.length - 1];
  const state = scene.__r3f.root.getState();
  const controls = state.controls;
  controls.enableDamping = false; controls.update(); controls.enableDamping = true;
  state.camera.position.set(position[0], position[1], position[2]);
  controls.target.set(target[0], target[1], target[2]);
  controls.update();
  return { position: state.camera.position.toArray().map((n) => Math.round(n * 10) / 10), target: controls.target.toArray().map((n) => Math.round(n * 10) / 10) };
};
const CAMERA_READ = () => { const state = window.__scenes[window.__scenes.length - 1].__r3f.root.getState(); return { position: state.camera.position.toArray().map((n) => Math.round(n * 10) / 10), target: state.controls.target.toArray().map((n) => Math.round(n * 10) / 10) }; };

/** A legend line under the 3D view's name tag (the place the evaluate legend uses). */
const LEGEND3D = (chips) => {
  const view = document.querySelector('section[aria-label="3D view"]');
  const host = view.querySelector('canvas').closest('.relative');
  host.querySelectorAll('[data-mock="legend"]').forEach((e) => e.remove());
  if (!chips) return null;
  const chip = (html) => `<span style="display:inline-flex;align-items:center;gap:5px;border-radius:4px;padding:2px 6px;font-size:10px;line-height:15px;color:#d4d4d8;background:rgba(9,9,11,.7);box-shadow:0 0 0 1px #3f3f46;white-space:nowrap">${html}</span>`;
  const row = `<div data-mock="legend" data-part="path-legend" style="display:flex;flex-wrap:wrap;gap:4px">${chips.map(chip).join('')}</div>`;
  // evaluate / explore already have a column under the name tag: the path legend goes below what is there
  const column = host.querySelector('.absolute.top-8');
  if (column) column.insertAdjacentHTML('beforeend', row);
  else host.insertAdjacentHTML('beforeend', `<div data-mock="legend" style="position:absolute;top:32px;left:8px;right:8px;z-index:10;pointer-events:none;display:flex;flex-direction:column;align-items:flex-start;gap:4px">${row}</div>`);
  const b = host.getBoundingClientRect();
  const made = [...host.querySelectorAll('[data-part="path-legend"] > span')].map((c) => c.getBoundingClientRect());
  const stack = column || host.querySelector('[data-mock="legend"]');
  return { chipWidths: made.map((r) => Math.round(r.width)), rows: new Set(made.map((r) => Math.round(r.top))).size, viewWidth: Math.round(b.width), allInsideView: made.every((r) => r.right <= b.right - 8), blockUnderNameTagHeight: Math.round(stack.getBoundingClientRect().height) };
};
/** A toggle next to "Follow" in the timeline (a copy of that button, so it looks like the app's own). */
const BUTTON_TIMELINE = ([label, on]) => {
  document.querySelectorAll('[data-mock="path-button"]').forEach((e) => e.remove());
  const follow = [...document.querySelectorAll('section[aria-label="Frames"] button')].find((b) => /Follow/.test(b.innerText));
  if (!follow) return 'no Follow button';
  const cellsBefore = [...document.querySelectorAll('section[aria-label="Frames"] button[aria-label^="Frame "]')];
  const before = { controlsWidth: Math.round(follow.parentElement.parentElement.getBoundingClientRect().width), frameCellWidth: cellsBefore.length ? Math.round(cellsBefore[0].getBoundingClientRect().width * 10) / 10 : null };
  const copy = follow.cloneNode(true);
  copy.setAttribute('data-mock', 'path-button');
  copy.setAttribute('aria-label', 'Show the path of the selected object');
  copy.innerHTML = `<span aria-hidden="true">⌇</span>${label}`;
  if (on) { copy.style.background = '#e4e4e7'; copy.style.color = '#09090b'; copy.style.boxShadow = 'none'; }
  follow.insertAdjacentElement('afterend', copy);
  const block = follow.parentElement.parentElement.getBoundingClientRect();
  const cells = [...document.querySelectorAll('section[aria-label="Frames"] button[aria-label^="Frame "]')];
  const cell = cells.length ? cells[0].getBoundingClientRect().width : null;
  const row = follow.parentElement; const tops = [...row.children].map((c) => Math.round(c.getBoundingClientRect().top));
  return { before, controlsWidth: Math.round(block.width), frameCellWidth: cell ? Math.round(cell * 10) / 10 : null, buttonWidth: Math.round(copy.getBoundingClientRect().width), oneLine: new Set(tops).size === 1 };
};
/** A toggle left of "Reset view" inside the 3D view. */
const BUTTON_3D = ([label, on]) => {
  document.querySelectorAll('[data-mock="path-button"]').forEach((e) => e.remove());
  const reset = document.querySelector('[data-part="reset-view"]');
  if (!reset) return 'no Reset view';
  const wide = reset.getBoundingClientRect().width > 40;
  const copy = reset.cloneNode(true);
  copy.setAttribute('data-mock', 'path-button'); copy.removeAttribute('data-part');
  copy.innerHTML = `<span aria-hidden="true">⌇</span>${wide ? `<span>${label}</span>` : ''}`;
  copy.style.right = `${8 + reset.getBoundingClientRect().width + 6}px`;
  if (on) { copy.style.background = '#e4e4e7'; copy.style.color = '#09090b'; copy.style.boxShadow = 'none'; }
  reset.insertAdjacentElement('beforebegin', copy);
  const tag = [...reset.parentElement.children].find((e) => /^LIDAR/i.test((e.innerText || '').trim())) || null;
  const a = copy.getBoundingClientRect(); const t = tag ? tag.getBoundingClientRect() : null;
  return { buttonLeft: Math.round(a.left), nameTag: tag ? (tag.innerText || '').replace(/\s+/g, ' ').trim() : null, nameTagWidth: t ? Math.round(t.width) : null, nameTagRight: t ? Math.round(t.right) : null, gapToNameTag: t ? Math.round(a.left - t.right) : null, wide };
};
/** The path of the box being edited, in the top view's own <svg> (its units are metres: [render X, render Z]). */
const DRAW_BEV = (spec) => {
  const svg = document.querySelector('svg[aria-label="Top view of the frame"]');
  if (!svg) return 'no top view';
  svg.querySelectorAll('[data-mock]').forEach((e) => e.remove());
  if (!spec) return 'cleared';
  const px = svg.viewBox.baseVal.width / svg.getBoundingClientRect().width;
  const ns = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(ns, 'g'); g.setAttribute('data-mock', 'path'); g.setAttribute('pointer-events', 'none');
  const poly = (pts, opacity, dash) => { const e = document.createElementNS(ns, 'polyline'); e.setAttribute('points', pts.map((p) => `${p[0]},${p[1]}`).join(' ')); e.setAttribute('fill', 'none'); e.setAttribute('stroke', '#ffffff'); e.setAttribute('stroke-width', '1.5'); e.setAttribute('stroke-opacity', String(opacity)); e.setAttribute('vector-effect', 'non-scaling-stroke'); if (dash) e.setAttribute('stroke-dasharray', dash); g.appendChild(e); };
  poly(spec.past, 0.95); poly(spec.future, 0.4);
  const dot = (p, r, opacity) => { const e = document.createElementNS(ns, 'circle'); e.setAttribute('cx', p[0]); e.setAttribute('cy', p[1]); e.setAttribute('r', r * px); e.setAttribute('fill', '#ffffff'); e.setAttribute('fill-opacity', String(opacity)); g.appendChild(e); };
  spec.past.slice(0, -1).forEach((p) => dot(p, 2.5, 0.95)); spec.future.slice(1).forEach((p) => dot(p, 2.5, 0.4));
  const target = svg.querySelector('[data-part="target"]');
  svg.insertBefore(g, target);
  return `past ${spec.past.length} points, future ${spec.future.length}`;
};
const cutCheck = () => {
  const cut = (root) => (root ? [...root.querySelectorAll('span, button, p, h2, h3')].filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).overflowX !== 'auto').map((el) => (el.innerText || '').replace(/\s+/g, ' ').slice(0, 40)) : []);
  return { pageScrollsSideways: document.documentElement.scrollWidth > document.documentElement.clientWidth, cutInTimeline: cut(document.querySelector('section[aria-label="Frames"]')).slice(0, 5), cutIn3D: cut(document.querySelector('section[aria-label="3D view"]')).slice(0, 5) };
};

// ---- what is drawn ----
const WHITE = '#ffffff';
const selectedSpec = (track, frameNumber, { split = true, dots = true } = {}) => {
  const past = track.points.filter((x) => x.frame <= frameNumber);
  const future = track.points.filter((x) => x.frame >= frameNumber);
  const lines = split
    ? [{ pts: flat(past), color: WHITE, opacity: 1 }, { pts: flat(future), color: WHITE, opacity: 0.35 }]
    : [{ pts: flat(track.points), color: WHITE, opacity: 1 }];
  const dotSets = !dots ? [] : split
    ? [{ pts: flat(past.filter((x) => x.frame !== frameNumber)), color: WHITE, size: 5 }, { pts: flat(future.filter((x) => x.frame !== frameNumber)), color: WHITE, size: 5, opacity: 0.4 }]
    : [{ pts: flat(track.points.filter((x) => x.frame !== frameNumber)), color: WHITE, size: 5 }];
  return { lines, dots: dotSets };
};
const othersSpec = (tracks, inFrame, except, opacity) => ({
  lines: [...tracks.values()].filter((t) => inFrame.has(t.id) && !t.id.startsWith(except) && t.points.length >= 2).map((t) => ({ pts: flat(t.points), color: colorOf(t.category), opacity })),
});
/** A flat arrow on the ground at the car's place, pointing forward (render −Z). A marker, not the car's outline. */
const carMarker = () => {
  const outline = [[0, -2.6], [1.1, 1.4], [0, 0.7], [-1.1, 1.4]].map(([x, z]) => [x, 0.02, z]);
  const pts = []; outline.forEach((p, i) => { const q = outline[(i + 1) % outline.length]; pts.push(...p, ...q); });
  return { pts, color: '#e4e4e7', opacity: 1, segments: true };
};
const egoSpec = (egoPath, frameNumber, withPath) => ({
  lines: [carMarker(), ...(withPath ? [{ pts: flat(egoPath.filter((x) => x.frame <= frameNumber)), color: '#a1a1aa', opacity: 1 }, { pts: flat(egoPath.filter((x) => x.frame >= frameNumber)), color: '#a1a1aa', opacity: 0.4 }] : [])],
  dots: withPath ? [{ pts: flat(egoPath.filter((x) => x.frame !== frameNumber)), color: '#a1a1aa', size: 4 }] : [],
});
const merge = (...specs) => ({ lines: specs.flatMap((s) => s.lines || []), dots: specs.flatMap((s) => s.dots || []) });

const LEGEND_CHIPS = [
  '<span style="display:inline-block;width:5px;height:5px;background:#fff"></span>box position in each frame (0.5 s apart)',
  '<span style="display:inline-block;width:14px;height:1px;background:#fff"></span>straight line between frames — not measured',
];

(async () => {
  const browser = await launch();
  const start = async (width, height, frameNumber, objectPrefix) => {
    const s = await open(browser, { width, height, init: INIT });
    await s.load();
    if (frameNumber !== 1) { await s.frame(frameNumber); await s.wait(2500); }
    if (objectPrefix) { await s.row(objectPrefix).click(); await s.wait(1200); }
    const shot = async (name) => { await s.parkMouse(); await s.wait(400); await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 86 }); say('SHOT', name); };
    const draw = async (spec) => say('  3D:', await s.page.evaluate(DRAW3D, spec));
    return { ...s, shot, draw };
  };

  // Where the ground is: the height (render y) of the boxes' bottoms in frame 20.
  {
    const { tracks, inFrame } = tracksAt(20);
    const ys = [...tracks.values()].filter((t) => inFrame.has(t.id)).map((t) => t.points.find((x) => x.frame === 20).p[1]).sort((a, b) => a - b);
    say(`FACT box bottoms in frame 20 (render y, the car's origin is 0): min ${ys[0].toFixed(2)} · median ${ys[Math.floor(ys.length / 2)].toFixed(2)} · max ${ys[ys.length - 1].toFixed(2)} m (${ys.length} boxes)`);
  }

  // A camera that shows the bus's whole path (found by looking; the default view is kept for the "now" shot).
  const VIEW_BUS = null;

  if (WANT.includes('A')) {
    const FRAME = 20;
    const s = await start(1536, 700, FRAME, BUS);
    const { tracks, egoPath, inFrame } = tracksAt(FRAME);
    const bus = find(tracks, BUS);
    say('camera (default view):', await s.page.evaluate(CAMERA_READ));
    if (VIEW_BUS) say('camera set:', await s.page.evaluate(CAMERA, VIEW_BUS));
    await s.shot('A0_now');
    await s.draw(selectedSpec(bus, FRAME, { split: false }));
    await s.shot('A1_selected_only');
    await s.draw(merge(othersSpec(tracks, inFrame, BUS, 0.9), selectedSpec(bus, FRAME, { split: false })));
    await s.shot('A2_all_in_frame');
    await s.draw(merge(othersSpec(tracks, inFrame, BUS, 0.3), selectedSpec(bus, FRAME, { split: false })));
    await s.shot('A3_selected_bright_others_faint');
    await s.draw(egoSpec(egoPath, FRAME, true));
    await s.shot('A4_ego_car_path');
    await s.draw(merge(egoSpec(egoPath, FRAME, true), selectedSpec(bus, FRAME, { split: false })));
    await s.shot('A5_selected_plus_ego');
    await s.context.close();
  }
  // B — the path behind the box and the path ahead of it: one look, or two?
  if (WANT.includes('B')) {
    const FRAME = 12;
    const s = await start(1536, 700, FRAME, BUS);
    const { tracks } = tracksAt(FRAME);
    const bus = find(tracks, BUS);
    await s.draw(selectedSpec(bus, FRAME, { split: false }));
    await s.shot('B1_one_look');
    await s.draw(selectedSpec(bus, FRAME, { split: true }));
    await s.shot('B2_behind_bright_ahead_dim');
    await s.context.close();
  }

  // C — the same path in the top-view editor.
  if (WANT.includes('C')) {
    const FRAME = 12;
    const s = await start(1536, 700, FRAME, BUS);
    const { tracks } = tracksAt(FRAME);
    const bus = find(tracks, BUS);
    await s.page.keyboard.press('e'); await s.wait(2500);
    const svg = s.page.locator('svg[aria-label="Top view of the frame"]');
    const box = await svg.boundingBox();
    await s.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await s.page.mouse.wheel(0, 500); await s.wait(600);
    await s.shot('C0_top_view_now');
    const bev = (x) => [x.p[0], x.p[2]];
    say('  top view:', await s.page.evaluate(DRAW_BEV, { past: bus.points.filter((x) => x.frame <= FRAME).map(bev), future: bus.points.filter((x) => x.frame >= FRAME).map(bev) }));
    await s.draw(selectedSpec(bus, FRAME, { split: true }));
    await s.shot('C1_top_view_with_path');
    // split view: the top view and the 3D view side by side
    await s.page.keyboard.press('v'); await s.wait(2500);
    say('  top view (split):', await s.page.evaluate(DRAW_BEV, { past: bus.points.filter((x) => x.frame <= FRAME).map(bev), future: bus.points.filter((x) => x.frame >= FRAME).map(bev) }));
    await s.shot('C2_split_view_both');
    await s.context.close();
  }

  // D — the car itself in the 3D view (usage finding #5), without and with its path.
  if (WANT.includes('D')) {
    const FRAME = 20;
    const s = await start(1536, 700, FRAME, null);
    const { egoPath } = tracksAt(FRAME);
    await s.shot('D0_now_no_car');
    await s.draw(egoSpec(egoPath, FRAME, false));
    await s.shot('D1_car_marker_only');
    await s.draw(egoSpec(egoPath, FRAME, true));
    await s.shot('D2_car_marker_and_its_path');
    await s.context.close();
  }

  // E — if a box was edited (F8): draw the path through the EDITED position, or through the dataset's?
  // The edit is made up for the picture: the bus's box of frame 15 is drawn 1.7 m off (nothing is stored).
  if (WANT.includes('E')) {
    const FRAME = 20;
    const s = await start(1536, 700, FRAME, BUS);
    const original = find(tracksAt(FRAME).tracks, BUS);
    const at = (n) => raw.frames[n - 1].annotations.find((a) => a.instanceToken.startsWith(BUS)).translation;
    const along = [at(16)[0] - at(14)[0], at(16)[1] - at(14)[1]]; const norm = Math.hypot(along[0], along[1]);
    const SIDEWAYS = 2.5; // metres
    const edited = find(tracksAt(FRAME, { [`${BUS}@15`]: [(-along[1] / norm) * SIDEWAYS, (along[0] / norm) * SIDEWAYS] }).tracks, BUS);
    say(`  made-up edit: the bus's box of frame 15 drawn ${SIDEWAYS} m to the side of its labelled place`);
    const near = original.points.find((x) => x.frame === 15).p;
    say('camera:', await s.page.evaluate(CAMERA, [[near[0] + 2, 16, near[2] + 22], [near[0] + 2, 0, near[2]]]));
    await s.wait(800);
    await s.draw(selectedSpec(original, FRAME, { split: true }));
    await s.shot('E1_path_through_the_dataset_positions');
    await s.draw(selectedSpec(edited, FRAME, { split: true }));
    await s.shot('E2_path_through_the_edited_position');
    await s.context.close();
  }

  // R — what the line shows on real data: the car 48a9d2 (no edit, nothing made up).
  if (WANT.includes('R')) {
    const FRAME = 41; const CAR = '48a9d2';
    const s = await start(1536, 700, FRAME, CAR);
    const car = find(tracksAt(FRAME).tracks, CAR);
    const here = car.points.find((x) => x.frame === FRAME).p;
    const first = car.points[0].p;
    const mid = [(here[0] + first[0]) / 2, 0, (here[2] + first[2]) / 2];
    say('camera:', await s.page.evaluate(CAMERA, [[mid[0], 13, mid[2] + 13], mid]));
    await s.wait(800);
    await s.shot('R0_car_48a9d2_now');
    await s.draw(selectedSpec(car, FRAME, { split: true }));
    await s.shot('R1_car_48a9d2_path');
    await s.context.close();
  }

  // F — where the switch goes, the legend, and the narrow widths.
  if (WANT.includes('F')) {
    const FRAME = 12;
    for (const [w, h] of [[1536, 700], [1280, 720], [1024, 768]]) {
      const s = await start(w, h, FRAME, BUS);
      const bus = find(tracksAt(FRAME).tracks, BUS);
      await s.draw(selectedSpec(bus, FRAME, { split: true }));
      say(`  ${w}px before:`, await s.page.evaluate(BUTTON_TIMELINE, ['Path', true]).then(async (after) => { return after; }));
      say(`  ${w}px legend:`, await s.page.evaluate(LEGEND3D, LEGEND_CHIPS));
      say(`  ${w}px cut / scroll:`, await s.page.evaluate(cutCheck));
      await s.shot(`F1_switch_in_timeline_${w}`);
      say(`  ${w}px 3D button:`, await s.page.evaluate(BUTTON_3D, ['Path', true]));
      say(`  ${w}px cut / scroll:`, await s.page.evaluate(cutCheck));
      await s.shot(`F2_switch_in_3d_view_${w}`);
      if (w === 1024) {
        // the widest name tag there is: practice mode
        await s.page.evaluate(() => { document.querySelectorAll('[data-mock]').forEach((e) => e.remove()); });
        await s.practiceBtn().click(); await s.wait(3500);
        await s.draw(selectedSpec(bus, FRAME, { split: true }));
        say(`  ${w}px practice, 3D button:`, await s.page.evaluate(BUTTON_3D, ['Path', true]));
        say(`  ${w}px practice legend:`, await s.page.evaluate(LEGEND3D, LEGEND_CHIPS));
        await s.shot(`F3_switch_in_3d_view_${w}_practice`);
        // one edit: select the bus, open the editor, nudge the box 5 cm, close
        await s.page.evaluate(() => { document.querySelectorAll('[data-mock]').forEach((e) => e.remove()); });
        await s.row(BUS).click(); await s.wait(1200);
        await s.page.keyboard.press('e'); await s.wait(2000);
        await s.page.keyboard.press('ArrowUp'); await s.wait(800);
        await s.page.keyboard.press('Escape'); await s.wait(2000);
        say(`  ${w}px practice + 1 edit, 3D button:`, await s.page.evaluate(BUTTON_3D, ['Path', true]));
        say(`  ${w}px practice + 1 edit legend:`, await s.page.evaluate(LEGEND3D, LEGEND_CHIPS));
        await s.shot(`F5_switch_in_3d_view_${w}_practice_edited`);
        await s.page.evaluate(() => { document.querySelectorAll('[data-mock="path-button"]').forEach((e) => e.remove()); });
        say(`  ${w}px practice, timeline button:`, await s.page.evaluate(BUTTON_TIMELINE, ['Path', true]));
        await s.shot(`F4_switch_in_timeline_${w}_practice`);
      }
      await s.context.close();
    }
  }

  // H — evaluate mode already has a legend (and sometimes a note) under the name tag: one more line.
  if (WANT.includes('H')) {
    const FRAME = 12;
    for (const [w, h] of [[1024, 768], [1536, 700]]) {
      const s = await start(w, h, FRAME, null);
      await s.mode('Evaluate'); await s.wait(2500);
      const bus = find(tracksAt(FRAME).tracks, BUS);
      await s.draw(selectedSpec(bus, FRAME, { split: true }));
      await s.page.evaluate(BUTTON_TIMELINE, ['Path', true]);
      const fit = await s.page.evaluate(LEGEND3D, LEGEND_CHIPS);
      say(`  ${w}px evaluate, lines under the name tag:`, fit);
      await s.shot(`H1_evaluate_legend_${w}`);
      await s.context.close();
    }
  }

  // G — a labelled position under the pointer: which frame it is, and a click opens that frame.
  if (WANT.includes('G')) {
    const FRAME = 12; const HOVER = 5;
    const s = await start(1536, 700, FRAME, BUS);
    const bus = find(tracksAt(FRAME).tracks, BUS);
    await s.draw(merge(selectedSpec(bus, FRAME, { split: true }), { dots: [{ pts: bus.points.find((x) => x.frame === HOVER).p, color: '#38bdf8', size: 9 }] }));
    await s.page.evaluate(BUTTON_TIMELINE, ['Path', true]);
    await s.page.evaluate(LEGEND3D, LEGEND_CHIPS);
    const at = await s.page.evaluate((p) => {
      const state = window.__scenes[window.__scenes.length - 1].__r3f.root.getState();
      const v = new state.camera.position.constructor(p[0], p[1], p[2]).project(state.camera);
      const r = document.querySelector('section[aria-label="3D view"] canvas').getBoundingClientRect();
      const x = r.left + ((v.x + 1) / 2) * r.width; const y = r.top + ((1 - v.y) / 2) * r.height;
      document.body.insertAdjacentHTML('beforeend', `<div data-mock="tip" style="position:fixed;left:${x + 10}px;top:${y - 30}px;z-index:50;border-radius:4px;padding:2px 7px;font-size:11px;line-height:16px;color:#e4e4e7;background:rgba(24,24,27,.95);box-shadow:0 0 0 1px #52525b;white-space:nowrap">Frame 5 · click to open</div>`);
      return [Math.round(x), Math.round(y)];
    }, bus.points.find((x) => x.frame === HOVER).p);
    say('  hovered dot at', at);
    await s.page.screenshot({ path: path.join(OUT, 'G1_dot_under_the_pointer.jpg'), type: 'jpeg', quality: 86 }); say('SHOT', 'G1_dot_under_the_pointer');
    await s.context.close();
  }

  fs.writeFileSync(path.join(OUT, `mock_log_${WANT.join('')}.txt`), log.join('\n') + '\n');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
