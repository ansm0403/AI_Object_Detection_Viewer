// F14 step E — the full regression: every screen check script of the earlier features, one at a
// time, against the production build on :3100, then F14's own two screen checks.
//
// Run (repository root; production build served on :3100; :9090 free for F14's checks):
//   node docs/plan-feature/assets/F14/checks/regress.js "$(pwd)" <summary file> [scratch folder]
//
// Each script is run as `node <script> <repoRoot> <outDir>`, plus the files a few of them take
// (EXTRA below). About two hours.
//   ONLY=F10/checks/b,F8/checks/e node …   runs the scripts whose path contains one of the names.
const { spawnSync, execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const summary = path.resolve(root, process.argv[3] || 'regression_summary.txt');
const scratch = path.resolve(process.argv[4] || path.join(os.tmpdir(), 'f14-regress'));
const MEGVII = process.env.MEGVII_DIR || 'C:/data/sets/nuscenes_detections';
const NUSCENES = process.env.NUSCENES_DIR || 'C:/data/sets/nuscenes';
const ASSETS = path.join(root, 'docs/plan-feature/assets');
const BIG = `${MEGVII}/megvii_val.json`;
const MINI = `${MEGVII}/megvii_val_mini4.json`;
// What some scripts take after <repoRoot> <outDir>. A fourth argument means something else to
// fix-usage c.js / d.js (the user's own exported file, optional), so the others get nothing.
const EXTRA = {
  'F10/checks/a.js': [BIG, MINI],
  'F10/checks/b.js': [BIG, MINI, NUSCENES],
  'F10/checks/c.js': [BIG, MINI, NUSCENES],
  'fix-usage-3/checks/a.js': [MINI],
};

// The list of the F13 regression (2026-12-04), in the same order, plus F14's screen checks.
const SCRIPTS = [
  'fix-usage-2/checks/a.js', 'fix-usage-2/checks/b.js', 'fix-usage-2/checks/c.js', 'fix-usage-2/checks/d.js', 'fix-usage-2/checks/e.js', 'fix-usage-2/checks/f.js',
  'fix-usage/checks/a.js', 'fix-usage/checks/b.js', 'fix-usage/checks/c.js', 'fix-usage/checks/d.js', 'fix-usage/checks/e.js',
  'F8/checks/b.js', 'F8/checks/c.js', 'F8/checks/d.js', 'F8/checks/e.js', 'F8/checks/f.js', 'F8/checks/f2.js', 'F8/checks/g.js', 'F8/checks/h.js',
  'F7.5/checks/b.js', 'F7.5/checks/c.js', 'F7.5/checks/d.js', 'F7.5/checks/edge.js', 'F7.5/checks/reg.js', 'F7.5/checks/perf.js',
  'hide-coco/checks/hide.js',
  'F9/checks/b.js', 'F9/checks/c.js', 'F9/checks/d.js',
  'F10/checks/step0.js', 'F10/checks/a.js', 'F10/checks/b.js', 'F10/checks/c.js',
  'fix-usage-3/checks/a.js', 'fix-usage-3/checks/b.js', 'fix-usage-3/checks/c.js',
  'F11/checks/a.js', 'F11/checks/b.js', 'F11/checks/edge.js',
  'fix-usage-4/checks/a.js', 'fix-usage-4/checks/b.js', 'fix-usage-4/checks/c.js', 'fix-usage-4/checks/d.js',
  'F12/checks/a.js', 'F12/checks/b.js', 'F12/checks/c.js', 'F12/checks/edge.js',
  'F13/checks/a.js', 'F13/checks/edge.js',
  'F14/checks/c.js', 'F14/checks/c_edge.js',
];
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;

const stamp = () => new Date().toLocaleString('sv-SE');
const git = (args) => execSync(`git ${args}`, { cwd: root }).toString().trim();
const write = (text) => fs.appendFileSync(summary, text + '\n');

fs.mkdirSync(scratch, { recursive: true });
fs.writeFileSync(summary, '');
write(`full regression · production build on :3100 · started ${stamp()} (clock of this computer)`);
write(`source: branch ${git('rev-parse --abbrev-ref HEAD')}, HEAD ${git('rev-parse --short HEAD')}, working tree: ${git('status --short').split('\n').filter(Boolean).length} changed files`);
write('');

let passed = 0;
let failed = 0;
let unfinished = 0;
const list = only ? SCRIPTS.filter((s) => only.some((o) => s.includes(o))) : SCRIPTS;
for (const script of list) {
  const out = path.join(scratch, script.replace(/[\\/]/g, '_').replace(/\.js$/, ''));
  fs.mkdirSync(out, { recursive: true });
  const t0 = Date.now();
  const run = spawnSync(process.execPath, [path.join(ASSETS, script), root, out, ...(EXTRA[script] || [])], {
    cwd: root, encoding: 'utf8', timeout: 20 * 60 * 1000, maxBuffer: 64 * 1024 * 1024,
  });
  const text = `${run.stdout || ''}\n${run.stderr || ''}`;
  fs.writeFileSync(path.join(out, 'output.txt'), text);
  // The scripts end with their own total, in one of two wordings; failing that, count the lines.
  let totals = [...text.matchAll(/(\d+) passed, (\d+) failed/g)].pop();
  if (!totals) {
    const of = [...text.matchAll(/(\d+) \/ (\d+) passed/g)].pop();
    if (of) totals = [of[0], of[1], String(Number(of[2]) - Number(of[1]))];
  }
  if (!totals) {
    const lines = text.split('\n');
    const p = lines.filter((l) => /^\s*PASS\b/.test(l)).length;
    const f = lines.filter((l) => /^\s*FAIL\b/.test(l)).length;
    if (p + f > 0 && run.status !== null) totals = ['', String(p), String(f)];
  }
  const seconds = Math.round((Date.now() - t0) / 1000);
  if (!totals) {
    unfinished += 1;
    write(`${script}: DID NOT FINISH (exit ${run.status}${run.signal ? `, ${run.signal}` : ''}), ${seconds} s`);
    write(`    ${text.trim().split('\n').slice(-3).join(' | ').slice(0, 400)}`);
    continue;
  }
  passed += Number(totals[1]);
  failed += Number(totals[2]);
  write(`${script}: ${totals[1]} passed, ${totals[2]} failed, exit ${run.status}, ${seconds} s`);
  for (const line of text.split('\n')) if (/^\s*(FAIL|✗|✘)\b/.test(line) || /^FAIL/.test(line.trim())) write(`    ${line.trim().slice(0, 400)}`);
}
write('');
write(`finished ${stamp()}`);
write(`TOTAL: ${passed} passed, ${failed} failed (${list.length} scripts, one at a time; ${unfinished} did not finish)`);
console.log(`TOTAL: ${passed} passed, ${failed} failed, ${unfinished} did not finish`);
