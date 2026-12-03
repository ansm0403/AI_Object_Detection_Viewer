// F10, design phase (2026-11-30): reading a real result file IN THE BROWSER, with the app running.
//   usage: node scan_browser.js <repoRoot> <outDir> <result.json> [more.json …]
// Three ways, each in a fresh page (production build on :3100, 3D scene on screen):
//   main-whole   : file.text() + JSON.parse on the main thread
//   worker-whole : the same inside a Web Worker
//   worker-stream: file.stream() through the scanner prototype (scan_proto.js) inside a Web Worker
// Measured: wall time, the longest gap between two animation frames of the page while reading
// ("did the screen freeze?"), and the JS heap of the thread that read the file.
// The files are NOT in the repository.
const { open, OUT, REPO, fs, path } = require('../../fix-usage/checks/lib');
const { chromium } = require(REPO + '/node_modules/playwright');
const { createResultScanner } = require('./scan_proto');
const FILES = process.argv.slice(4);
const log = [];
const say = (...a) => { const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); log.push(line); console.log(line); };

const wanted = [];
const dir = path.join(REPO, 'apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes');
for (const scene of fs.readdirSync(dir)) for (const f of JSON.parse(fs.readFileSync(path.join(dir, scene, 'frames.json'), 'utf-8')).frames) wanted.push(f.token);

const WORKER = `
${createResultScanner.toString()}
const heap = () => (performance.memory ? performance.memory.usedJSHeapSize : null);
self.onmessage = async (e) => {
  const { file, mode, wanted } = e.data;
  const want = new Set(wanted);
  const before = heap();
  const t0 = performance.now();
  let peak = before;
  try {
    if (mode === 'whole') {
      const text = await file.text();
      const tRead = performance.now();
      const data = JSON.parse(text);
      peak = heap();
      const frames = {}; let boxes = 0;
      for (const t of wanted) if (t in data.results) { frames[t] = data.results[t]; boxes += frames[t].length; }
      self.postMessage({ ok: true, ms: performance.now() - t0, readMs: tRead - t0, frames: Object.keys(frames).length, boxes, samples: Object.keys(data.results).length, before, peak, after: heap(), payload: frames });
    } else {
      const scanner = createResultScanner(want);
      const reader = file.stream().getReader();
      let chunks = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        scanner.push(value); chunks += 1;
        const h = heap(); if (h > peak) peak = h;
        if (chunks % 64 === 0) self.postMessage({ progress: scanner.end().bytes / file.size });
      }
      const out = scanner.end();
      const frames = Object.fromEntries(out.frames); let boxes = 0; for (const v of out.frames.values()) boxes += v.length;
      self.postMessage({ ok: true, ms: performance.now() - t0, frames: out.frames.size, boxes, samples: out.samples, allBoxes: out.boxes, chunks, complete: out.complete, error: out.error, before, peak, after: heap(), payload: frames });
    }
  } catch (err) { self.postMessage({ ok: false, ms: performance.now() - t0, error: String(err && err.message || err), before, peak, after: heap() }); }
};`;

// In the page: read the chosen file one way, while counting animation frames.
const RUN = async ([mode, wanted, workerSource]) => {
  const file = document.querySelector('#__f10_file').files[0];
  let longest = 0; let last = performance.now(); let frames = 0; let running = true;
  const tick = () => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; frames += 1; if (running) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  await new Promise((r) => setTimeout(r, 500));
  longest = 0; frames = 0; const start = performance.now();
  const heap = () => (performance.memory ? performance.memory.usedJSHeapSize : null);
  let result;
  if (mode === 'main-whole') {
    const before = heap();
    try {
      const text = await file.text();
      const readMs = performance.now() - start;
      const data = JSON.parse(text);
      let n = 0; let boxes = 0; for (const t of wanted) if (t in data.results) { n += 1; boxes += data.results[t].length; }
      result = { ok: true, ms: performance.now() - start, readMs, frames: n, boxes, samples: Object.keys(data.results).length, before, peak: heap(), after: heap() };
    } catch (err) { result = { ok: false, ms: performance.now() - start, error: String(err && err.message || err) }; }
  } else if (mode === 'main-stream') {
    // the scanner on the MAIN thread, chunk by chunk (each read() yields to the page)
    const scanner = window.__createResultScanner(new Set(wanted));
    const reader = file.stream().getReader();
    let chunks = 0; let biggest = 0; let slowest = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const t = performance.now(); scanner.push(value); slowest = Math.max(slowest, performance.now() - t);
      chunks += 1; biggest = Math.max(biggest, value.length);
    }
    const out = scanner.end(); let boxes = 0; for (const v of out.frames.values()) boxes += v.length;
    result = { ok: true, ms: performance.now() - start, frames: out.frames.size, boxes, samples: out.samples, allBoxes: out.boxes, complete: out.complete, chunks, biggestChunk: biggest, slowestChunkMs: Math.round(slowest * 10) / 10 };
  } else {
    const worker = new Worker(URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })));
    let progress = 0;
    result = await new Promise((resolve) => {
      worker.onmessage = (e) => { if (e.data.progress !== undefined) { progress += 1; return; } resolve(e.data); };
      worker.onerror = (e) => resolve({ ok: false, error: 'worker error: ' + e.message });
      worker.postMessage({ file, mode: mode === 'worker-whole' ? 'whole' : 'stream', wanted });
    });
    result.progressMessages = progress;
    result.wallMs = performance.now() - start;
    result.payloadBytes = result.payload ? JSON.stringify(result.payload).length : 0;
    delete result.payload;
    worker.terminate();
  }
  await new Promise((r) => setTimeout(r, 300));
  running = false;
  const seconds = (performance.now() - start) / 1000;
  return { ...result, longestFrameGapMs: Math.round(longest), fps: Math.round((frames / seconds) * 10) / 10, fileSize: file.size };
};

(async () => {
  const browser = await chromium.launch({ args: ['--lang=en-US', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
  say(`# F10 · reading a result file in the browser · ${new Date().toISOString()} · app frames ${wanted.length}`);
  const mb = (n) => (n === null || n === undefined ? 'n/a' : (n / 1024 / 1024).toFixed(0) + ' MB');
  for (const file of FILES) {
    say(`\n## ${path.basename(file)} · ${(fs.statSync(file).size / 1024 / 1024).toFixed(0)} MB`);
    for (const mode of (process.env.MODES || 'worker-stream,worker-whole,main-whole,main-stream').split(',')) {
      for (let run = 1; run <= 2; run += 1) {
        const s = await open(browser, { width: 1536, height: 700 });
        await s.load();
        await s.page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.id = '__f10_file'; i.style.display = 'none'; document.body.appendChild(i); });
        await s.page.addScriptTag({ content: `window.__createResultScanner = ${createResultScanner.toString()};` });
        await s.page.setInputFiles('#__f10_file', file);
        let r;
        try { r = await s.page.evaluate(RUN, [mode, wanted, WORKER]); } catch (e) { r = { ok: false, error: 'page: ' + String(e.message || e).slice(0, 160) }; }
        say(`${mode.padEnd(13)} run ${run} | ok ${r.ok} | ${r.ok ? `${Math.round(r.wallMs ?? r.ms)} ms` : `FAILED after ${Math.round(r.ms || 0)} ms: ${r.error}`}${r.readMs ? ` (file.text ${Math.round(r.readMs)} ms)` : ''} | frames kept ${r.frames ?? '-'} · boxes ${r.boxes ?? '-'} · samples in file ${r.samples ?? '-'}${r.allBoxes ? ` · boxes in file ${r.allBoxes}` : ''} | heap of the reading thread ${mb(r.before)} → peak ${mb(r.peak)} → ${mb(r.after)} | longest gap between screen frames ${r.longestFrameGapMs} ms · ${r.fps} fps while reading${r.payloadBytes ? ` | sent to the page ${mb(r.payloadBytes)}` : ''}${r.complete === false ? ' | INCOMPLETE' : ''} ${r.chunks ? ` | chunks ${r.chunks}${r.biggestChunk ? ` (largest ${(r.biggestChunk / 1024).toFixed(0)} KB, slowest ${r.slowestChunkMs} ms)` : ''}` : ''} | page errors ${s.errors.length}`);
        await s.context.close();
      }
    }
  }
  fs.writeFileSync(path.join(OUT, process.env.MODES ? `scan_browser_${process.env.MODES.replace(/,/g, '_')}.txt` : 'scan_browser.txt'), log.join('\n') + '\n');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
