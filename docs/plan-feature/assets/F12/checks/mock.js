// F12 mock-up: where could the language button go, and what does a Korean sentence look like
// next to the English words? Drawn over the REAL app (dev server or build), nothing is implemented.
// usage: node mock.js <repoRoot> <outDir>      CHECK_URL defaults to http://localhost:3100
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });

const WIDTHS = [1024, 1152, 1280, 1400, 1536];

/** Puts one mock button in place A (top bar, right end), B (filter bar, right end) or C (timeline, scene row). */
const PLACE = ({ place, label }) => {
  document.querySelectorAll('[data-mock="lang"]').forEach((el) => el.remove());
  if (!place) return null;
  const el = document.createElement('button');
  el.dataset.mock = 'lang';
  el.textContent = label;
  el.style.cssText =
    'display:inline-flex;align-items:center;justify-content:center;height:24px;min-width:30px;padding:0 7px;border-radius:6px;font-size:11px;font-weight:600;color:#bae6fd;background:rgba(14,165,233,.15);box-shadow:inset 0 0 0 1px rgba(56,189,248,.5);white-space:nowrap;flex:none;';
  if (place === 'A') {
    const groups = document.querySelector('header').children;
    groups[groups.length - 1].appendChild(el);
  } else if (place === 'B') {
    const slot = document.querySelector('main').parentElement.children[1];
    const reset = [...slot.querySelectorAll('button')].find((b) => /Reset filters|Clear search/.test(b.innerText));
    if (!reset) return 'no filter bar here';
    el.style.marginLeft = '8px';
    reset.after(el);
  } else {
    const next = [...document.querySelectorAll('section[aria-label="Frames"] button')].find((b) => b.innerText.trim() === '›');
    if (!next) return 'no scene row';
    el.style.marginLeft = '8px';
    next.after(el);
  }
  return null;
};

/** Does the row that holds the mock button still fit? */
const FIT = () => {
  const el = document.querySelector('[data-mock="lang"]');
  const d = document.documentElement;
  if (!el) return { placed: false };
  const r = el.getBoundingClientRect();
  const header = document.querySelector('header');
  let bottom = 0;
  for (const k of header.querySelectorAll('*')) { const b = k.getBoundingClientRect(); if (b.width > 0) bottom = Math.max(bottom, b.bottom); }
  const groups = [...header.children].map((g) => g.getBoundingClientRect());
  let hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return {
    placed: true,
    width: Math.round(r.width),
    onTop: hit === el,
    headerWraps: bottom > header.parentElement.getBoundingClientRect().bottom + 0.5,
    headerRoom: groups.length === 2 ? Math.round(groups[1].left - groups[0].right) : null,
    insideWindow: r.right <= window.innerWidth && r.bottom <= window.innerHeight,
    sideScroll: d.scrollWidth > d.clientWidth,
  };
};

/** The widest top bar the checks of fix-usage-4 know: a four-digit count everywhere, not saved. */
const WIDEST = () => {
  const box = document.querySelector('header [title^="Reviewed boxes"]');
  if (!box) return;
  const n = box.querySelector('span span');
  if (n) n.textContent = '2424';
  const walk = (node) => { for (const c of node.childNodes) { if (c.nodeType === 3) c.nodeValue = c.nodeValue.replace(/^\s*\d+ (rejected|unsure)/, '1000 $1').replace(/\d+ left/, '1000 left'); else walk(c); } };
  walk(box);
};

/** Replaces sentences (never button names, headings or terms) by a Korean draft. Text nodes only. */
const KOREAN = (pairs) => {
  const done = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const [en, ko] of pairs) {
    const hit = nodes.find((t) => t.nodeValue.replace(/\s+/g, ' ').trim() === en);
    if (hit) { hit.nodeValue = ko; done.push(en); }
  }
  return pairs.length - done.length ? pairs.filter(([en]) => !done.includes(en)).map(([en]) => en) : [];
};

const REVIEW_KO = [
  ['Select a box to review', '검수할 박스를 고르세요'],
  ['Select a detection to see details.', '박스를 고르면 자세한 값이 나옵니다.'],
  ['ego vehicle · a marker, not its size', '우리 차의 위치 표시 · 실제 크기가 아닙니다'],
];

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const lines = [];
  const log = (s) => { lines.push(s); console.log(s); };

  for (const worst of [false, true]) {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce' });
    if (worst) {
      await context.addInitScript(() => {
        const real = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('ai-detection-viewer.review')) throw new Error('full'); return real.call(this, k, v); };
      });
    }
    const page = await context.newPage();
    await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important }' });
    await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
    await page.waitForTimeout(5000);
    if (worst) {
      await page.locator('section[aria-label="Objects"] li').first().click();
      await page.waitForTimeout(600);
      await page.keyboard.press('r');
      await page.waitForTimeout(400);
    }
    for (const mode of worst ? ['Review'] : ['Review', 'Evaluate', 'Explore']) {
      await page.setViewportSize({ width: 1536, height: 700 });
      if (mode !== 'Review') { await page.getByRole('button', { name: mode, exact: true }).first().click(); await page.waitForTimeout(4000); }
      for (const place of [null, 'A', 'B', 'C']) {
        const row = [];
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 700 });
          await page.waitForTimeout(350);
          if (worst) await page.evaluate(WIDEST);
          const problem = await page.evaluate(PLACE, { place, label: '한국어' });
          await page.waitForTimeout(100);
          const f = place ? await page.evaluate(FIT) : await page.evaluate(() => { const g = [...document.querySelector('header').children].map((x) => x.getBoundingClientRect()); return { base: true, headerRoom: g.length === 2 ? Math.round(g[1].left - g[0].right) : null }; });
          row.push(`${width}:${problem || (f.base ? `room ${f.headerRoom}` : `${f.headerWraps ? 'HEADER WRAPS' : 'one line'}${f.onTop ? '' : ' COVERED'}${f.insideWindow ? '' : ' OUTSIDE'}${f.sideScroll ? ' SIDE-SCROLL' : ''} (header room ${f.headerRoom})`)}`);
        }
        log(`${worst ? 'WORST (2424 · 1000 rejected · not saved)' : mode} | place ${place || 'none'} | ${row.join(' | ')}`);
      }
      if (!worst && mode === 'Review') {
        await page.setViewportSize({ width: 1536, height: 700 });
        await page.waitForTimeout(500);
        for (const place of ['A', 'B', 'C']) {
          await page.evaluate(PLACE, { place, label: '한국어' });
          await page.screenshot({ path: path.join(OUT, `mock_1536_${place}_en.png`) });
        }
        await page.evaluate(PLACE, { place: 'C', label: 'English' });
        const missing = await page.evaluate(KOREAN, REVIEW_KO);
        log(`Korean draft, sentences not found on screen: ${JSON.stringify(missing)}`);
        await page.screenshot({ path: path.join(OUT, 'mock_1536_C_ko.png') });
        await page.evaluate(PLACE, { place: 'A', label: 'English' });
        await page.screenshot({ path: path.join(OUT, 'mock_1536_A_ko.png') });
      }
    }
    if (worst) {
      await page.setViewportSize({ width: 1280, height: 700 });
      await page.waitForTimeout(400);
      await page.evaluate(WIDEST);
      await page.evaluate(PLACE, { place: 'A', label: '한국어' });
      await page.screenshot({ path: path.join(OUT, 'mock_1280_worst_A.png') });
      await page.evaluate(PLACE, { place: 'C', label: '한국어' });
      await page.screenshot({ path: path.join(OUT, 'mock_1280_worst_C.png') });
    }
    await context.close();
  }
  fs.writeFileSync(path.join(OUT, 'mock.txt'), lines.join('\n') + '\n');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
