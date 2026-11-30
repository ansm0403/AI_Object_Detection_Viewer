// F10, design phase: the stream scanner against JSON.parse, in Node (the same V8 as Chrome).
//   usage: node --expose-gc scan_node.js <repoRoot> <megvii_val.json> [<megvii_val_mini4.json>]
// Checks that the scanner returns exactly what JSON.parse returns for the app's frames, and times both.
const fs = require('fs');
const path = require('path');
const { createResultScanner } = require('./scan_proto');
const [repo, file, subset] = process.argv.slice(2);
const mb = (n) => (n / 1024 / 1024).toFixed(0) + ' MB';

const wanted = new Set();
const dir = path.join(repo, 'apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes');
for (const scene of fs.readdirSync(dir)) for (const f of JSON.parse(fs.readFileSync(path.join(dir, scene, 'frames.json'), 'utf-8')).frames) wanted.add(f.token);
console.log(`app frames: ${wanted.size}`);

(async () => {
  for (let run = 1; run <= 3; run += 1) {
    if (global.gc) global.gc();
    const before = process.memoryUsage();
    const t0 = performance.now();
    const scanner = createResultScanner(wanted);
    let peak = 0;
    for await (const chunk of fs.createReadStream(file, { highWaterMark: 4 * 1024 * 1024 })) {
      scanner.push(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.length));
      peak = Math.max(peak, process.memoryUsage().heapUsed);
    }
    const out = scanner.end();
    const ms = performance.now() - t0;
    const after = process.memoryUsage();
    const kept = [...out.frames.values()].reduce((n, v) => n + v.length, 0);
    console.log(`stream run ${run}: ${ms.toFixed(0)} ms · file ${mb(out.bytes)} · samples ${out.samples.toLocaleString()} · boxes ${out.boxes.toLocaleString()} · kept ${out.frames.size} frames / ${kept.toLocaleString()} boxes · meta ${JSON.stringify(out.meta)} · complete ${out.complete} · error ${out.error} · heap ${mb(before.heapUsed)} → ${mb(after.heapUsed)} (peak seen ${mb(peak)}) · rss ${mb(after.rss)}`);
    if (run === 1 && subset) {
      const expected = JSON.parse(fs.readFileSync(subset, 'utf-8'));
      const same = Object.keys(expected.results).length === out.frames.size
        && Object.entries(expected.results).every(([t, v]) => JSON.stringify(out.frames.get(t)) === JSON.stringify(v))
        && JSON.stringify(expected.meta) === JSON.stringify(out.meta);
      console.log(`same as the subset cut with Python's json (${Object.keys(expected.results).length} frames): ${same}`);
    }
  }
  // tiny chunks: a token, a number or an escape may be cut anywhere
  {
    const small = subset ? fs.readFileSync(subset) : null;
    if (small) {
      const expected = JSON.parse(small.toString('utf-8'));
      for (const size of [1, 7, 64, 4096]) {
        const scanner = createResultScanner(wanted);
        for (let i = 0; i < small.length; i += size) scanner.push(new Uint8Array(small.buffer, small.byteOffset + i, Math.min(size, small.length - i)));
        const out = scanner.end();
        const same = Object.entries(expected.results).every(([t, v]) => JSON.stringify(out.frames.get(t)) === JSON.stringify(v));
        console.log(`subset in chunks of ${size} bytes: same ${same} · complete ${out.complete} · samples ${out.samples} · boxes ${out.boxes}`);
      }
    }
  }
  // JSON.parse of the whole text, for comparison
  for (let run = 1; run <= 2; run += 1) {
    if (global.gc) global.gc();
    const before = process.memoryUsage();
    const t0 = performance.now();
    const text = fs.readFileSync(file, 'utf-8');
    const data = JSON.parse(text);
    const picked = [...wanted].filter((t) => t in data.results).length;
    const ms = performance.now() - t0;
    const after = process.memoryUsage();
    console.log(`whole run ${run}: ${ms.toFixed(0)} ms (read + JSON.parse) · picked ${picked} frames · heap ${mb(before.heapUsed)} → ${mb(after.heapUsed)} · rss ${mb(after.rss)}`);
  }
})();
