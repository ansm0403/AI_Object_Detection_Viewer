// PROBE, not a check: prints what the editor's three views are on the running app and
// photographs them. Run before a check script is written or when one fails.
//   usage: node probe.js <repoRoot> <outDir> [idPrefix]
const { launch, open, INIT, bind } = require('./lib11');

(async () => {
  const browser = await launch();
  const id = process.argv[4] || '7a770e';
  for (const [w, h] of [[1536, 700], [1024, 768]]) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load();
    await s.edit(id);
    console.log(`${w}x${h} focus`, JSON.stringify(await s.views()));
    await s.shot(`probe_${w}x${h}_focus`);
    await s.page.keyboard.press('v'); await s.wait(2200);
    console.log(`${w}x${h} split`, JSON.stringify(await s.views()));
    await s.shot(`probe_${w}x${h}_split`);
    console.log('errors', JSON.stringify(s.errors));
    await s.page.context().close();
  }
  await browser.close();
})();
