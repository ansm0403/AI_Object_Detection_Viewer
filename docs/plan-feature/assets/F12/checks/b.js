// F12 step B: the Korean sentences of the box editor, practice mode, the Export menu and the import dialog.
// For each screen: which English of four words or more is left, and is anything cut off or outside its box
// that is NOT so in English? Plus: the exported files do not depend on the language.
// Real app, production build on :3100.    usage: node b.js <repoRoot> <outDir>
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });
const LIST = 'section[aria-label="Objects"]';
const results = [];
// Kept in English on purpose (design doc, section 4): names, not sentences.
const KEPT = [
  'text: Top view · LiDAR points', // name tag of a view
  'text: LiDAR measured · boxes modified (practice)', // name tag of the 3D view on the practice set
  'text: On the same box', // row name in the import table (its explanation next to it is Korean)
];
const kept = (s) => KEPT.some((k) => s === k || s.startsWith(`${k} · `));
const check = (label, ok, detail = '') => {
  results.push(!!ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
};

async function open(browser, locale, { width = 1536, height = 700, init } = {}) {
  const context = await browser.newContext({ locale, viewport: { width, height }, reducedMotion: 'reduce', acceptDownloads: true });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e)));
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await page.waitForTimeout(3000);
  return { context, page };
}
/** English of four words or more without Korean, in texts, tooltips and SVG titles. Ids and data are left out. */
const ENGLISH_LEFT = () => {
  const found = new Set();
  const add = (kind, s) => {
    const text = (s || '').replace(/\s+/g, ' ').trim();
    if (/^[0-9a-f]{32}$/.test(text) || /^[a-z_]+\.[a-z_.]+$/.test(text)) return;
    if ((text.match(/[A-Za-z]{2,}/g) || []).length >= 4 && !/[가-힣]/.test(text)) found.add(`${kind}: ${text.slice(0, 150)}`);
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (!['SCRIPT', 'STYLE', 'OPTION'].includes(w.currentNode.parentElement?.tagName)) add('text', w.currentNode.nodeValue);
  for (const el of document.querySelectorAll('[title]')) add('title', el.title);
  for (const el of document.querySelectorAll('[placeholder]')) add('placeholder', el.placeholder);
  return [...found];
};
/** Texts that are cut by their own box, or run out of the nearest clipping box or the window. */
const CUT = () => {
  const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) continue;
    const style = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || style.visibility === 'hidden') continue;
    if (el.closest('.sr-only') || el.tagName === 'OPTION' || el.tagName === 'SELECT') continue;
    const text = el.innerText?.replace(/\s+/g, ' ').trim().slice(0, 60) ?? '';
    if (style.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) bad.push(`cut: ${text}`);
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (ps.overflowX === 'visible') continue;
      const pr = p.getBoundingClientRect();
      if (ps.overflowX === 'hidden' && (r.right > pr.right + 1 || r.left < pr.left - 1)) bad.push(`out: ${text}`);
      break;
    }
    if (r.right > innerWidth + 1) bad.push(`window: ${text}`);
  }
  // Overlapping labels in the editor's views.
  const tags = [...document.querySelectorAll('[data-part="legend"], [data-part="scale"], [data-part="compass"], [data-part="locked"], [data-part="zoom-hint"], [data-part="closeness-line"], [data-part="elevation-note"], [data-part="elevation-size"], [data-part="elevation-keys"], [data-part="elevation-zoom-hint"]')];
  for (let i = 0; i < tags.length; i += 1) for (let j = i + 1; j < tags.length; j += 1) {
    const a = tags[i].getBoundingClientRect(); const b = tags[j].getBoundingClientRect();
    if (a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(`overlap: ${tags[i].dataset.part} × ${tags[j].dataset.part}`);
  }
  return [...new Set(bad)];
};

/** Walks the screens of step B and calls `at(name)` on each. The same walk in both languages. */
async function walk(page, at) {
  // the editor, over a box that is not edited, then edited
  await page.locator(`${LIST} li`).first().click();
  await page.waitForTimeout(700);
  await page.keyboard.press('r');
  await page.waitForTimeout(400);
  await page.keyboard.press('e');
  await page.waitForTimeout(1300);
  await at('editor');
  await page.locator('input[data-field="height"]').fill('2.4');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  await at('editor_edited');
  await page.locator('[data-part="elevation"][data-kind="front"]').hover();
  await page.waitForTimeout(300);
  await at('editor_front_keys');
  await page.keyboard.press('v');
  await page.waitForTimeout(900);
  await at('editor_split');
  await page.keyboard.press('v');
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  // the export menu, then armed
  await page.locator('header button[aria-haspopup="menu"]').last().click();
  await page.waitForTimeout(300);
  await at('export_menu');
  await page.getByRole('menuitem', { name: /Delete all reviews/ }).click();
  await page.waitForTimeout(300);
  await at('export_armed');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // practice, with an edited box and the answers on screen
  await page.getByRole('button', { name: 'Practice' }).first().click();
  await page.waitForTimeout(3000);
  await at('practice');
  await page.locator(`${LIST} li`).first().click();
  await page.waitForTimeout(700);
  await page.keyboard.press('e');
  await page.waitForTimeout(1300);
  await page.locator('input[data-field="length"]').fill('5.5');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Reveal answers' }).click();
  await page.waitForTimeout(400);
  await at('practice_revealed');
  await page.keyboard.press('e');
  await page.waitForTimeout(1300);
  await at('practice_editor_closeness');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // 1. the walk, at three window sizes: nothing is cut in Korean that is whole in English
  const left = new Map();
  for (const [width, height] of [[1536, 700], [1280, 720], [1024, 768]]) {
    const cuts = {};
    for (const locale of ['en-US', 'ko-KR']) {
      const { context, page } = await open(browser, locale, { width, height });
      cuts[locale] = {};
      await walk(page, async (name) => {
        cuts[locale][name] = await page.evaluate(CUT);
        if (locale === 'ko-KR') {
          if (width !== 1152) await page.screenshot({ path: path.join(OUT, `b_${width}_${name}.png`) });
          for (const s of await page.evaluate(ENGLISH_LEFT)) if (!kept(s)) left.set(s, name);
        }
      });
      check(`B-1 ${width}×${height} ${locale}: the walk raised no page error`, page.__errors.length === 0, page.__errors.join(' | ').slice(0, 200));
      await context.close();
    }
    for (const name of Object.keys(cuts['ko-KR'])) {
      // "new" = more cuts of that kind than in English (the text itself differs, so kinds are counted)
      const kind = (list) => list.reduce((m, s) => ({ ...m, [s.split(':')[0]]: (m[s.split(':')[0]] || 0) + 1 }), {});
      const en = kind(cuts['en-US'][name]);
      const ko = kind(cuts['ko-KR'][name]);
      const worse = Object.keys(ko).filter((k) => ko[k] > (en[k] || 0));
      check(`B-1 ${width}×${height} ${name}: nothing cut, outside or overlapping that English does not have`, worse.length === 0, worse.length ? `${JSON.stringify(cuts['ko-KR'][name])} vs en ${JSON.stringify(cuts['en-US'][name])}` : '');
    }
  }
  fs.writeFileSync(path.join(OUT, 'english_left_b.txt'), [...left].map(([s, n]) => `${n} | ${s}`).sort().join('\n') + '\n');
  check('B-2 no English sentence (four words or more) is left on these screens, except the names in KEPT', left.size === 0, `${left.size}`);
  for (const [s, n] of left) console.log(`      ${n} | ${s}`);

  // 3. the exported files are the same in both languages (only the time of the export differs)
  {
    const files = {};
    const seed = await (async () => {
      const { context, page } = await open(browser, 'en-US');
      await page.locator(`${LIST} li`).first().click();
      await page.waitForTimeout(700);
      await page.keyboard.press('r');
      await page.waitForTimeout(300);
      await page.keyboard.press('1');
      await page.keyboard.press('e');
      await page.waitForTimeout(1200);
      await page.locator('input[data-field="height"]').fill('2.4');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      const data = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
      await context.close();
      return data;
    })();
    for (const locale of ['en-US', 'ko-KR']) {
      const { context, page } = await open(browser, locale, { init: `for (const [k, v] of Object.entries(${seed})) if (k !== 'ai-detection-viewer.lang') localStorage.setItem(k, v);` });
      for (const type of ['JSON', 'CSV']) {
        await page.locator('header button[aria-haspopup="menu"]').last().click();
        await page.waitForTimeout(200);
        const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: new RegExp(`Download ${type}`) }).click()]);
        const file = path.join(os.tmpdir(), `f12_${locale}.${type.toLowerCase()}`);
        await download.saveAs(file);
        files[`${locale} ${type}`] = fs.readFileSync(file, 'utf8').replace(/"exportedAt":\s*"[^"]*"/, '"exportedAt":""');
        files[`${locale} ${type} path`] = file;
      }
      await context.close();
    }
    check('B-3 the JSON export is the same in both languages (except the time it was made)', files['en-US JSON'] === files['ko-KR JSON'] && files['en-US JSON'].length > 200, `${files['en-US JSON'].length} characters`);
    check('B-3 the CSV export is the same in both languages', files['en-US CSV'] === files['ko-KR CSV'] && files['en-US CSV'].length > 50, `${files['en-US CSV'].length} characters`);

    // 4. reading that file back, in Korean: an empty browser, a browser with its own record, and refused files
    const jsonFile = files['en-US JSON path'];
    const dialog = async (page, file) => {
      await page.locator('input[type="file"][aria-label="Import a JSON export"]').first().setInputFiles(file);
      await page.waitForSelector('[role="dialog"]', { timeout: 10000 });
      await page.waitForTimeout(400);
      return page.evaluate(() => document.querySelector('[role="dialog"]').innerText.replace(/\s+/g, ' '));
    };
    const { context, page } = await open(browser, 'ko-KR');
    const left2 = new Set();
    const collect = async () => { for (const s of await page.evaluate(ENGLISH_LEFT)) if (!kept(s)) left2.add(s); };
    let text = await dialog(page, jsonFile);
    await page.screenshot({ path: path.join(OUT, 'b_1536_import_empty.png') });
    await collect();
    check('B-4 an empty browser: one choice, in Korean, with the numbers', /파일을 불러오기/.test(text) && /검수 기록 1개와 고친 박스 1개를 불러옵니다/.test(text), text.slice(0, 160));
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.waitForTimeout(700);
    text = await page.evaluate(() => document.querySelector('[role="dialog"]').innerText.replace(/\s+/g, ' '));
    check('B-4 … the result says what was added and what was not touched', /더했습니다/.test(text) && /건드리지 않았습니다/.test(text));
    await collect();
    await page.getByRole('button', { name: 'Close' }).last().click();
    await page.waitForTimeout(400);
    text = await dialog(page, jsonFile);
    await page.screenshot({ path: path.join(OUT, 'b_1536_import_choices.png') });
    await collect();
    check('B-4 a browser with records: two choices, and the deleting one says it cannot be undone', /없는 것만 더하기/.test(text) && /파일로 바꾸기/.test(text) && /되돌릴 수 없습니다/.test(text));
    await page.keyboard.press('Escape');
    const wrong = path.join(os.tmpdir(), 'f12_wrong.json');
    fs.writeFileSync(wrong, 'this is not json');
    text = await dialog(page, wrong);
    await page.screenshot({ path: path.join(OUT, 'b_1536_import_refused.png') });
    await collect();
    check('B-4 a file that is not JSON: refused, in Korean', /아무것도 불러오지 않았습니다/.test(text) && /JSON 파일이 아닙니다/.test(text));
    check('B-4 no English sentence is left in the dialogs, except the names in KEPT', left2.size === 0, [...left2].join(' ‖ ').slice(0, 400));
    check('B-4 no page error', page.__errors.length === 0, page.__errors.join(' | ').slice(0, 200));
    await context.close();
  }

  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\nb: ${results.length - failed} / ${results.length} passed${failed ? `, ${failed} FAILED` : ''}`);
})().catch((e) => { console.error(e); process.exit(1); });
