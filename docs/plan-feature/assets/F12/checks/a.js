// F12 step A: the language button, the language the app opens in, and the Korean sentences of the
// Review screen and the parts every mode shares. Real app, production build on :3100.
// usage: node a.js <repoRoot> <outDir>
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });

const KEY = 'ai-detection-viewer.lang';
const LIST = 'section[aria-label="Objects"]';
const results = [];
const check = (label, ok, detail = '') => {
  results.push(!!ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
};

async function open(browser, { locale, width = 1536, height = 700, init } = {}) {
  const context = await browser.newContext({ locale, viewport: { width, height }, reducedMotion: 'reduce' });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && /hydrat/i.test(m.text())) page.__errors.push(m.text()); });
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await page.waitForTimeout(3000);
  return { context, page };
}
const STATE = () => ({
  button: document.querySelector('[data-part="language"]')?.innerText ?? null,
  html: document.documentElement.lang,
  panel: document.querySelector('section[aria-label="Details"]')?.innerText ?? '',
  ego: document.querySelector('[data-part="ego-legend"]')?.innerText ?? '',
  frame: document.querySelector('header').innerText.match(/Frame (\d+)\s*\/\s*\d+/)?.[1] ?? null,
  selected: document.querySelector('section[aria-label="Objects"] li[data-selected="true"] span.font-mono')?.title ?? null,
  header: document.querySelector('header').innerText.replace(/\s+/g, ' '),
  mark: document.querySelector('section[aria-label="3D view"] canvas')?.__mark ?? null,
});
/** Every English text or tooltip of four words or more on screen with no Korean in it. */
const ENGLISH_LEFT = () => {
  const found = new Set();
  const add = (kind, s) => {
    const text = (s || '').replace(/\s+/g, ' ').trim();
    if ((text.match(/[A-Za-z]{2,}/g) || []).length >= 4 && !/[가-힣]/.test(text)) found.add(`${kind}: ${text.slice(0, 140)}`);
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (!['SCRIPT', 'STYLE', 'OPTION'].includes(w.currentNode.parentElement?.tagName)) add('text', w.currentNode.nodeValue);
  for (const el of document.querySelectorAll('[title]')) add('title', el.title);
  for (const el of document.querySelectorAll('[placeholder]')) add('placeholder', el.placeholder);
  return [...found];
};
/** The place of the button: is it on top, inside the window, and did the timeline's controls keep their width? */
const PLACE = () => {
  const el = document.querySelector('[data-part="language"]');
  const controls = document.querySelector('section[aria-label="Frames"] [data-part="path-switch"]').parentElement.parentElement;
  if (!el) return { missing: true, controls: Math.round(controls.getBoundingClientRect().width) };
  const r = el.getBoundingClientRect();
  return {
    onTop: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el,
    inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    controls: Math.round(controls.getBoundingClientRect().width),
    sideScroll: document.documentElement.scrollWidth > innerWidth,
    pageScroll: document.documentElement.scrollHeight > document.documentElement.clientHeight,
    headerHeight: Math.round(document.querySelector('header').getBoundingClientRect().height),
  };
};

(async () => {
  // No --lang here on purpose: the locale of each context decides.
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // 1. the language it opens in
  for (const [locale, lang] of [['ko-KR', 'ko'], ['ko', 'ko'], ['en-US', 'en'], ['ja-JP', 'en']]) {
    const { context, page } = await open(browser, { locale });
    const s = await page.evaluate(STATE);
    check(`A-1 a ${locale} browser with nothing stored opens in ${lang}`, s.html === lang && s.button === (lang === 'ko' ? 'English' : '한국어') && s.panel.includes(lang === 'ko' ? '검수할 박스를 고르세요' : 'Select a box to review'), `${s.button} / ${s.html}`);
    check(`A-1 … and opening it did not store anything`, (await page.evaluate((k) => localStorage.getItem(k), KEY)) === null);
    check(`A-1 … no page error, no hydration warning`, page.__errors.length === 0, page.__errors.join(' | ').slice(0, 200));
    await context.close();
  }

  // 2. the switch: nothing else changes
  {
    const { context, page } = await open(browser, { locale: 'ko-KR' });
    await page.evaluate(() => { document.querySelector('section[aria-label="3D view"] canvas').__mark = 'same'; });
    await page.locator('section[aria-label="Frames"] button[aria-label^="Frame 9"]').first().click();
    await page.waitForTimeout(900);
    await page.locator(`${LIST} li`).nth(2).click();
    await page.waitForTimeout(700);
    await page.keyboard.press('r');
    await page.waitForTimeout(500);
    const before = await page.evaluate(STATE);
    check('A-2 rejected in Korean: the status line is Korean, the buttons are not', before.panel.includes('이유를 고르세요') && /Rejected/.test(before.panel) && /Approve/.test(before.panel));
    await page.screenshot({ path: path.join(OUT, 'a_1536_ko_rejected.png') });
    await page.locator('[data-part="language"]').click();
    await page.waitForTimeout(400);
    const after = await page.evaluate(STATE);
    check('A-2 one click: English, without a reload', after.html === 'en' && after.button === '한국어' && after.panel.includes('Rejected · add a reason'));
    check('A-2 … same frame, same selected box, same canvas, same counts', after.frame === before.frame && after.frame === '9' && after.selected === before.selected && !!after.selected && after.mark === 'same' && after.header.replace(' Guide ', ' 가이드 ').replace('Explore Review Evaluate Stream', '탐색 검수 평가 스트리밍') === before.header, `${after.frame} ${String(after.selected).slice(0, 6)}`);
    check('A-2 … the click left no focus on the button', await page.evaluate(() => document.activeElement?.dataset?.part !== 'language'));
    await page.screenshot({ path: path.join(OUT, 'a_1536_en_rejected.png') });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('section[aria-label="3D view"] canvas');
    await page.waitForTimeout(2500);
    const reloaded = await page.evaluate(STATE);
    check('A-2 after a reload the choice is kept, although the browser is Korean', reloaded.html === 'en' && reloaded.button === '한국어', reloaded.html);
    check('A-2 … and the review is still there', /Reviewed 1 \//.test(reloaded.header), reloaded.header.match(/Reviewed \S+/)?.[0]);
    await context.close();
  }

  // 3. blocked storage
  {
    const { context, page } = await open(browser, {
      locale: 'en-US',
      init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); },
    });
    await page.locator('[data-part="language"]').click();
    await page.waitForTimeout(400);
    const s = await page.evaluate(STATE);
    check('A-3 with localStorage blocked the button still switches', s.html === 'ko' && s.button === 'English' && page.__errors.length === 0, page.__errors.join(' | ').slice(0, 200));
    await context.close();
  }

  // 4. the place of the button, over the widths, in the states the mock-up did not measure
  {
    const { context, page } = await open(browser, { locale: 'ko-KR' });
    const sweep = async (label, name) => {
      const out = [];
      let ok = true;
      for (const width of [1024, 1152, 1280, 1400, 1536]) {
        await page.setViewportSize({ width, height: 700 });
        await page.waitForTimeout(450);
        const p = await page.evaluate(PLACE);
        ok = ok && p.onTop && p.inside && !p.sideScroll && !p.pageScroll && p.headerHeight === 44;
        out.push(`${width}: controls ${p.controls}${p.onTop ? '' : ' COVERED'}${p.sideScroll || p.pageScroll ? ' SCROLL' : ''}${p.headerHeight === 44 ? '' : ` HEADER ${p.headerHeight}`}`);
        if (width === 1024 || width === 1536) await page.screenshot({ path: path.join(OUT, `a_${width}_ko_${name}.png`) });
      }
      check(`A-4 ${label}: the button is visible, nothing scrolls, the top bar is 44px`, ok, out.join(' | '));
    };
    await sweep('Review', 'review');
    await page.setViewportSize({ width: 1536, height: 700 });
    await page.locator(`${LIST} li`).first().click();
    await page.waitForTimeout(700);
    await page.keyboard.press('e');
    await page.waitForTimeout(1200);
    check('A-4 the editor is open', await page.evaluate(() => !!document.querySelector('section[aria-label="Top view"]')));
    await sweep('editor', 'editor');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
    await page.setViewportSize({ width: 1536, height: 700 });
    await page.getByRole('button', { name: 'Practice' }).first().click();
    await page.waitForTimeout(3000);
    await sweep('practice', 'practice');
    await context.close();
  }

  // 5. while a scene loads the picker's text is longer ("→ scene-1077…"): do the controls move?
  // The other scenes' files are held back, so the loading text really is on screen.
  {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce' });
    await context.route('**/scenes/scene-1077/**', async (route) => { await new Promise((r) => setTimeout(r, 7000)); await route.continue().catch(() => undefined); });
    const page = await context.newPage();
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
    await page.waitForTimeout(2500);
    const rest = await page.evaluate(PLACE);
    await page.getByRole('button', { name: 'Next scene' }).click();
    await page.waitForTimeout(500);
    const text = await page.evaluate(() => document.querySelector('section[aria-label="Frames"] button[aria-haspopup="listbox"]').innerText.replace(/\s+/g, ' '));
    const p = await page.evaluate(PLACE);
    await page.screenshot({ path: path.join(OUT, 'a_1536_ko_loading.png') });
    check('A-5 the loading text is on screen (the state this item is about)', text.includes('→'), text);
    check('A-5 … the language button steps aside and the timeline controls keep their width', p.missing === true && p.controls === rest.controls, `${rest.controls} → ${p.controls}`);
    await page.waitForFunction(() => /scene-1077\s+\d/.test(document.querySelector('section[aria-label="Frames"] button[aria-haspopup="listbox"]').innerText), null, { timeout: 60000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    const done = await page.evaluate(PLACE);
    check('A-5 … and it is back when the scene is on screen', !done.missing && done.onTop && done.controls === rest.controls, `${done.controls}`);
    await context.close();
  }

  // 6. sentences still in English on the Korean Review screen
  {
    const { context, page } = await open(browser, { locale: 'ko-KR' });
    const all = new Set();
    const collect = async () => { for (const s of await page.evaluate(ENGLISH_LEFT)) all.add(s); };
    await collect();
    await page.getByRole('button', { name: 'Path', exact: false }).first().click().catch(() => undefined);
    await page.waitForTimeout(400);
    await collect();
    await page.locator(`${LIST} li`).nth(1).click();
    await page.waitForTimeout(700);
    await collect();
    await page.keyboard.press('r');
    await page.waitForTimeout(500);
    await collect();
    await page.locator('section[aria-label="Frames"] button[aria-haspopup="listbox"]').click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 'a_1536_ko_scenes.png') });
    await collect();
    fs.writeFileSync(path.join(OUT, 'english_left.txt'), [...all].sort().join('\n') + '\n');
    console.log(`INFO  A-6 English of four words or more on the Korean Review screen: ${all.size}`);
    for (const s of [...all].sort()) console.log(`      ${s}`);
    await context.close();
  }

  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\na: ${results.length - failed} / ${results.length} passed${failed ? `, ${failed} FAILED` : ''}`);
})().catch((e) => { console.error(e); process.exit(1); });
