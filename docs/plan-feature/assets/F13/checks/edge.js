// F13 step D: edge checks for the guide link and /guide (production build on :3100).
// usage: node edge.js <repoRoot> <outDir>
// Context locale is always set (this machine's Playwright opens in Korean otherwise).
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const BASE = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (id, text, ok, seen) => {
  const line = `${ok ? 'PASS' : 'FAIL'} ${id} ${text} | ${JSON.stringify(seen)}`;
  results.push(line);
  console.log(line);
};
const WIDTHS = [1024, 1152, 1280, 1400, 1536];

/** How many lines the top bar takes, with the guide link shown and with it hidden (display: none). */
const LINES = () => {
  const header = document.querySelector('header');
  const lines = () => {
    const tops = new Set();
    for (const el of header.querySelectorAll('button, a, span, div')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && el.children.length === 0) tops.add(Math.round(r.top / 8));
    }
    let bottom = 0;
    for (const k of header.querySelectorAll('*')) { const b = k.getBoundingClientRect(); if (b.width > 0) bottom = Math.max(bottom, b.bottom); }
    return { wraps: bottom > header.parentElement.getBoundingClientRect().bottom + 0.5, rows: tops.size };
  };
  const a = header.querySelector('[data-part="guide"]');
  const withIt = lines();
  const r = a.getBoundingClientRect();
  const onTop = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  a.style.display = 'none';
  const without = lines();
  a.style.display = '';
  return { withIt: withIt.wraps, without: without.wraps, visible: onTop === a || a.contains(onTop), inside: r.right <= innerWidth };
};

/** The widest top bar the earlier checks know: four-digit counts everywhere (text only). */
const WIDEST = () => {
  const box = [...document.querySelectorAll('header [title]')].find((e) => /^Reviewed /.test(e.innerText.trim()));
  if (!box) return false;
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  let seen = 0;
  while (walker.nextNode()) walker.currentNode.nodeValue = walker.currentNode.nodeValue.replace(/\d+/g, () => (seen++ < 2 ? '2424' : '1000'));
  return true;
};

async function open(browser, opts = {}) {
  const context = await browser.newContext({ locale: opts.locale || 'ko-KR', viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce', acceptDownloads: true, javaScriptEnabled: opts.js !== false });
  if (opts.init) await context.addInitScript(opts.init);
  const page = await context.newPage();
  return { context, page };
}
async function app(browser, opts) {
  const o = await open(browser, opts);
  await o.page.goto(BASE, { waitUntil: 'networkidle', timeout: 120000 });
  await o.page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await o.page.waitForTimeout(4000);
  return o;
}
async function sweep(page, label, worst) {
  const rows = [];
  let newWrap = 0;
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 700 });
    await page.waitForTimeout(400);
    if (worst) await page.evaluate(WIDEST);
    const r = await page.evaluate(LINES);
    if (r.withIt && !r.without) newWrap++;
    rows.push(`${w}:${r.withIt ? 'wraps' : 'one'}${r.without ? '(wraps without)' : ''}${r.visible ? '' : ' COVERED'}${r.inside ? '' : ' OUTSIDE'}`);
  }
  await page.setViewportSize({ width: 1536, height: 700 });
  await page.waitForTimeout(300);
  return { newWrap, rows };
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // E-01 … the top bar with the guide link in every mode, five widths.
  {
    const { context, page } = await app(browser);
    for (const mode of ['Review', 'Explore', 'Evaluate']) {
      if (mode !== 'Review') { await page.locator(`[data-mode="${mode.toLowerCase()}"]`).first().click(); await page.waitForTimeout(4000); }
      const s = await sweep(page, mode);
      check(`E-01 ${mode}`, 'the guide link adds no top-bar line at 1024–1536px', s.newWrap === 0, s.rows);
    }
    await page.getByRole('button', { name: /Sample check/ }).first().click();
    await page.waitForTimeout(4000);
    const s = await sweep(page, 'sample');
    check('E-01 sample check', 'the guide link adds no top-bar line at 1024–1536px', s.newWrap === 0, s.rows);
    await page.keyboard.press('Escape');
    await context.close();
  }
  {
    const { context, page } = await app(browser, { init: () => { const real = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('ai-detection-viewer.review')) throw new Error('full'); return real.call(this, k, v); }; } });
    await page.locator('section[aria-label="Objects"] li').first().click();
    await page.waitForTimeout(800);
    await page.keyboard.press('r');
    await page.waitForTimeout(500);
    const worst = await sweep(page, 'worst', true);
    check('E-02', 'widest top bar (2424 · 1000 rejected · 1000 left · 1000 unsure · NOT SAVED): the guide link adds no line (1400px wraps without it too)', worst.newWrap === 0, worst.rows);
    await page.keyboard.press('e');
    await page.waitForTimeout(1500);
    const ed = await sweep(page, 'editor', true);
    check('E-03', 'box editor, widest bar: the guide link adds no line', ed.newWrap === 0, ed.rows);
    await page.keyboard.press('Escape');
    check('E-04', 'the app keeps working when storage refuses writes: the guide link is there and points to /guide', (await page.locator('header [data-part="guide"]').getAttribute('href')) === '/guide', null);
    await context.close();
  }
  {
    // 3D results uploaded (not measured before building: design §10.6).
    const { context, page } = await app(browser);
    await page.locator('[data-mode="evaluate"]').first().click();
    await page.waitForTimeout(4000);
    await page.locator('header [data-part="model-menu"]').click();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f13-'));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Download sample results/ }).click()]);
    const file = path.join(dir, dl.suggestedFilename());
    await dl.saveAs(file);
    await page.locator('header [data-part="model-menu"]').click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: /Upload 3D results/ }).click()]);
    await chooser.setFiles(file);
    await page.getByRole('button', { name: /Use these results/ }).click();
    await page.waitForTimeout(4000);
    const s = await sweep(page, '3d');
    check('E-05', 'Evaluate with 3D results on screen: the guide link adds no top-bar line', s.newWrap === 0, s.rows);
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, 'e_1024_3d_results.jpg'), clip: { x: 0, y: 0, width: 1024, height: 90 } });
    fs.rmSync(dir, { recursive: true, force: true });
    await context.close();
  }

  // E-06 keyboard: Tab to the guide link, Enter opens the guide in a new tab; a mouse click leaves no focus on it.
  {
    const { context, page } = await app(browser);
    await page.locator('header [data-part="guide"]').focus();
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-part'));
    const [tab] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('Enter')]);
    await tab.waitForLoadState('load');
    check('E-06', 'the guide link can be reached and opened with the keyboard (Enter → new tab /guide)', focused === 'guide' && new URL(tab.url()).pathname === '/guide', { focused, url: tab.url() });
    await tab.close();
    const [tab2] = await Promise.all([context.waitForEvent('page'), page.locator('header [data-part="guide"]').click()]);
    await tab2.close();
    const after = await page.evaluate(() => document.activeElement?.getAttribute('data-part') || document.activeElement?.tagName);
    check('E-07', 'after a mouse click the focus is not left on the guide link (a later Enter would open another tab)', after !== 'guide', after);
    // The app does not fetch /guide ahead (prefetch off).
    const reqs = [];
    page.on('request', (r) => reqs.push(r.url()));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(3000);
    const guideReqs = reqs.filter((u) => /\/guide(\?|$|\/)/.test(new URL(u).pathname + (new URL(u).search ? '?' : '')) || /_rsc=.*guide|\/guide\.txt/.test(u));
    check('E-08', 'loading the app does not fetch /guide ahead', guideReqs.length === 0, guideReqs.slice(0, 3));
    await context.close();
  }

  // E-09 the guide in browsers that refuse storage, run without JavaScript, or are English.
  {
    const { context, page } = await open(browser, { init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${BASE}/guide`, { waitUntil: 'networkidle' });
    const n = await page.locator('main section').count();
    check('E-09', 'storage blocked: the guide still shows its 16 sections (15 until F14 added Stream), no page error', n === 16 && errors.length === 0, { n, errors });
    await context.close();
  }
  {
    const { context, page } = await open(browser, { js: false });
    await page.goto(`${BASE}/guide`, { waitUntil: 'load' });
    const s = await page.evaluate(() => ({ sections: document.querySelectorAll('main section').length, toc: document.querySelectorAll('nav[aria-label="목차"] a[href^="#"]').length, imgs: document.querySelectorAll('[data-shot] img').length, marks: document.querySelectorAll('[data-shot] > div[aria-hidden]').length }));
    check('E-10', 'without JavaScript the guide is all there (sent as HTML): 16 sections, 16 contents links (15 until F14 added Stream), every picture and number', s.sections === 16 && s.toc === 16 && s.imgs >= 30 && s.marks > 50, s);
    await context.close();
  }
  {
    const { context, page } = await open(browser, { locale: 'en-US' });
    await page.goto(`${BASE}/guide`, { waitUntil: 'networkidle' });
    const lang = await page.evaluate(() => [document.documentElement.lang, document.querySelector('main').closest('[lang]').lang]);
    check('E-11', 'an English browser gets the same Korean guide, marked as Korean (the page root says lang="ko")', lang[1] === 'ko', lang);
    await context.close();
  }

  // E-12 a link straight to a section; E-13 "앱 열기" goes to the app in the same tab.
  {
    const { context, page } = await open(browser);
    await page.goto(`${BASE}/guide#trust`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => ({ top: Math.round(document.getElementById('trust').getBoundingClientRect().top), current: document.querySelector('nav[aria-label="목차"] a[aria-current]')?.getAttribute('href') }));
    check('E-12', 'a link to /guide#trust opens at that section, under the top bar, marked in the contents', r.top >= 40 && r.top <= 70 && r.current === '#trust', r);
    const pages = context.pages().length;
    await page.getByRole('link', { name: '앱 열기' }).click();
    await page.waitForURL(`${BASE}/`, { timeout: 30000 });
    check('E-13', '"앱 열기" opens the app in the same tab', context.pages().length === pages && new URL(page.url()).pathname === '/', { url: page.url(), tabs: context.pages().length });
    await context.close();
  }

  // E-14 the guide at the edge of its two layouts.
  for (const w of [859, 860, 861]) {
    const { context, page } = await open(browser);
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto(`${BASE}/guide`, { waitUntil: 'networkidle' });
    const s = await page.evaluate(() => ({ side: document.documentElement.scrollWidth > document.documentElement.clientWidth, sticky: getComputedStyle(document.querySelector('nav[aria-label="목차"]')).position }));
    check(`E-14 ${w}px`, 'no sideways scroll at the layout switch (contents above below 860px, beside from 860px)', !s.side && (w < 860 ? s.sticky === 'static' : s.sticky === 'sticky'), s);
    await context.close();
  }

  // E-15 the learning page folder is left as it was (96 pictures, 17,134,911 bytes at the start of F13).
  {
    const dir = path.join(repo, 'docs/learning/usage');
    const jpgs = [];
    const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.jpg$/.test(f.name)) jpgs.push(fs.statSync(p).size); } };
    walk(dir);
    const bytes = jpgs.reduce((a, b) => a + b, 0);
    check('E-15', 'docs/learning/usage is untouched: 96 pictures, 17,134,911 bytes', jpgs.length === 96 && bytes === 17134911, { pictures: jpgs.length, bytes });
  }

  const fails = results.filter((l) => l.startsWith('FAIL')).length;
  const summary = `edge: ${results.length - fails} / ${results.length} passed`;
  fs.writeFileSync(path.join(OUT, 'edge.txt'), results.join('\n') + `\n${summary}\n`);
  console.log(summary);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
