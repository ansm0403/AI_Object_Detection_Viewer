// F14 follow-up (public deployment) — the Stream screens that depend on WHERE the server is and
// what it answers: the credit line while playing, and the four covers (start it yourself / not
// answering / full / today's amount used up).
//
// One scenario per run; the caller arranges the server for it (see the table in
// 2026-12-09_deploy_stepA/result.md):
//   node docs/plan-feature/assets/F14/checks/deploy_screens.js "$(pwd)" <scenario> <app url> <out dir>
//   scenario: playing | local | away | full | limit
//
// It captures and it checks: each scenario says which cover (data-why) it expects, or none.
// CHECK_GL=gpu draws with the graphics card (see c.js).
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const scenario = process.argv[3];
const APP = process.argv[4] || 'http://localhost:3101';
const out = path.resolve(root, process.argv[5] || 'docs/plan-feature/assets/F14/2026-12-09_deploy_stepA');
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const GL = process.env.CHECK_GL === 'gpu' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
fs.mkdirSync(out, { recursive: true });

const EXPECT = { playing: null, local: 'local', away: 'no-answer', full: 'refused', limit: 'daily-limit' };
if (!(scenario in EXPECT)) {
  console.error(`unknown scenario "${scenario}"`);
  process.exit(2);
}
// The user's window first; the bar's narrowest supported widths for the playing screen.
const SIZES = scenario === 'playing' ? [[1536, 700], [1280, 720], [1024, 768]] : [[1536, 700]];

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) pass += 1; else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

(async () => {
  const browser = await chromium.launch({ args: GL });
  for (const [width, height] of SIZES) {
    for (const locale of scenario === 'playing' && width !== 1536 ? ['ko-KR'] : ['ko-KR', 'en-US']) {
      const context = await browser.newContext({ viewport: { width, height }, locale });
      const page = await context.newPage();
      await page.goto(APP, { waitUntil: 'networkidle', timeout: 180000 });
      await page.addStyleTag({ content: 'nextjs-portal { display: none !important }' });
      await page.waitForTimeout(3000);
      await page.locator('[data-mode="stream"]').click();
      // Long enough for a refused connection to be followed by the question to the scene list.
      await page.waitForTimeout(scenario === 'playing' || scenario === 'limit' ? 3500 : 6000);
      if (scenario === 'playing' || scenario === 'limit') {
        await page.locator('[data-part="stream-play"]').click();
        await page.waitForTimeout(scenario === 'limit' ? 5000 : 4000);
      }
      await page.mouse.move(width - 30, height - 8);

      const seen = await page.evaluate(() => {
        const box = (e) => { if (!e) return null; const q = e.getBoundingClientRect(); return { left: Math.round(q.left), right: Math.round(q.right), top: Math.round(q.top), bottom: Math.round(q.bottom), shown: q.width > 0 }; };
        const cover = document.querySelector('[data-part="stream-cover"]');
        const bar = document.querySelector('[data-part="stream-bar"]');
        const credit = document.querySelector('[data-part="stream-credit"]');
        const header = document.querySelector('header');
        const status = document.querySelector('[data-part="stream-status"]');
        const panel = document.querySelector('[data-part="stream-panel"]');
        return {
          why: cover ? cover.getAttribute('data-why') : null,
          title: cover ? cover.querySelector('h2')?.textContent : null,
          body: cover ? cover.querySelector('p')?.textContent : null,
          hasCommands: cover ? !!cover.querySelector('pre') : false,
          credit: box(credit),
          creditText: credit ? credit.textContent : null,
          bar: box(bar),
          barChildren: bar ? [...bar.children].map(box) : [],
          header: box(header),
          status: status ? status.textContent : null,
          statusBox: box(status),
          drawn: panel ? Number(panel.dataset.drawnTotal) : 0,
          scroll: document.documentElement.scrollHeight > document.documentElement.clientHeight || document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
      });

      const tag = `${scenario}_${locale.slice(0, 2)}_${width}x${height}`;
      await page.screenshot({ path: path.join(out, `${tag}.jpg`), type: 'jpeg', quality: 85 });
      console.log(`\n[${tag}]  top bar: "${seen.status}"`);
      check(`the cover is ${EXPECT[scenario] ? `"${EXPECT[scenario]}"` : 'not there'}`, seen.why === EXPECT[scenario], seen.why ? `"${seen.title}" — ${seen.body}` : `${seen.drawn} sweeps drawn`);
      if (scenario === 'local') check('it shows the commands to start the server', seen.hasCommands);
      if (scenario === 'away' || scenario === 'full' || scenario === 'limit') check('it does not tell the visitor to start a server', !seen.hasCommands && !/gradlew/.test(seen.body || ''));
      if (scenario === 'playing') {
        check('sweeps are drawn', seen.drawn > 10, `${seen.drawn}`);
        // The bar is one row: nothing in it is cut off or pushed out of it.
        const shown = seen.barChildren.filter((b) => b && b.shown);
        const inside = shown.every((b) => b.right <= seen.bar.right && b.top >= seen.bar.top && b.bottom <= seen.bar.bottom);
        const apart = shown.every((b, i) => i === 0 || b.left >= shown[i - 1].right);
        check('the credit line is on the bar, and nothing on the bar overlaps or leaves it', !!seen.credit && seen.credit.shown && inside && apart, `"${seen.creditText}" x ${seen.credit?.left}–${seen.credit?.right}; bar ends x ${seen.bar.right}`);
        check('the top bar is one row and the page does not scroll', seen.header.bottom - seen.header.top <= 60 && !seen.scroll, `header ${seen.header.bottom - seen.header.top}px high; server chip x ${seen.statusBox?.left}–${seen.statusBox?.right}`);
      }
      await context.close();
    }
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
