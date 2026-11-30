// Reference re-implementation of the nuScenes detection evaluation (nuscenes-devkit, master):
//   eval/common/loaders.py  (load_gt, add_center_dist, filter_eval_boxes)
//   eval/detection/algo.py  (accumulate, calc_ap, calc_tp)
//   eval/detection/configs/detection_cvpr_2019.json
// Reads the ORIGINAL nuScenes tables (not the app's prepped files) and a result file.
// Usage: node reference_eval.js <nuscenes_root> <result.json> [--variant=official|lidar-only|cam-pose|app]
const fs = require('fs');
const path = require('path');

const [root, resultPath] = process.argv.slice(2);
const variantArg = (process.argv.find((a) => a.startsWith('--variant=')) || '--variant=official').split('=')[1];
const quiet = process.argv.includes('--json');

const CFG = {
  class_range: { car: 50, truck: 50, bus: 50, trailer: 50, construction_vehicle: 50, pedestrian: 40, motorcycle: 40, bicycle: 40, traffic_cone: 30, barrier: 30 },
  dist_ths: [0.5, 1.0, 2.0, 4.0],
  dist_th_tp: 2.0,
  min_recall: 0.1,
  min_precision: 0.1,
  max_boxes_per_sample: 500,
};
const CLASSES = Object.keys(CFG.class_range);
const MAP = {
  'movable_object.barrier': 'barrier', 'vehicle.bicycle': 'bicycle', 'vehicle.bus.bendy': 'bus', 'vehicle.bus.rigid': 'bus',
  'vehicle.car': 'car', 'vehicle.construction': 'construction_vehicle', 'vehicle.motorcycle': 'motorcycle',
  'human.pedestrian.adult': 'pedestrian', 'human.pedestrian.child': 'pedestrian',
  'human.pedestrian.construction_worker': 'pedestrian', 'human.pedestrian.police_officer': 'pedestrian',
  'movable_object.trafficcone': 'traffic_cone', 'vehicle.trailer': 'trailer', 'vehicle.truck': 'truck',
};

const table = (name) => JSON.parse(fs.readFileSync(path.join(root, 'v1.0-mini', name + '.json'), 'utf8'));
const byToken = (rows) => new Map(rows.map((r) => [r.token, r]));

// ---- quaternion helpers (w, x, y, z)
function rotate(q, v) {
  const [w, x, y, z] = q;
  const [vx, vy, vz] = v;
  // v' = v + 2w(q×v) + 2 q×(q×v)
  const cx = y * vz - z * vy, cy = z * vx - x * vz, cz = x * vy - y * vx;
  const dx = y * cz - z * cy, dy = z * cx - x * cz, dz = x * cy - y * cx;
  return [vx + 2 * (w * cx + dx), vy + 2 * (w * cy + dy), vz + 2 * (w * cz + dz)];
}
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
function norm(q) { const n = Math.hypot(...q); return q.map((c) => c / n); }
function yawOf(q) { const v = rotate(norm(q), [1, 0, 0]); return Math.atan2(v[1], v[0]); }
function angleDiff(x, y, period) {
  let d = (((x - y + period / 2) % period) + period) % period - period / 2;
  if (d > Math.PI) d -= 2 * Math.PI;
  return d;
}
// devkit points_in_box: the point is inside the oriented box (inclusive). size = [w, l, h]; x along l, y along w.
function inBox(center, size, rot, p) {
  const local = rotate(conj(norm(rot)), [p[0] - center[0], p[1] - center[1], p[2] - center[2]]);
  return Math.abs(local[0]) <= size[1] / 2 && Math.abs(local[1]) <= size[0] / 2 && Math.abs(local[2]) <= size[2] / 2;
}

function run(variant, opts = {}) {
  const useRadar = variant === 'official' || variant === 'cam-pose';
  const poseChannel = variant === 'official' || variant === 'lidar-only' ? 'LIDAR_TOP' : 'CAM_FRONT';

  const samples = table('sample');
  const scenes = table('scene');
  const anns = table('sample_annotation');
  const instances = byToken(table('instance'));
  const categories = byToken(table('category'));
  const sampleData = table('sample_data');
  const egoPoses = byToken(table('ego_pose'));
  const calibrated = byToken(table('calibrated_sensor'));
  const sensors = byToken(table('sensor'));

  const result = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
  const sceneName = new Map(scenes.map((s) => [s.token, s.name]));
  const evalSamples = samples.filter((s) => s.token in result.results && (!opts.scenes || opts.scenes.includes(sceneName.get(s.scene_token))));
  const tokens = new Set(evalSamples.map((s) => s.token));

  // ego pose per sample (keyframe sample_data of the chosen channel)
  const poseOf = new Map();
  for (const sd of sampleData) {
    if (!sd.is_key_frame || !tokens.has(sd.sample_token)) continue;
    const channel = sensors.get(calibrated.get(sd.calibrated_sensor_token).sensor_token).channel;
    if (channel === poseChannel) poseOf.set(sd.sample_token, egoPoses.get(sd.ego_pose_token));
  }

  // ---- GT
  const gt = new Map([...tokens].map((t) => [t, []]));
  const racks = new Map([...tokens].map((t) => [t, []]));
  const removed = { unmapped: 0, range: 0, noPoints: 0, rack: 0, lidarZeroRadarPositive: 0 };
  let gtTotal = 0;
  for (const a of anns) {
    if (!tokens.has(a.sample_token)) continue;
    const category = categories.get(instances.get(a.instance_token).category_token).name;
    if (category === 'static_object.bicycle_rack') racks.get(a.sample_token).push(a);
    const name = MAP[category];
    if (!name) { removed.unmapped++; continue; }
    gtTotal++;
    const pose = poseOf.get(a.sample_token);
    const egoDist = Math.hypot(a.translation[0] - pose.translation[0], a.translation[1] - pose.translation[1]);
    gt.get(a.sample_token).push({
      name, translation: a.translation, size: a.size, rotation: a.rotation, egoDist,
      numPts: useRadar ? a.num_lidar_pts + a.num_radar_pts : a.num_lidar_pts,
      lidar: a.num_lidar_pts, radar: a.num_radar_pts, token: a.token,
    });
  }
  // ---- predictions
  const pred = new Map();
  let predTotal = 0;
  const predRemoved = { range: 0, rack: 0 };
  for (const t of tokens) {
    const pose = poseOf.get(t);
    const boxes = result.results[t].map((b, index) => ({
      name: b.detection_name, score: b.detection_score, translation: b.translation, size: b.size, rotation: b.rotation,
      egoDist: Math.hypot(b.translation[0] - pose.translation[0], b.translation[1] - pose.translation[1]), sample: t, index,
    }));
    predTotal += boxes.length;
    pred.set(t, boxes);
  }
  // ---- filter_eval_boxes (same order as the devkit)
  const keptIds = { gt: new Set() };
  for (const t of tokens) {
    const rackBoxes = racks.get(t);
    const inRack = (b) => (b.name === 'bicycle' || b.name === 'motorcycle') && rackBoxes.some((r) => inBox(r.translation, r.size, r.rotation, b.translation));
    let g = gt.get(t);
    let n = g.length;
    g = g.filter((b) => b.egoDist < CFG.class_range[b.name]); removed.range += n - g.length; n = g.length;
    removed.lidarZeroRadarPositive += g.filter((b) => b.lidar === 0 && b.radar > 0).length;
    g = g.filter((b) => b.numPts !== 0); removed.noPoints += n - g.length; n = g.length;
    g = g.filter((b) => !inRack(b)); removed.rack += n - g.length;
    gt.set(t, g);
    for (const b of g) keptIds.gt.add(b.token);
    let p = pred.get(t);
    n = p.length;
    p = p.filter((b) => b.egoDist < CFG.class_range[b.name]); predRemoved.range += n - p.length; n = p.length;
    p = p.filter((b) => !inRack(b)); predRemoved.rack += n - p.length;
    pred.set(t, p);
  }
  const gtKept = [...gt.values()].reduce((s, v) => s + v.length, 0);
  const predKept = [...pred.values()].reduce((s, v) => s + v.length, 0);

  // ---- accumulate
  const interp = (xs, xp, fp, right) => xs.map((x) => {
    const n = xp.length;
    if (x > xp[n - 1]) return right;
    if (x < xp[0]) return fp[0];
    let j = 0;
    for (let k = 0; k < n; k++) if (xp[k] <= x) j = k; else break;
    if (j === n - 1 || xp[j] === x) return fp[j];
    return fp[j] + ((fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j])) * (x - xp[j]);
  });
  const grid = Array.from({ length: 101 }, (_, i) => i / 100);

  function accumulate(cls, th) {
    let npos = 0;
    for (const g of gt.values()) for (const b of g) if (b.name === cls) npos++;
    if (npos === 0) return { empty: 'no-gt', npos: 0 };
    const list = [];
    for (const p of pred.values()) for (const b of p) if (b.name === cls) list.push(b);
    const order = list.map((b, i) => [b.score, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).reverse().map((e) => e[1]);
    const tp = [], fp = [], conf = [];
    const m = { trans: [], scale: [], orient: [], conf: [] };
    const taken = new Set();
    const matches = [];
    for (const ind of order) {
      const pb = list[ind];
      let min = Infinity, mi = null;
      const g = gt.get(pb.sample);
      for (let gi = 0; gi < g.length; gi++) {
        const gb = g[gi];
        if (gb.name === cls && !taken.has(pb.sample + ':' + gi)) {
          const d = Math.hypot(pb.translation[0] - gb.translation[0], pb.translation[1] - gb.translation[1]);
          if (d < min) { min = d; mi = gi; }
        }
      }
      if (min < th) {
        taken.add(pb.sample + ':' + mi);
        tp.push(1); fp.push(0); conf.push(pb.score);
        const gb = g[mi];
        m.trans.push(min);
        const mn = [0, 1, 2].map((k) => Math.min(gb.size[k], pb.size[k]));
        const inter = mn[0] * mn[1] * mn[2];
        const va = gb.size[0] * gb.size[1] * gb.size[2], vr = pb.size[0] * pb.size[1] * pb.size[2];
        m.scale.push(1 - inter / (va + vr - inter));
        m.orient.push(Math.abs(angleDiff(yawOf(gb.rotation), yawOf(pb.rotation), cls === 'barrier' ? Math.PI : 2 * Math.PI)));
        m.conf.push(pb.score);
        matches.push({ score: pb.score, dist: min });
      } else { tp.push(0); fp.push(1); conf.push(pb.score); }
    }
    const raw = { npos, preds: list.length, scores: conf.slice(), tpFlags: tp.slice() };
    if (m.trans.length === 0) return { empty: 'no-match', npos, raw };
    const ctp = [], cfp = [];
    let a = 0, b = 0;
    for (let i = 0; i < tp.length; i++) { a += tp[i]; b += fp[i]; ctp.push(a); cfp.push(b); }
    const prec = ctp.map((v, i) => v / (cfp[i] + v));
    const rec = ctp.map((v) => v / npos);
    const precI = interp(grid, rec, prec, 0);
    const confI = interp(grid, rec, conf, 0);
    const out = { npos, precision: precI, confidence: confI, raw, matched: m.trans.length };
    for (const key of ['trans', 'scale', 'orient']) {
      const cm = []; let s = 0;
      m[key].forEach((v, i) => { s += v; cm.push(s / (i + 1)); });
      // np.interp(conf[::-1], match_conf[::-1], tmp[::-1])[::-1]
      const xs = confI.slice().reverse();
      const xp = m.conf.slice().reverse();
      const fpv = cm.slice().reverse();
      const n = xp.length;
      out[key] = xs.map((x) => {
        if (x > xp[n - 1]) return fpv[n - 1];
        if (x < xp[0]) return fpv[0];
        let j = 0;
        for (let k = 0; k < n; k++) if (xp[k] <= x) j = k; else break;
        if (j === n - 1 || xp[j] === x) return fpv[j];
        return fpv[j] + ((fpv[j + 1] - fpv[j]) / (xp[j + 1] - xp[j])) * (x - xp[j]);
      }).reverse();
    }
    return out;
  }
  function calcAp(md) {
    if (md.empty) return 0;
    const first = Math.round(100 * CFG.min_recall) + 1;
    const p = md.precision.slice(first).map((v) => Math.max(0, v - CFG.min_precision));
    return p.reduce((s, v) => s + v, 0) / p.length / (1 - CFG.min_precision);
  }
  function calcTp(md, key) {
    if (md.empty) return 1;
    const first = Math.round(100 * CFG.min_recall) + 1;
    let last = 0;
    md.confidence.forEach((c, i) => { if (c !== 0) last = i; });
    if (last < first) return 1;
    const seg = md[key].slice(first, last + 1);
    return seg.reduce((s, v) => s + v, 0) / seg.length;
  }

  const perClass = {};
  for (const cls of CLASSES) {
    const aps = {};
    let md2 = null;
    for (const th of CFG.dist_ths) {
      const md = accumulate(cls, th);
      aps[th] = calcAp(md);
      if (th === CFG.dist_th_tp) md2 = md;
    }
    // counts at a fixed score threshold, 2 m (what a "found / missed / false alarm" screen would show)
    const countsAt = (minScore) => {
      const raw = md2.raw;
      if (!raw) return { found: 0, missed: md2.npos, falseAlarm: 0 };
      let found = 0, fa = 0;
      raw.scores.forEach((s, i) => { if (s >= minScore) { if (raw.tpFlags[i]) found++; else fa++; } });
      return { found, missed: raw.npos - found, falseAlarm: fa };
    };
    perClass[cls] = {
      npos: md2.npos, preds: md2.raw ? md2.raw.preds : 0, empty: md2.empty || null,
      ap: aps, meanAp: CFG.dist_ths.reduce((s, th) => s + aps[th], 0) / CFG.dist_ths.length,
      ate: calcTp(md2, 'trans'), ase: calcTp(md2, 'scale'),
      aoe: cls === 'traffic_cone' ? NaN : calcTp(md2, 'orient'),
      at03: countsAt(0.3), at01: countsAt(0.1),
    };
  }
  const mean = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length;
  const nanmean = (xs) => mean(xs.filter((v) => !Number.isNaN(v)));
  const withGt = CLASSES.filter((c) => perClass[c].npos > 0);
  return {
    variant, scenes: opts.scenes || 'all in file', samples: tokens.size,
    gt: { mapped: gtTotal, kept: gtKept, removed },
    pred: { total: predTotal, kept: predKept, removed: predRemoved },
    perClass,
    mAP: mean(CLASSES.map((c) => perClass[c].meanAp)),
    mAP_classesWithGt: mean(withGt.map((c) => perClass[c].meanAp)),
    classesWithGt: withGt.length,
    mATE: nanmean(CLASSES.map((c) => perClass[c].ate)),
    mASE: nanmean(CLASSES.map((c) => perClass[c].ase)),
    mAOE: nanmean(CLASSES.map((c) => perClass[c].aoe)),
    keptGt: keptIds.gt,
  };
}

function print(r) {
  console.log(`\n=== variant: ${r.variant} · scenes: ${Array.isArray(r.scenes) ? r.scenes.join(',') : r.scenes} · samples ${r.samples}`);
  console.log(`GT: mapped to a detection class ${r.gt.mapped} (unmapped categories dropped ${r.gt.removed.unmapped}) → kept ${r.gt.kept}`);
  console.log(`    removed: range ${r.gt.removed.range}, zero points ${r.gt.removed.noPoints}, in rack ${r.gt.removed.rack}  (within range: lidar 0 but radar > 0: ${r.gt.removed.lidarZeroRadarPositive})`);
  console.log(`pred: ${r.pred.total} → kept ${r.pred.kept} (range ${r.pred.removed.range}, in rack ${r.pred.removed.rack})`);
  console.log('class                 GT   pred   AP@0.5  AP@1   AP@2   AP@4   mean   ATE    ASE    AOE   | 2m,score>=0.3: found/missed/FA');
  for (const c of CLASSES) {
    const p = r.perClass[c];
    const f = (v) => (Number.isNaN(v) ? '  nan ' : v.toFixed(3).padStart(6));
    console.log(`${c.padEnd(21)}${String(p.npos).padStart(4)} ${String(p.preds).padStart(6)}  ${f(p.ap[0.5])} ${f(p.ap[1])} ${f(p.ap[2])} ${f(p.ap[4])} ${f(p.meanAp)} ${f(p.ate)} ${f(p.ase)} ${f(p.aoe)}  | ${p.at03.found}/${p.at03.missed}/${p.at03.falseAlarm}${p.empty ? '  [' + p.empty + ']' : ''}`);
  }
  console.log(`mAP (10 classes, official rule) ${r.mAP.toFixed(4)} · mAP over the ${r.classesWithGt} classes that have GT ${r.mAP_classesWithGt.toFixed(4)}`);
  console.log(`mATE ${r.mATE.toFixed(4)} · mASE ${r.mASE.toFixed(4)} · mAOE ${r.mAOE.toFixed(4)}`);
  const tot = CLASSES.reduce((s, c) => ({ f: s.f + r.perClass[c].at03.found, m: s.m + r.perClass[c].at03.missed, a: s.a + r.perClass[c].at03.falseAlarm }), { f: 0, m: 0, a: 0 });
  const tot1 = CLASSES.reduce((s, c) => ({ f: s.f + r.perClass[c].at01.found, m: s.m + r.perClass[c].at01.missed, a: s.a + r.perClass[c].at01.falseAlarm }), { f: 0, m: 0, a: 0 });
  console.log(`2 m, score >= 0.3: found ${tot.f} · missed ${tot.m} · false alarms ${tot.a} · precision ${(tot.f / (tot.f + tot.a)).toFixed(3)} · recall ${(tot.f / (tot.f + tot.m)).toFixed(3)}`);
  console.log(`2 m, score >= 0.1: found ${tot1.f} · missed ${tot1.m} · false alarms ${tot1.a} · precision ${(tot1.f / (tot1.f + tot1.a)).toFixed(3)} · recall ${(tot1.f / (tot1.f + tot1.m)).toFixed(3)}`);
}

if (variantArg === 'all') {
  const official = run('official');
  print(official);
  for (const v of ['lidar-only', 'cam-pose', 'app']) {
    const r = run(v);
    print(r);
    const onlyOfficial = [...official.keptGt].filter((t) => !r.keptGt.has(t)).length;
    const onlyVariant = [...r.keptGt].filter((t) => !official.keptGt.has(t)).length;
    console.log(`GT set vs official: ${onlyOfficial} boxes only in official, ${onlyVariant} only in this variant · mAP diff ${(r.mAP - official.mAP).toFixed(5)}`);
  }
  for (const s of ['scene-0103', 'scene-0553', 'scene-0796', 'scene-0916']) print(run('official', { scenes: [s] }));
} else {
  const sc = (process.argv.find((a) => a.startsWith('--scenes=')) || '').split('=')[1];
  const r = run(variantArg, sc ? { scenes: sc.split(',') } : {});
  if (quiet) { delete r.keptGt; console.log(JSON.stringify(r)); } else print(r);
}
