// F13 mock-up: where can the help button go, what does it cost, and what would /guide look like?
// Drawn over the REAL app (production build), nothing is implemented.
// usage: node mock.js <repoRoot> <outDir>      CHECK_URL defaults to http://localhost:3100
// The browser context's locale is set on purpose (this machine's Playwright opens in Korean otherwise).
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });

const WIDTHS = [1024, 1152, 1280, 1400, 1536];
const CANDIDATES = [
  { id: 'none' },
  { id: 'C?', place: 'C', label: '?' },
  { id: 'CG', place: 'C', label: 'Guide ↗' },
  { id: 'A?', place: 'A', label: '?' },
];

/** Puts one mock help button in place A (top bar, right end) or C (timeline scene row, after the language button). */
const PLACE = ({ place, label }) => {
  document.querySelectorAll('[data-mock="help"]').forEach((el) => el.remove());
  if (!place) return null;
  const el = document.createElement('a');
  el.dataset.mock = 'help';
  el.textContent = label;
  el.title = '사용법을 새 탭으로 엽니다';
  const round = label === '?';
  el.style.cssText =
    'display:inline-flex;align-items:center;justify-content:center;height:24px;flex:none;white-space:nowrap;' +
    (round ? 'width:24px;border-radius:12px;font-size:12px;font-weight:700;' : 'padding:0 8px;border-radius:4px;font-size:11px;font-weight:500;') +
    'color:#bae6fd;box-shadow:inset 0 0 0 1px rgba(56,189,248,.45);text-decoration:none;cursor:pointer;';
  if (place === 'A') {
    const groups = document.querySelector('header').children;
    groups[groups.length - 1].appendChild(el);
  } else {
    const lang = document.querySelector('section[aria-label="Frames"] [data-part="language"]');
    if (!lang) return 'no language button here';
    lang.after(el);
  }
  return null;
};

/** What the button costs: the timeline's left column, the frame cells, the top bar. */
const COST = () => {
  const d = document.documentElement;
  const sec = document.querySelector('section[aria-label="Frames"]');
  const out = { sideScroll: d.scrollWidth > d.clientWidth };
  if (sec) {
    const lang = sec.querySelector('[data-part="language"]');
    const col = lang ? lang.parentElement.parentElement : null;
    const cells = [...sec.querySelectorAll('button')].filter((b) => /^Frame \d+/.test(b.getAttribute('aria-label') || b.title || ''));
    out.col = col ? Math.round(col.getBoundingClientRect().width) : null;
    out.cell = cells.length ? +cells[0].getBoundingClientRect().width.toFixed(1) : null;
    out.cells = cells.length;
    out.lastInside = cells.length ? cells[cells.length - 1].getBoundingClientRect().right <= sec.getBoundingClientRect().right + 0.5 : null;
    out.secH = Math.round(sec.getBoundingClientRect().height);
  }
  const header = document.querySelector('header');
  let bottom = 0;
  for (const k of header.querySelectorAll('*')) { const b = k.getBoundingClientRect(); if (b.width > 0) bottom = Math.max(bottom, b.bottom); }
  out.headerWraps = bottom > header.parentElement.getBoundingClientRect().bottom + 0.5;
  const el = document.querySelector('[data-mock="help"]');
  if (el) {
    const r = el.getBoundingClientRect();
    out.btnW = Math.round(r.width);
    out.onTop = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el;
    out.inside = r.right <= window.innerWidth && r.bottom <= window.innerHeight;
  }
  return out;
};

const fmt = (c) => [
  c.col != null ? `col ${c.col}` : 'no timeline',
  c.cell != null ? `cell ${c.cell}` : '',
  c.lastInside === false ? 'FRAMES CUT' : '',
  c.headerWraps ? 'HEADER WRAPS' : '',
  c.btnW != null ? `btn ${c.btnW}` : '',
  c.onTop === false ? 'COVERED' : '',
  c.inside === false ? 'OUTSIDE' : '',
  c.sideScroll ? 'SIDE-SCROLL' : '',
].filter(Boolean).join(' ');

/** The widest top bar the earlier checks know: a four-digit count everywhere, not saved. */
const WIDEST = () => {
  const box = [...document.querySelectorAll('header [title]')].find((e) => /^Reviewed /.test(e.innerText.trim()));
  if (!box) return 'no reviewed count';
  const n = box.querySelector('span span');
  if (n) n.textContent = '2424';
  // Every count after "Reviewed n / N" becomes four digits (the counts are text nodes of their own).
  const texts = [];
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode);
  let seen = 0;
  for (const t of texts) {
    t.nodeValue = t.nodeValue.replace(/\d+/g, (m) => (seen++ < 2 ? '2424' : '1000'));
  }
  return null;
};

/** Element rectangles, for the number badges of the guide mock-up (image pixels = CSS pixels here). */
const RECTS = (sels) => sels.map(([n, sel]) => {
  const els = sel === 'FILTERBAR' ? [document.querySelector('main').parentElement.children[1]]
    : sel === 'SCENEBTN' ? [document.querySelector('section[aria-label="Frames"] button')]
    : [...document.querySelectorAll(sel)];
  const rs = els.filter(Boolean).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
  if (!rs.length) return { n, missing: sel };
  const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top));
  const x2 = Math.max(...rs.map((r) => r.right)), y2 = Math.max(...rs.map((r) => r.bottom));
  return { n, x: Math.round(x), y: Math.round(y), w: Math.round(x2 - x), h: Math.round(y2 - y) };
});

/** Every candidate at every width, on whatever screen the page shows now. */
async function widths(page, name, worst) {
  for (const cand of CANDIDATES) {
    const row = [];
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 700 });
      await page.waitForTimeout(350);
      if (worst) await page.evaluate(WIDEST);
      const problem = await page.evaluate(PLACE, cand);
      await page.waitForTimeout(120);
      row.push(`${width}: ${problem || fmt(await page.evaluate(COST))}`);
    }
    console.log(`${name} | ${cand.id} | ${row.join(' | ')}`);
    LOG.push(`${name} | ${cand.id} | ${row.join(' | ')}`);
  }
  await page.evaluate(PLACE, { place: null });
}
const LOG = [];

async function open(browser, { locale, failStorage }) {
  const context = await browser.newContext({ locale, viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce' });
  if (failStorage) {
    await context.addInitScript(() => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('ai-detection-viewer.review')) throw new Error('full'); return real.call(this, k, v); };
    });
  }
  const page = await context.newPage();
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await page.waitForTimeout(5000);
  return { context, page };
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const lines = LOG;
  const log = (s) => { lines.push(s); console.log(s); };
  log(`F13 mock-up, ${new Date().toISOString()}, ${URL}`);

  // ---- 1. Pictures for the guide mock-up (Korean screen) ----
  {
    const { context, page } = await open(browser, { locale: 'ko-KR' });
    log(`html lang on ko-KR: ${await page.evaluate(() => document.documentElement.lang)}`);
    await page.screenshot({ path: path.join(OUT, 'shot_cells.png') });
    const cells = await page.evaluate(RECTS, [
      [1, 'header'], [2, 'FILTERBAR'], [3, 'section[aria-label="Objects"]'], [4, 'section[aria-label="3D view"]'],
      [5, 'section[aria-label="Camera image"], section[aria-label="Camera thumbnails"]'], [6, 'section[aria-label="Details"]'],
      [7, 'section[aria-label="Frames"]'],
    ]);
    const scene = await page.evaluate(() => {
      const b = [...document.querySelectorAll('section[aria-label="Frames"] button')][0];
      return b.innerText.replace(/\s+/g, ' ');
    });
    log(`shot_cells: scene button reads "${scene}"`);
    // The timeline crop, with each candidate drawn in.
    const marks = { 'shot-cells': { w: 1536, h: 700, marks: cells } };
    for (const [file, label] of [['shot_units.png', null]]) {
      await page.evaluate(PLACE, label ? { place: 'C', label } : { place: null });
      await page.waitForTimeout(150);
      const sec = await page.$('section[aria-label="Frames"]');
      const box = await sec.boundingBox();
      // A cut-out must fit the guide's text column (about 1,100px) to be shown 1:1: the scene row and ~15 frames.
      const CUT = 760;
      await page.screenshot({ path: path.join(OUT, file), clip: { x: box.x, y: box.y, width: CUT, height: box.height } });
      const r = await page.evaluate(RECTS, [
        [1, 'SCENEBTN'],
        [2, 'section[aria-label="Frames"] button[aria-label^="Frame "]'],
        [3, 'section[aria-label="Frames"] [data-part="language"]'],
      ]);
      const key = file === 'shot_units.png' ? 'shot-units' : 'shot-units-q';
      marks[key] = { w: CUT, h: Math.round(box.height), marks: r.map((m) => (m.missing ? m : { ...m, x: m.x - Math.round(box.x), y: m.y - Math.round(box.y), w: Math.min(m.w, CUT - 4 - (m.x - Math.round(box.x))) })) };
    }
    // The recommended place (A), cut out of the top bar's right end.
    await page.evaluate(PLACE, { place: 'A', label: '?' });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(OUT, 'place_1536_Aq_crop.png'), clip: { x: 836, y: 0, width: 700, height: 44 } });
    await page.evaluate(PLACE, { place: null });
    fs.writeFileSync(path.join(OUT, 'marks.js'), `// made by checks/mock.js\nwindow.MARKS = ${JSON.stringify(marks, null, 1)};\n`);
    log(`marks: ${JSON.stringify(marks['shot-units'].marks)}`);
    await context.close();
  }

  // ---- 2. What each candidate costs, per mode and width ----
  for (const locale of ['ko-KR', 'en-US']) {
    const { context, page } = await open(browser, { locale });
    for (const mode of locale === 'ko-KR' ? ['Review', 'Evaluate', 'Explore'] : ['Review']) {
      await page.setViewportSize({ width: 1536, height: 700 });
      if (mode !== 'Review') { await page.getByRole('button', { name: mode, exact: true }).first().click(); await page.waitForTimeout(4000); }
      for (const cand of CANDIDATES) {
        const row = [];
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 700 });
          await page.waitForTimeout(350);
          const problem = await page.evaluate(PLACE, cand);
          await page.waitForTimeout(120);
          row.push(`${width}: ${problem || fmt(await page.evaluate(COST))}`);
        }
        log(`${locale} ${mode} | ${cand.id} | ${row.join(' | ')}`);
      }
      if (locale === 'ko-KR' && mode === 'Review') {
        await page.setViewportSize({ width: 1536, height: 700 });
        await page.waitForTimeout(400);
        for (const cand of CANDIDATES.slice(1)) {
          await page.evaluate(PLACE, cand);
          await page.waitForTimeout(120);
          await page.screenshot({ path: path.join(OUT, `place_1536_${cand.id.replace('?', 'q')}.png`) });
        }
        await page.setViewportSize({ width: 1024, height: 700 });
        await page.waitForTimeout(400);
        for (const cand of CANDIDATES.slice(1, 3)) {
          await page.evaluate(PLACE, cand);
          await page.waitForTimeout(120);
          await page.screenshot({ path: path.join(OUT, `place_1024_${cand.id.replace('?', 'q')}.png`) });
        }
      }
      await page.evaluate(PLACE, { place: null });
    }
    await context.close();
  }

  // ---- 3. The widest top bar (not saved, four-digit counts) and the box editor / sample check ----
  {
    const { context, page } = await open(browser, { locale: 'ko-KR', failStorage: true });
    await page.locator('section[aria-label="Objects"] li').first().click();
    await page.waitForTimeout(700);
    await page.keyboard.press('r');
    await page.waitForTimeout(500);
    for (const cand of CANDIDATES) {
      const row = [];
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 700 });
        await page.waitForTimeout(350);
        const w = await page.evaluate(WIDEST);
        const problem = await page.evaluate(PLACE, cand);
        await page.waitForTimeout(120);
        row.push(`${width}: ${w || problem || fmt(await page.evaluate(COST))}`);
      }
      log(`WORST (2424 · 1000 rejected · not saved) | ${cand.id} | ${row.join(' | ')}`);
    }
    log(`WORST header text: "${await page.evaluate(() => document.querySelector('header').innerText.replace(/\s+/g, ' '))}"`);
    for (const width of [1024, 1400]) {
      await page.setViewportSize({ width, height: 700 });
      await page.waitForTimeout(350);
      await page.evaluate(WIDEST);
      await page.evaluate(PLACE, { place: 'A', label: '?' });
      await page.waitForTimeout(120);
      await page.screenshot({ path: path.join(OUT, `place_${width}_worst_Aq.png`), clip: { x: 0, y: 0, width, height: 120 } });
    }
    await page.evaluate(PLACE, { place: null });
    // The box editor: is the scene row there?
    await page.setViewportSize({ width: 1536, height: 700 });
    await page.waitForTimeout(400);
    await page.keyboard.press('e');
    await page.waitForTimeout(1500);
    const edit = await page.evaluate(() => {
      const sec = document.querySelector('section[aria-label="Frames"]');
      return { frames: !!sec, lang: !!document.querySelector('[data-part="language"]'), editor: !!document.querySelector('[data-part="bev-editor"], section[aria-label*="Top view"], [aria-label*="Top view"]') };
    });
    log(`box editor (E): ${JSON.stringify(edit)}`);
    if (edit.lang) {
      await widths(page, 'box editor, worst', true);
      await page.setViewportSize({ width: 1536, height: 700 });
      await page.waitForTimeout(350);
      await page.evaluate(PLACE, { place: 'C', label: 'Guide ↗' });
      await page.screenshot({ path: path.join(OUT, 'place_1536_editor_CG.png') });
      await page.evaluate(PLACE, { place: null });
    }
    await page.screenshot({ path: path.join(OUT, 'editor_now.png') });
    await context.close();
  }
  {
    const { context, page } = await open(browser, { locale: 'ko-KR' });
    await page.getByRole('button', { name: 'Evaluate', exact: true }).first().click();
    await page.waitForTimeout(4000);
    const sample = page.getByRole('button', { name: /Sample check/ }).first();
    if (await sample.count()) {
      await sample.click();
      await page.waitForTimeout(4000);
      const s = await page.evaluate(() => ({ frames: !!document.querySelector('section[aria-label="Frames"]'), lang: !!document.querySelector('[data-part="language"]') }));
      log(`sample check: ${JSON.stringify(s)}`);
      if (s.lang) {
        await widths(page, 'sample check', false);
      }
      await page.evaluate(PLACE, { place: null });
    } else log('sample check: no button found');
    await context.close();
  }

  // ---- 4. The guide mock-up itself, and the old learning page for comparison ----
  {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1536, height: 700 } });
    const page = await context.newPage();
    await context.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.scrollBehavior = 'auto'; }); });
    const mock = 'file:///' + path.join(OUT, 'guide_mock.html').replace(/\\/g, '/');
    await page.goto(mock);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 'guide_1536_top.png') });
    for (const id of ['cells', 'units']) {
      await page.evaluate((i) => { document.querySelectorAll('nav.toc a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + i)); document.getElementById(i).scrollIntoView(); }, id);
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(OUT, `guide_1536_${id}.png`) });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, 'guide_390_top.png') });
    await page.evaluate(() => document.getElementById('cells').scrollIntoView());
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, 'guide_390_cells.png') });
    const old = 'file:///' + path.join(repo, 'docs/learning/usage/index.html').replace(/\\/g, '/');
    await page.setViewportSize({ width: 1536, height: 700 });
    await page.goto(old);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, 'old_usage_1536.png') });
    await context.close();
  }

  fs.writeFileSync(path.join(OUT, 'mock.txt'), lines.join('\n') + '\n');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
