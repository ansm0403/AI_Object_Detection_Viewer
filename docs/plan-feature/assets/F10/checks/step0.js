// F10 step 0 (data): the app on the regenerated data files (format 1.4) shows what it showed before.
//   usage: node step0.js <repoRoot> <outDir>
// The numbers compared are the ones recorded before F10 (HANDOFF section 1, README): the floor of the
// 3D view, and the shipped 2D model's scores, which no F10 change may move.
const { check, finish, launch, open, OUT, SEL, path } = require('../../fix-usage/checks/lib');
const INIT = () => {
  const target = new EventTarget();
  window.__THREE_DEVTOOLS__ = target; window.__renderers = [];
  target.addEventListener('observe', (e) => { if (e.detail && e.detail.isWebGLRenderer) window.__renderers.push(e.detail); });
};
const drawCalls = (page) => page.evaluate(async () => {
  const renderer = window.__renderers[window.__renderers.length - 1];
  const seen = [];
  for (let i = 0; i < 20; i += 1) { await new Promise((r) => requestAnimationFrame(r)); seen.push(renderer.info.render.calls); }
  seen.sort((a, b) => a - b);
  return seen[Math.floor(seen.length / 2)];
});
(async () => {
  const browser = await launch();
  for (const [w, h, floor] of [[1440, 900, 41], [1536, 700, 42]]) {
    const s = await open(browser, { width: w, height: h, init: INIT });
    await s.load(); await s.wait(2500);
    const header = await s.text('header', 300);
    check(`S0-${w} review opens on scene-0916: "Frame 1/41 · 40 boxes"`, /Frame 1\/41 · 40 boxes/.test(header), header.slice(0, 120));
    const calls = await drawCalls(s.page);
    check(`S0-${w} draw calls at rest are the recorded floor (${floor})`, calls === floor, calls);
    check(`S0-${w} no page errors`, s.errors.length === 0, s.errors.slice(0, 2));
    if (w === 1536) {
      await s.mode('Evaluate'); await s.wait(2500);
      const head = await s.text('header', 400);
      check('S0 evaluate: the shipped 2D model scores this scene as before (Precision 77%, Recall 68%)', /yolov8n/.test(head) && /Precision\s*77%/.test(head) && /Recall\s*68%/.test(head), head.slice(-80));
      const details = await s.text(SEL.details, 2000);
      check('S0 evaluate: "1364 of 1778 model boxes matched a label"', /1364 of 1778 model boxes matched a label/.test(details));
      check('S0 evaluate: "1364 of 2012 labels in 246 photos were found"', /1364 of 2012 labels in 246 photos were found/.test(details));
      check('S0 evaluate: all scenes — "6,726 of 12,018 labels found"', /6,726 of 12,018 labels found/.test(details), (/[\d,]+ of [\d,]+ labels found/.exec(details) || [''])[0]);
      await s.parkMouse();
      await s.page.screenshot({ path: path.join(OUT, 'step0_evaluate_1536.jpg'), type: 'jpeg', quality: 86 });
      await s.mode('Review'); await s.wait(1500);
      await s.rows().first().click(); await s.wait(800);
      const panel = await s.text(SEL.details, 1500);
      check('S0 review: the details panel of a selected box still shows its LiDAR points and visibility', /LiDAR/i.test(panel) && /visib/i.test(panel), panel.slice(0, 160));
      check('S0 review: nothing on screen mentions radar or attribute yet (step 0 changes no screen)', !/radar|attribute/i.test(await s.text('body', 6000)));
      await s.page.screenshot({ path: path.join(OUT, 'step0_review_1536.jpg'), type: 'jpeg', quality: 86 });
    }
    await s.context.close();
  }
  await browser.close();
  process.exit(finish('step0') ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
