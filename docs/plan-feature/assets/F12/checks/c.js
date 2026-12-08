// F12 step C: the Korean sentences of Evaluate (panel, list, selected result, report), the sample check, the
// uploaded 3D results and Explore. Same method as b.js: the same walk in English and in Korean at three window
// sizes; what is cut, outside or overlapping in Korean must be so in English too; English sentences that are
// left are listed. Real app, production build on :3100.    usage: node c.js <repoRoot> <outDir>
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });
const PUBLIC = path.join(repo, 'apps/ai_detection_viewer_client/public');
const results = [];
const check = (label, ok, detail = '') => {
  results.push(!!ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
};
// Kept in English on purpose: names and terms, not sentences.
const KEPT = [
  /^text: (Day vs night at the same distance|Scenes in this file|Matching frames by scene|Find frames where|Download sample results|Upload 3D results…|Remove uploaded results|On the same box|Frames in the file)$/,
  /^text: (LiDAR · measured 3D.*|AP · .*|Use these results)$/,
  /^text: (ATE|Precision|Recall|mAP|NDS)\b[^가-힣]*$/, // a row of terms and numbers
  /^(text|title): scene-\d+/,
  /^text: yolov8n · no fine-tuning/, // the conditions line: a model name and terms
  /^text: synthetic_3d_results\.json/, // the same line for an uploaded file
  /^title: pred:/, // the id of a model box
  /^text: nuscenes\.org\//, // an address to copy
  /^text: [a-z_]+(, [a-z_]+)+$/, // a list of class names
  /^text: (label|model) · /, // captions on the photo
  /^text: \d+ of \d+ results/, // a short count
];
const DATA = /^(text|title): (Arrive|Many peds|Night,|Parked|Parking|Scooter|Wait at)/; // nuScenes' own scene descriptions

async function open(browser, locale, { width = 1536, height = 700 } = {}) {
  const context = await browser.newContext({ locale, viewport: { width, height }, reducedMotion: 'reduce', acceptDownloads: true });
  const page = await context.newPage();
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e)));
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await page.waitForTimeout(3000);
  return { context, page };
}
const ENGLISH_LEFT = () => {
  const found = new Set();
  const add = (kind, s) => {
    const text = (s || '').replace(/\s+/g, ' ').trim();
    if (/^[0-9a-f]{32}(:|$)/.test(text) || /^[a-z_]+\.[a-z_.]+$/.test(text)) return;
    if ((text.match(/[A-Za-z]{2,}/g) || []).length >= 4 && !/[가-힣]/.test(text)) found.add(`${kind}: ${text.slice(0, 170)}`);
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (!['SCRIPT', 'STYLE'].includes(w.currentNode.parentElement?.tagName)) add('text', w.currentNode.nodeValue);
  for (const el of document.querySelectorAll('[title]')) add('title', el.title);
  // Text broken into several nodes ("12 of 40 …"): the paragraph as a whole.
  for (const el of document.querySelectorAll('p')) add('text', el.innerText);
  return [...found];
};
const CUT = () => {
  const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) continue;
    const style = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || style.visibility === 'hidden' || el.closest('.sr-only') || ['OPTION', 'SELECT'].includes(el.tagName)) continue;
    const text = el.innerText?.replace(/\s+/g, ' ').trim().slice(0, 60) ?? '';
    if (style.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) bad.push(`cut: ${text}`);
    if (style.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 2) bad.push(`cut-below: ${text}`);
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (ps.overflowX === 'visible') continue;
      const pr = p.getBoundingClientRect();
      if (ps.overflowX === 'hidden' && (r.right > pr.right + 1 || r.left < pr.left - 1)) bad.push(`out: ${text}`);
      break;
    }
    if (r.right > innerWidth + 1) bad.push(`window: ${text}`);
  }
  const header = document.querySelector('header');
  if (header.getBoundingClientRect().height > 45) bad.push('header-wraps: top bar');
  let bottom = 0;
  for (const k of header.querySelectorAll('*')) { const b = k.getBoundingClientRect(); if (b.width > 0 && !k.closest('[role="menu"]')) bottom = Math.max(bottom, b.bottom); }
  if (bottom > 45) bad.push('header-wraps: content');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('side-scroll: page');
  // Two texts of the filter row / the 3D view's chips on top of each other.
  const chips = [...document.querySelectorAll('section[aria-label="3D view"] > * span.absolute, section[aria-label="3D view"] [data-part]')].filter((e) => e.getBoundingClientRect().width);
  for (let i = 0; i < chips.length; i += 1) for (let j = i + 1; j < chips.length; j += 1) {
    if (chips[i].contains(chips[j]) || chips[j].contains(chips[i])) continue;
    const a = chips[i].getBoundingClientRect(); const b = chips[j].getBoundingClientRect();
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push('overlap: 3D view');
  }
  return [...new Set(bad)];
};
const DETAILS = 'section[aria-label="Details"]';
const scrollDetails = (page, share) => page.evaluate(([sel, s]) => { const el = [...document.querySelectorAll(`${sel} *`)].find((e) => getComputedStyle(e).overflowY === 'auto' && e.scrollHeight > e.clientHeight + 4); if (el) el.scrollTop = el.scrollHeight * s; }, [DETAILS, share]);
const mode = async (page, name) => { await page.locator(`[data-mode="${name.toLowerCase()}"]`).first().click(); await page.waitForTimeout(1800); };
const row = (page, icon) => page.locator(`section[aria-label="Objects"] li:has([aria-label="${icon}"])`).first();
const sampleFile = () => path.join(PUBLIC, 'sample-data/nuscenes/sample-results/synthetic_3d_results.json');

async function walk(page, at) {
  // ---- Evaluate, the camera detector
  await mode(page, 'Evaluate');
  await page.waitForTimeout(2500);
  await at('evaluate');
  for (const icon of ['Missed', 'False alarm', 'Found', 'Not scored']) {
    if (await row(page, icon).count()) { await row(page, icon).click(); await page.waitForTimeout(350); await at(`evaluate_${icon.toLowerCase().replace(' ', '_')}`); }
  }
  await page.getByRole('group', { name: 'Minimum overlap (IoU)' }).getByRole('button', { name: '0.5' }).click();
  await page.waitForTimeout(700);
  await scrollDetails(page, 0.4); await page.waitForTimeout(200);
  await at('evaluate_panel_middle');
  await scrollDetails(page, 1); await page.waitForTimeout(200);
  await at('evaluate_panel_notes');
  await page.getByRole('group', { name: 'Minimum overlap (IoU)' }).getByRole('button', { name: '0.3' }).click();
  // ---- report
  await page.getByRole('button', { name: 'Report', exact: true }).click();
  await page.waitForTimeout(2500);
  await at('report');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  // ---- sample check
  await page.getByRole('button', { name: 'Sample check' }).click();
  await page.waitForSelector('ul[aria-label="Sampled boxes"] li', { timeout: 60000 });
  await page.waitForTimeout(2500);
  await at('sample');
  await page.keyboard.press('a');
  await page.waitForTimeout(1800);
  await at('sample_judged');
  await page.getByRole('button', { name: 'Export', exact: false }).last().click();
  await page.waitForTimeout(300);
  await at('sample_menu');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Exit sample check' }).click();
  await page.waitForTimeout(900);
  // ---- uploaded 3D results
  await page.locator('[data-part="model-menu"]').click();
  await page.waitForTimeout(300);
  await at('model_menu');
  await page.keyboard.press('Escape');
  const bad = path.join(os.tmpdir(), 'f12_bad_results.json');
  fs.writeFileSync(bad, '{"meta": {}, "other": 1}');
  await page.locator('input[aria-label="Upload 3D detection results"]').setInputFiles(bad);
  await page.waitForSelector('[data-part="result-dialog"]', { timeout: 30000 });
  await page.waitForTimeout(300);
  await at('upload_refused');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await page.locator('input[aria-label="Upload 3D detection results"]').setInputFiles(sampleFile());
  await page.waitForSelector('[data-part="result-dialog"]', { timeout: 60000 });
  await page.waitForTimeout(400);
  await at('upload_confirm');
  await page.locator('[data-part="result-dialog"] button').last().click();
  await page.waitForTimeout(3000);
  await at('results3d');
  for (const icon of ['Missed', 'False alarm', 'Found', 'Not scored']) {
    if (await row(page, icon).count()) { await row(page, icon).click(); await page.waitForTimeout(350); await at(`results3d_${icon.toLowerCase().replace(' ', '_')}`); }
  }
  await scrollDetails(page, 0.45); await page.waitForTimeout(200);
  await at('results3d_middle');
  await scrollDetails(page, 1); await page.waitForTimeout(200);
  await at('results3d_file');
  // ---- Explore
  await mode(page, 'Explore');
  await page.waitForTimeout(1500);
  await at('explore_empty');
  await page.getByRole('button', { name: '+ condition' }).click();
  await page.waitForTimeout(300);
  await at('explore_form');
  await page.keyboard.press('Escape');
  for (const preset of ['Crowded', 'Model missed ≥ 15', 'Night']) {
    await page.getByRole('button', { name: preset, exact: true }).click();
    await page.waitForTimeout(1500);
    await at(`explore_${preset.split(' ')[0].toLowerCase()}`);
  }
  await page.getByRole('button', { name: 'Crowded', exact: true }).click();
  await page.waitForTimeout(700);
  await page.locator('section[aria-label="Objects"] select').first().selectOption('value');
  await page.waitForTimeout(700);
  await at('explore_value_order');
}

(async () => {
  console.log(`INFO  the shipped 3D practice file: ${sampleFile()}`);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const left = new Map();
  for (const [width, height] of [[1536, 700], [1280, 720], [1024, 768]]) {
    const cuts = {};
    for (const locale of ['en-US', 'ko-KR']) {
      const { context, page } = await open(browser, locale, { width, height });
      cuts[locale] = {};
      await walk(page, async (name) => {
        cuts[locale][name] = await page.evaluate(CUT);
        if (locale === 'ko-KR') {
          await page.screenshot({ path: path.join(OUT, `c_${width}_${name}.png`) });
          for (const s of await page.evaluate(ENGLISH_LEFT)) if (!DATA.test(s) && !KEPT.some((k) => k.test(s))) left.set(s, name);
        }
      });
      check(`C-1 ${width}×${height} ${locale}: the whole walk, no page error`, page.__errors.length === 0, page.__errors.join(' | ').slice(0, 250));
      await context.close();
    }
    const names = Object.keys(cuts['ko-KR']);
    check(`C-1 ${width}×${height}: both languages walked the same ${names.length} screens`, names.join() === Object.keys(cuts['en-US']).join());
    const kinds = (list) => list.reduce((m, s) => ({ ...m, [s.split(':')[0]]: (m[s.split(':')[0]] || 0) + 1 }), {});
    for (const name of names) {
      const en = kinds(cuts['en-US'][name] ?? []);
      const ko = kinds(cuts['ko-KR'][name]);
      const worse = Object.keys(ko).filter((k) => ko[k] > (en[k] || 0));
      check(`C-1 ${width}×${height} ${name}: nothing cut, outside or overlapping that English does not have`, worse.length === 0, worse.length ? `KO ${JSON.stringify(cuts['ko-KR'][name].filter((s) => worse.includes(s.split(':')[0])))} EN ${JSON.stringify((cuts['en-US'][name] ?? []).filter((s) => worse.includes(s.split(':')[0])))}` : '');
    }
  }
  fs.writeFileSync(path.join(OUT, 'english_left_c.txt'), [...left].map(([s, n]) => `${n} | ${s}`).sort().join('\n') + '\n');
  check('C-2 no English sentence (four words or more) is left, except names (KEPT) and the dataset\'s own descriptions', left.size === 0, `${left.size}`);
  for (const [s, n] of left) console.log(`      ${n} | ${s}`);
  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\nc: ${results.length - failed} / ${results.length} passed${failed ? `, ${failed} FAILED` : ''}`);
})().catch((e) => { console.error(e); process.exit(1); });
