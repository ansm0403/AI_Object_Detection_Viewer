// F13 step A check: the /guide page itself (production build on :3100).
// usage: node a.js <repoRoot> <outDir>
// Context locale is set (ko-KR): this machine's Playwright opens in Korean otherwise.
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (id, text, ok, seen) => {
  const line = `${ok ? 'PASS' : 'FAIL'} ${id} ${text} | ${JSON.stringify(seen)}`;
  results.push(line);
  console.log(line);
};

(async () => {
  const browser = await chromium.launch();
  for (const [w, h] of [[1536, 700], [1280, 720], [1024, 768], [390, 844]]) {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: w, height: h } });
    const page = await context.newPage();
    const failed = [];
    page.on('requestfailed', (r) => failed.push(r.url()));
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    await page.goto(`${URL}/guide`, { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }' });
    // Pictures load when they come near the screen (lazy): bring each one in and wait for it.
    for (const id of await page.$$eval('[data-shot]', (els) => els.map((e) => e.dataset.shot))) {
      await page.locator(`[data-shot="${id}"]`).scrollIntoViewIfNeeded();
      await page.waitForFunction((i) => { const im = document.querySelector(`[data-shot="${i}"] img`); return im.complete && im.naturalWidth > 0; }, id, { timeout: 15000 }).catch(() => {});
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    const info = await page.evaluate(() => {
      const d = document.documentElement;
      const imgs = [...document.querySelectorAll('[data-shot] img')];
      const shots = [...document.querySelectorAll('[data-shot]')].map((s) => {
        const marks = [...s.querySelectorAll(':scope > div[aria-hidden] span')].map((x) => Number(x.textContent));
        const sec = s.closest('section');
        // The first "보이는 것" list after the picture in the same section (pictures side by side share
        // the one under them) must list the same numbers — unless another numbered picture comes first.
        const after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        const lists = [...sec.querySelectorAll('ul')].filter((u) => u.querySelector(':scope > li[data-mark]') && after(s, u));
        const nextMarked = [...sec.querySelectorAll('[data-shot]')].find((o) => o !== s && after(s, o) && o.querySelector(':scope > div[aria-hidden]'));
        const ul = lists[0] && (!nextMarked || after(lists[0], nextMarked)) ? lists[0] : null;
        const look = ul ? [...ul.querySelectorAll(':scope > li[data-mark]')].map((x) => Number(x.dataset.mark)) : [];
        const r = s.querySelector('img').getBoundingClientRect();
        return { id: s.dataset.shot, section: sec.id, marks, look, shownW: Math.round(r.width), natW: s.querySelector('img').naturalWidth };
      });
      return {
        lang: document.querySelector('[lang="ko"]') ? 'ko' : null,
        sideScroll: d.scrollWidth > d.clientWidth,
        broken: imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src),
        missing: [...document.querySelectorAll('[data-missing-shot]')].map((x) => x.dataset.missingShot),
        toc: [...document.querySelectorAll('nav[aria-label="목차"] a')].map((a) => a.getAttribute('href')),
        sections: [...document.querySelectorAll('main section')].map((s) => s.id),
        dates: [...document.querySelectorAll('main section')].map((s) => /\d{4}-\d{2}-\d{2} 화면 기준/.test(s.innerText)),
        shots,
        title: document.title,
      };
    });
    const tag = `${w}x${h}`;
    check(`${tag}-01`, 'no sideways scroll', !info.sideScroll, info.sideScroll);
    check(`${tag}-02`, 'every picture loads, none missing, no failed request', info.broken.length === 0 && info.missing.length === 0 && failed.length === 0, { broken: info.broken, missing: info.missing, failed });
    if (w === 1536) {
      check('A-03', 'the page says it is Korean (lang="ko") and its title is Korean', info.lang === 'ko' && /사용법/.test(info.title), { lang: info.lang, title: info.title });
      check('A-04', 'the table of contents has 16 entries (15 until F14 added Stream), one per section, in order', info.toc.length === 16 && info.toc.every((h, i) => h === `#${info.sections[i]}`), { toc: info.toc.length, sections: info.sections.length });
      check('A-05', 'every section shows its date', info.dates.every(Boolean), info.dates);
      for (const s of info.shots) {
        if (s.marks.length) check(`A-06 ${s.id}`, 'the numbers on the picture = the numbers in "보이는 것" below it', JSON.stringify(s.marks) === JSON.stringify(s.look), { marks: s.marks, look: s.look });
        const cut = s.natW <= 1100;
        if (cut) check(`A-07 ${s.id}`, 'a cut-out picture is shown at its real size', s.shownW === s.natW, { shown: s.shownW, real: s.natW });
      }
      // Each table-of-contents link scrolls its section to the top (under the sticky bar).
      const jumps = [];
      for (const href of ['#units', '#keys', '#cells', '#about']) {
        await page.click(`nav[aria-label="목차"] a[href="${href}"]`);
        await page.waitForTimeout(400);
        jumps.push(await page.evaluate((h) => {
          const top = Math.round(document.querySelector(h).getBoundingClientRect().top);
          const cur = document.querySelector('nav[aria-label="목차"] a[aria-current]');
          return { h, top, current: cur && cur.getAttribute('href') };
        }, href));
      }
      check('A-08', 'a contents link brings its section under the top bar and marks it as the one being read', jumps.every((j) => (j.top >= 40 && j.top <= 70 || j.h === '#keys') && j.current === j.h), jumps);
      // Rule #6: the caveats are not dropped (F13 design, done-when 6).
      const CAVEATS = [
        '모델의 일반적인 성능이 아닙니다',
        '"모델의 성능"이 아닙니다',
        '표본으로 추정한 값이지',
        '실제 범위는 화면에 적힌 범위보다 조금 더 넓습니다',
        '대략적인 위치',
        '스크립트가 만든 것',
        '일부러 틀리게',
        'MEASURED',
        '잰 것이 아닙니다',
        '이 파일로 탐지 모델의 성능을 알 수 없습니다',
        '나머지 차이의 원인은 이 표로 알 수 없습니다',
        '원래 라벨 기준 · 고친 박스 1개는 반영되지 않습니다',
      ];
      const body = await page.evaluate(() => document.querySelector('main').innerText.replace(/\s+/g, ' '));
      const missingCaveats = CAVEATS.filter((c) => !body.includes(c));
      check('A-11', 'every caveat is on the page', missingCaveats.length === 0, missingCaveats);
      check('A-12', 'no section is left unwritten', !body.includes('아직 쓰지 않았습니다'), null);
      const stored = await page.evaluate(() => Object.keys(localStorage));
      check('A-09', 'opening the guide stores nothing in the browser', stored.length === 0, stored);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `a_${w}_top.png`) });
    if (w === 1536) {
      for (const id of ['cells', 'units', 'box', 'path', 'review', 'practice', 'edit', 'results', 'numbers', 'trust', 'upload3d', 'explore', 'export', 'keys']) {
        await page.evaluate((i) => document.getElementById(i).scrollIntoView(), id);
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `a_${w}_${id}.png`) });
      }
      await page.evaluate(() => document.querySelector('[data-shot="scenes"]').scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `a_${w}_scenes.png`) });
      await page.evaluate(() => document.querySelector('[data-shot="lang-ko"]').scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `a_${w}_language.png`) });
    }
    if (w === 390) {
      await page.evaluate(() => document.getElementById('units').scrollIntoView());
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `a_${w}_units.png`) });
    }
    await context.close();
  }

  // The app: the guide link is a word after Practice (가이드 / Guide), in both languages.
  for (const locale of ['ko-KR', 'en-US']) {
    const context = await browser.newContext({ locale, viewport: { width: 1536, height: 700 } });
    const page = await context.newPage();
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('header [data-part="guide"]', { timeout: 60000 });
    await page.waitForTimeout(1500);
    const link = page.locator('header [data-part="guide"]');
    const t = await link.getAttribute('title');
    const word = (await link.innerText()).trim();
    const after = await link.evaluate((a) => (a.previousElementSibling ? a.previousElementSibling.innerText.trim() : null));
    check(`A-10 ${locale}`, 'the guide link explains itself in the screen language (English says the guide is Korean)', locale === 'en-US' ? /in Korean/.test(t) : /새 탭/.test(t), t);
    check(`A-13 ${locale}`, 'the guide link is the word "가이드" / "Guide", right after Practice', word === (locale === 'en-US' ? 'Guide' : '가이드') && after === 'Practice', { word, after });
    if (locale === 'ko-KR') await page.screenshot({ path: path.join(OUT, 'a_1536_app.png') });
    await context.close();
  }

  const fails = results.filter((l) => l.startsWith('FAIL')).length;
  fs.writeFileSync(path.join(OUT, 'a.txt'), results.join('\n') + `\n${results.length - fails} / ${results.length}\n`);
  console.log(`a: ${results.length - fails} / ${results.length} passed`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
