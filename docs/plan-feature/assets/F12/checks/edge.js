// F12 step D: conditions none of a.js / b.js / c.js tried. Switching the language in every mode with work on
// screen, a strange stored value, two tabs, a phone-wide window, the error screen, keys right after the switch.
// Real app, production build on :3100.    usage: node edge.js <repoRoot> <outDir>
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
async function open(browser, { locale = 'ko-KR', width = 1536, height = 700, init, context: given, route } = {}) {
  const context = given || (await browser.newContext({ locale, viewport: { width, height }, reducedMotion: 'reduce' }));
  if (init) await context.addInitScript(init);
  if (route) await context.route(route.url, route.handler);
  const page = await context.newPage();
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e)));
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForTimeout(3500);
  return { context, page };
}
const lang = (page) => page.evaluate(() => document.documentElement.lang);
const flip = async (page) => { await page.locator('[data-part="language"]').click(); await page.waitForTimeout(500); };
const mode = async (page, name) => { await page.locator(`[data-mode="${name.toLowerCase()}"]`).first().click(); await page.waitForTimeout(2500); };
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') ?? '', sel);

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // 1. a value the app never wrote
  {
    const { context, page } = await open(browser, { init: (k => `localStorage.setItem('${k}', 'fr')`)(KEY) });
    check('D-01 a stored "fr" counts as nothing: the Korean browser still opens in Korean', (await lang(page)) === 'ko' && page.__errors.length === 0);
    await context.close();
  }

  // 2. Evaluate: the rules, the filters and the numbers survive the switch
  {
    const { context, page } = await open(browser);
    await mode(page, 'Evaluate');
    await page.getByRole('group', { name: 'Minimum overlap (IoU)' }).getByRole('button', { name: '0.5' }).click();
    await page.getByRole('button', { name: 'car', exact: true }).first().click();
    await page.waitForTimeout(700);
    await page.locator(`${LIST} li`).first().click();
    await page.waitForTimeout(500);
    const snap = () => page.evaluate(() => ({
      pr: document.querySelector('header').innerText.match(/Precision\s+\S+\s+Recall\s+\S+/)?.[0].replace(/\s+/g, ' '),
      iou: document.querySelector('[aria-label="Minimum overlap (IoU)"] [aria-pressed="true"]')?.innerText,
      chips: [...document.querySelectorAll('button[aria-pressed]')].filter((b) => b.getAttribute('aria-pressed') === 'true').length,
      rows: document.querySelectorAll('section[aria-label="Objects"] li').length,
    }));
    const before = await snap();
    await flip(page);
    const after = await snap();
    check('D-02 Evaluate: IoU 0.5, the class filter, the rows and Precision / Recall are the same after the switch', JSON.stringify(before) === JSON.stringify(after), `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
    await page.getByRole('button', { name: 'Report', exact: true }).click();
    await page.waitForTimeout(2000);
    const numbers = () => page.evaluate(() => (document.querySelector('[aria-label="Evaluation report"]').innerText.match(/\d[\d,.]*/g) || []).map((n) => n.replace(/[.,]$/, '')).sort().join(' '));
    const en = await numbers();
    await flip(page);
    const ko = await numbers();
    check('D-03 the report shows exactly the same numbers in both languages', en === ko && en.length > 100, en === ko ? `${en.split(' ').length} numbers` : `EN only: ${en.split(' ').filter((n) => !ko.split(' ').includes(n)).join(' ')} | KO only: ${ko.split(' ').filter((n) => !en.split(' ').includes(n)).join(' ')}`);
    check('D-03 … and the report stayed open through the switch', (await text(page, '[aria-label="Evaluation report"]')).includes('헛짚음'));
    await page.keyboard.press('Escape');
    check('D-04 no page error', page.__errors.length === 0, page.__errors.join(' | ').slice(0, 200));
    await context.close();
  }

  // 3. Explore: conditions, order and hits survive
  {
    const { context, page } = await open(browser);
    await mode(page, 'Explore');
    await page.getByRole('button', { name: 'Crowded', exact: true }).click();
    await page.waitForTimeout(800);
    await page.locator(`${LIST} select`).first().selectOption('value');
    await page.waitForTimeout(600);
    const snap = () => page.evaluate(() => ({ rows: document.querySelectorAll('section[aria-label="Objects"] ul li').length, order: document.querySelector('section[aria-label="Objects"] select').value, hits: document.querySelector('section[aria-label="Objects"]').innerText.match(/\d+/)?.[0] }));
    const before = await snap();
    await flip(page);
    const after = await snap();
    check('D-05 Explore: the condition, the order and the matches are the same after the switch', JSON.stringify(before) === JSON.stringify(after) && Number(before.hits) > 0, JSON.stringify(after));
    await context.close();
  }

  // 4. Review: a key right after the click goes to the review, not to the button
  {
    const { context, page } = await open(browser);
    await page.locator(`${LIST} li`).first().click();
    await page.waitForTimeout(700);
    await page.locator('[data-part="language"]').click();
    await page.keyboard.press(' ');
    await page.waitForTimeout(300);
    check('D-06 Space right after the click does not switch the language back', (await lang(page)) === 'en');
    await page.keyboard.press('a');
    await page.waitForTimeout(600);
    check('D-06 … and A approves the box', /Reviewed 1 \//.test(await text(page, 'header')));
    // A note typed before the switch is still there after it.
    await page.locator(`${LIST} li`).nth(3).click();
    await page.waitForTimeout(700);
    await page.keyboard.press('r');
    await page.waitForTimeout(400);
    await page.locator('input[aria-label="Review note"]').fill('메모 test');
    await flip(page);
    check('D-07 a note typed before the switch is kept', (await page.locator('input[aria-label="Review note"]').inputValue()) === '메모 test');
    await context.close();
  }

  // 5. the editor: an unfinished undo history survives
  {
    const { context, page } = await open(browser);
    await page.locator(`${LIST} li`).first().click();
    await page.waitForTimeout(700);
    await page.keyboard.press('e');
    await page.waitForTimeout(1300);
    await page.locator('input[data-field="height"]').fill('2.4');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await flip(page);
    const kept = await page.locator('input[data-field="height"]').inputValue();
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(500);
    const undone = await page.locator('input[data-field="height"]').inputValue();
    check('D-08 editor: the edit is kept through the switch and can still be undone', kept === '2.40' && undone !== '2.40', `${kept} → ${undone}`);
    await context.close();
  }

  // 6. two tabs: each keeps its own until it is opened again; the last choice wins for a new tab
  {
    const { context, page } = await open(browser);
    const second = (await open(browser, { context })).page;
    await flip(page);
    check('D-09 two tabs: switching one does not disturb the other', (await lang(page)) === 'en' && (await lang(second)) === 'ko');
    const third = (await open(browser, { context })).page;
    check('D-09 … and a tab opened afterwards takes the choice', (await lang(third)) === 'en');
    await context.close();
  }

  // 7. the error screen (the scene's boxes cannot be loaded)
  {
    const { context, page } = await open(browser, { route: { url: '**/scenes/**/frames.json', handler: (r) => r.abort() } });
    const body = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
    check('D-10 the error screen is Korean, with the button to switch', body.includes('데이터를 불러오지 못했습니다') && (await page.locator('[data-part="language"]').count()) === 1, body.slice(0, 160));
    await page.screenshot({ path: path.join(OUT, 'd_error.png') });
    if (await page.locator('[data-part="language"]').count()) { await flip(page); check('D-10 … and it switches there too', (await page.evaluate(() => document.body.innerText)).includes('Failed to load sample data')); }
    await context.close();
  }

  // 8. a phone-wide window: not a supported width, but the page must not run sideways
  {
    for (const locale of ['en-US', 'ko-KR']) {
      const { context, page } = await open(browser, { locale, width: 390, height: 844 });
      const wide = {};
      for (const name of ['Review', 'Evaluate', 'Explore']) {
        if (name !== 'Review') await mode(page, name);
        wide[name] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      }
      check(`D-11 390 px, ${locale}: no sideways scroll in any mode`, Object.values(wide).every((w) => w <= 0), JSON.stringify(wide));
      await page.screenshot({ path: path.join(OUT, `d_390_${locale}.png`) });
      await context.close();
    }
  }

  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\nedge: ${results.length - failed} / ${results.length} passed${failed ? `, ${failed} FAILED` : ''}`);
})().catch((e) => { console.error(e); process.exit(1); });
