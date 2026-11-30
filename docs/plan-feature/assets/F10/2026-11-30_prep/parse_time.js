// How long does V8 (the engine Chrome uses) take to read a real result file, and how much memory?
// Usage: node --expose-gc parse_time.js <result.json>
const fs = require('fs');
const path = process.argv[2];
const mb = (n) => (n / 1024 / 1024).toFixed(0) + ' MB';

const before = process.memoryUsage();
let t = performance.now();
const bytes = fs.readFileSync(path);
const readMs = performance.now() - t;

t = performance.now();
const text = new TextDecoder('utf-8').decode(bytes);
const decodeMs = performance.now() - t;

t = performance.now();
const data = JSON.parse(text);
const parseMs = performance.now() - t;

const after = process.memoryUsage();
const samples = Object.keys(data.results).length;
console.log(`file ${mb(bytes.length)} · read ${readMs.toFixed(0)} ms · decode to string ${decodeMs.toFixed(0)} ms · JSON.parse ${parseMs.toFixed(0)} ms`);
console.log(`string length ${text.length.toLocaleString()} chars · samples ${samples.toLocaleString()}`);
console.log(`heap used: before ${mb(before.heapUsed)} → after ${mb(after.heapUsed)} · rss ${mb(after.rss)} · external ${mb(after.external)}`);

// What it costs to keep only a few frames: pick 162 keys, drop the rest.
t = performance.now();
const keys = Object.keys(data.results).slice(0, 162);
const kept = Object.fromEntries(keys.map((k) => [k, data.results[k]]));
const pickMs = performance.now() - t;
console.log(`picking 162 frames out of the parsed object: ${pickMs.toFixed(1)} ms (${Object.values(kept).reduce((n, v) => n + v.length, 0)} boxes)`);
