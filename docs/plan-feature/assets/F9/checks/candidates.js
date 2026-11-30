// Which objects make good examples for the mockups? (reads the shipped frames files)
const fs = require('fs');
const path = require('path');
const REPO = process.argv[2];
const scenes = (process.argv[3] || 'scene-0916').split(',');
const dXY = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
for (const name of scenes) {
  const raw = JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${name}/frames.json`), 'utf-8'));
  const tracks = new Map();
  raw.frames.forEach((frame, index) => {
    for (const a of frame.annotations) {
      if (!tracks.has(a.instanceToken)) tracks.set(a.instanceToken, { cat: a.category, pts: [] });
      const ego = frame.egoPose.translation;
      tracks.get(a.instanceToken).pts.push({ f: index + 1, p: a.translation, range: dXY(a.translation, ego), lidar: a.numLidarPts });
    }
  });
  const rows = [];
  for (const [id, t] of tracks) {
    let pathLen = 0; let maxStep = 0; let maxStepAt = 0; let extent = 0;
    for (let i = 1; i < t.pts.length; i += 1) {
      const s = dXY(t.pts[i].p, t.pts[i - 1].p);
      pathLen += s; if (s > maxStep) { maxStep = s; maxStepAt = t.pts[i].f; }
    }
    for (const q of t.pts) extent = Math.max(extent, dXY(q.p, t.pts[0].p));
    const steps = []; for (let i = 1; i < t.pts.length; i += 1) steps.push(dXY(t.pts[i].p, t.pts[i - 1].p));
    const sorted = [...steps].sort((a, b) => a - b); const med = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    rows.push({ id: id.slice(0, 6), cat: t.cat.replace(/^(vehicle|human\.pedestrian|movable_object|static_object)\./, ''), n: t.pts.length, from: t.pts[0].f, to: t.pts[t.pts.length - 1].f, path: pathLen, extent, med, maxStep, maxStepAt, ratio: med > 0.05 ? maxStep / med : 0, minRange: Math.min(...t.pts.map((q) => q.range)), midRange: t.pts[Math.floor(t.pts.length / 2)].range });
  }
  const fmt = (r) => `${r.id} ${r.cat.padEnd(20)} frames ${String(r.from).padStart(2)}-${String(r.to).padStart(2)} (${String(r.n).padStart(2)}) path ${r.path.toFixed(1).padStart(6)}m extent ${r.extent.toFixed(1).padStart(6)}m step med ${r.med.toFixed(2)} max ${r.maxStep.toFixed(2)}@${r.maxStepAt} ratio ${r.ratio.toFixed(1)} range min ${r.minRange.toFixed(0)}m`;
  console.log(`\n== ${name}: ${raw.frames.length} frames, ${tracks.size} objects`);
  console.log('-- longest paths (moving):');
  [...rows].sort((a, b) => b.path - a.path).slice(0, 10).forEach((r) => console.log('  ' + fmt(r)));
  console.log('-- parked / standing with the most wobble (extent < 1 m, ≥ 20 frames):');
  rows.filter((r) => r.extent < 1 && r.n >= 20).sort((a, b) => b.path - a.path).slice(0, 6).forEach((r) => console.log('  ' + fmt(r)));
  console.log('-- one step much longer than the usual step (ratio = max step / median step, ≥ 8 frames, median ≥ 0.05 m):');
  rows.filter((r) => r.n >= 8).sort((a, b) => b.ratio - a.ratio).slice(0, 6).forEach((r) => console.log('  ' + fmt(r)));
}
