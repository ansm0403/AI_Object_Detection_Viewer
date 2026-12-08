// (F13) The usage guide's capture toolkit: open the app, take a picture (WebP) with its number
// marks, and record every fact the guide's text relies on.
//
// Pictures go to apps/ai_detection_viewer_client/public/guide/<date>/, the list of pictures and
// marks to apps/ai_detection_viewer_client/src/app/guide/_parts/shots.json (the page reads it at
// build time: rebuild after a capture), the facts to scripts/guide/facts.txt.
//
// The browser context's locale is always set: this machine's Playwright opens in Korean otherwise,
// and the guide's pictures are of the Korean screen on purpose (ko-KR).
const fs = require('fs');
const path = require('path');

/** Rectangles of the elements a mark points at, in page pixels. Runs in the page. */
function RECTS(specs) {
  const find = (sel) => {
    if (sel === 'FILTERBAR') return [document.querySelector('main').parentElement.children[1]];
    if (sel === 'SCENEBTN') return [document.querySelector('section[aria-label="Frames"] button')];
    if (typeof sel === 'object') {
      // The innermost elements whose whole text (spaces collapsed) matches.
      const re = new RegExp(sel.text);
      const hit = (e) => re.test((e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim());
      const all = [...document.querySelectorAll(sel.sel)].filter(hit);
      return all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
    }
    return [...document.querySelectorAll(sel)];
  };
  return specs.map(([n, sel, opts]) => {
    const rs = find(sel)
      .filter(Boolean)
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    const pos = opts && opts.pos;
    const pad = (opts && opts.pad) || 0;
    if (!rs.length) return { n, missing: JSON.stringify(sel) };
    const x = Math.min(...rs.map((r) => r.left)) - pad;
    const y = Math.min(...rs.map((r) => r.top)) - pad;
    return { n, pos, x, y, w: Math.max(...rs.map((r) => r.right)) + pad - x, h: Math.max(...rs.map((r) => r.bottom)) + pad - y };
  });
}

function setup(repo, date, { partial = false } = {}) {
  const { chromium } = require(path.join(repo, 'node_modules/playwright'));
  const sharp = require(path.join(repo, 'node_modules/sharp'));
  const APP = path.join(repo, 'apps/ai_detection_viewer_client');
  const PUBLIC = path.join(APP, 'public/guide');
  const OUT = path.join(PUBLIC, date);
  const MANIFEST = path.join(APP, 'src/app/guide/_parts/shots.json');
  const FACTS = path.join(repo, 'scripts/guide/facts.txt');
  const DATA = path.join(APP, 'public/sample-data/nuscenes');
  const URL = process.env.GUIDE_URL || 'http://localhost:3100';

  // A partial run (GUIDE_ONLY, while writing a section) keeps the other sections' pictures.
  if (!partial) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const shots = partial && fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).shots : {};
  const facts = [];
  let browser;
  let section = '';

  return {
    URL,
    DATA,
    /** Data files, for facts about the data itself. */
    readJson: (rel) => JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8')),

    async start() {
      // GUIDE_GL=gpu: draw with this computer's graphics card instead of the software renderer
      // (use it when the software renderer cannot keep up with Stream on a busy machine).
      browser = await chromium.launch({ args: process.env.GUIDE_GL === 'gpu' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    },

    section(name) {
      section = name;
      facts.push(`\n[${name}]`);
      console.log(`\n[${name}]`);
    },

    /** Where the 3D view's camera looks (the orbit target), in the 3D view's axes. */
    camera3d: (page) =>
      page.evaluate(() => {
        const scene = window.__scenes[window.__scenes.length - 1];
        const state = scene && scene.__r3f && scene.__r3f.root ? scene.__r3f.root.getState() : null;
        if (!state || !state.controls) return null;
        const t = state.controls.target;
        return [t.x, t.y, t.z].map((n) => Math.round(n * 100) / 100);
      }),

    /** The list row of the box whose id starts with `id`. */
    row: (page, id) => page.locator('section[aria-label="Objects"] li', { has: page.locator(`span.font-mono[title^="${id}"]`) }).first(),

    /** Text of an area, spaces collapsed. */
    text: (page, sel, n = 2000) =>
      page.evaluate(([s, n]) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim().slice(0, n) : null; }, [sel, n]),

    /**
     * The part of an area (`within`) from the element whose text matches `start` to the one matching
     * `end` (innermost matches; both regexes on text with spaces collapsed). Scrolls `start` to the
     * top of its scroll box first. Returns a clip rectangle for `shoot`, or null.
     */
    async range(page, within, start, end) {
      const r = await page.evaluate(([within, start, end]) => {
        const root = document.querySelector(within);
        if (!root) return null;
        const norm = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
        const find = (t) => {
          const re = new RegExp(t);
          const all = [...root.querySelectorAll('*')].filter((e) => re.test(norm(e)));
          return all.filter((e) => !all.some((o) => o !== e && e.contains(o)))[0];
        };
        const a = find(start);
        const b = end ? find(end) : a;
        if (!a || !b) return { missing: !a ? start : end };
        a.scrollIntoView({ block: 'start' });
        return 'ok';
      }, [within, start, end]);
      if (!r || r.missing) throw new Error(`range: nothing matches ${r ? r.missing : within}`);
      await page.waitForTimeout(300);
      return page.evaluate(([within, start, end]) => {
        const root = document.querySelector(within);
        const norm = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
        const find = (t) => {
          const re = new RegExp(t);
          const all = [...root.querySelectorAll('*')].filter((e) => re.test(norm(e)));
          return all.filter((e) => !all.some((o) => o !== e && e.contains(o)))[0];
        };
        const ra = find(start).getBoundingClientRect();
        const rb = (end ? find(end) : find(start)).getBoundingClientRect();
        const rr = root.getBoundingClientRect();
        const top = Math.max(ra.top - 6, rr.top);
        const bottom = Math.min(rb.bottom + 6, rr.bottom);
        return { x: rr.left, y: top, width: rr.width, height: bottom - top };
      }, [within, start, end]);
    },

    /** Header text, spaces collapsed. */
    head: (page) => page.evaluate(() => document.querySelector('header').innerText.replace(/\s+/g, ' ').trim()),

    /** The filter bar's text (the row under the top bar), spaces collapsed. */
    bar: (page) => page.evaluate(() => document.querySelector('main').parentElement.children[1].innerText.replace(/\s+/g, ' ').trim()),

    /** A fresh browser (no stored records) on the app, 3D drawn. */
    async open({ locale = 'ko-KR', width = 1536, height = 700, init } = {}) {
      const context = await browser.newContext({ locale, viewport: { width, height }, reducedMotion: 'reduce', acceptDownloads: true });
      if (init) await context.addInitScript(init);
      // three.js announces its scene to dev tools: keep it, to read the 3D camera (Follow).
      await context.addInitScript(() => {
        const target = new EventTarget();
        window.__THREE_DEVTOOLS__ = target;
        window.__scenes = [];
        target.addEventListener('observe', (e) => { if (e.detail && e.detail.isScene) window.__scenes.push(e.detail); });
      });
      const page = await context.newPage();
      await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
      await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
      await page.waitForTimeout(5000);
      return { context, page };
    },

    /**
     * Takes picture `id`. `clip`: a page rectangle, a selector (that element, `pad` px around it,
     * at most `maxW` px wide from its left), or nothing (the whole window). `marks`: [n, selector]
     * (+ { pos: 'tr' | 'l' } to put the badge at the top right / outside on the left, { pad } to widen the frame) — a CSS selector (a comma = one frame around all), 'FILTERBAR', 'SCENEBTN' or
     * { sel, text: 'regex' }. A mark that finds nothing stops the run.
     */
    async shoot(page, id, { clip, pad = 0, maxW, maxH, marks = [] } = {}) {
      const vp = page.viewportSize();
      let c = clip;
      if (typeof clip === 'string') {
        const b = await page.locator(clip).first().boundingBox();
        if (!b) throw new Error(`${id}: nothing to cut at ${clip}`);
        c = { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad };
      }
      if (!c) c = { x: 0, y: 0, width: vp.width, height: vp.height };
      if (maxW) c.width = Math.min(c.width, maxW);
      if (maxH) c.height = Math.min(c.height, maxH);
      const x = Math.max(0, Math.round(c.x));
      const y = Math.max(0, Math.round(c.y));
      c = { x, y, width: Math.min(Math.round(c.width), vp.width - x), height: Math.min(Math.round(c.height), vp.height - y) };
      const png = await page.screenshot({ clip: c });
      await sharp(png).webp({ quality: 80 }).toFile(path.join(OUT, `${id}.webp`));
      const rects = await page.evaluate(RECTS, marks);
      const out = rects.map((r) => {
        if (r.missing) throw new Error(`${id}: mark ${r.n} found nothing (${r.missing})`);
        // Clamp to the picture; 2px inside so the frame line stays visible.
        const x1 = Math.max(r.x - c.x, 2);
        const y1 = Math.max(r.y - c.y, 2);
        const x2 = Math.min(r.x + r.w - c.x, c.width - 2);
        const y2 = Math.min(r.y + r.h - c.y, c.height - 2);
        if (x2 <= x1 || y2 <= y1) throw new Error(`${id}: mark ${r.n} is outside the picture`);
        const m = { n: r.n, x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) };
        return r.pos ? { ...m, pos: r.pos } : m;
      });
      shots[id] = { file: `${id}.webp`, w: c.width, h: c.height, marks: out };
      const kb = Math.round(fs.statSync(path.join(OUT, `${id}.webp`)).size / 1024);
      console.log(`  shot ${id} ${c.width}x${c.height} ${kb}KB marks ${out.map((m) => m.n).join(',') || '-'}`);
    },

    /** One fact the text relies on. `ok` false = the app no longer does what the text says. */
    fact(text, ok, seen) {
      const line = `${ok ? '확인' : '다름'} | ${text} | ${JSON.stringify(seen)}`;
      facts.push(line);
      console.log(`  ${line}`);
    },

    async finish() {
      fs.writeFileSync(MANIFEST, JSON.stringify({ base: `/guide/${date}`, made: date, shots }, null, 2) + '\n');
      // Older captures are replaced, not kept beside (git keeps the history).
      for (const d of partial ? [] : fs.readdirSync(PUBLIC)) {
        if (d !== date && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
          fs.rmSync(path.join(PUBLIC, d), { recursive: true, force: true });
          console.log(`removed the older capture public/guide/${d}`);
        }
      }
      const ok = facts.filter((l) => l.startsWith('확인')).length;
      const diff = facts.filter((l) => l.startsWith('다름')).length;
      const total = fs.readdirSync(OUT).reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
      const head = `# scripts/guide/capture.js — ${date}, ${URL}\n# 확인 ${ok}, 다름 ${diff}, 그림 ${Object.keys(shots).length}장 ${Math.round(total / 1024)}KB\n`;
      if (!partial) fs.writeFileSync(FACTS, head + facts.join('\n') + '\n');
      console.log(`\n확인 ${ok}, 다름 ${diff}, 그림 ${Object.keys(shots).length}장 ${Math.round(total / 1024)}KB`);
      await browser.close();
      return diff;
    },
  };
}

module.exports = { setup };
