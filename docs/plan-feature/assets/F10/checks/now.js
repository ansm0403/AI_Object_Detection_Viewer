// F10, design phase: the Evaluate screen as it is today, at three widths (production build, :3100).
//   usage: node now.js <repoRoot> <outDir>
const { launch, open, OUT, SEL, fs, path } = require('../../fix-usage/checks/lib');
(async () => {
  const browser = await launch();
  const facts = [];
  for (const [w, h] of [[1536, 700], [1280, 720], [1024, 768]]) {
    const s = await open(browser, { width: w, height: h });
    await s.load();
    await s.mode('Evaluate');
    await s.frame(19); await s.wait(3500);
    await s.parkMouse();
    await s.page.screenshot({ path: path.join(OUT, `now_evaluate_${w}.jpg`), type: 'jpeg', quality: 86 });
    const m = await s.page.evaluate((SEL) => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      const header = document.querySelector('header');
      // the filter bar: the smallest block that holds the "Min score" slider and spans the page
      const slider = document.querySelector('input[type="range"]');
      let bar = slider; while (bar && bar.getBoundingClientRect().width < innerWidth * 0.9) bar = bar.parentElement;
      if (!bar) bar = header;
      const kids = (el) => [...el.children].map((c) => { const b = c.getBoundingClientRect(); return `${(c.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40)} @${Math.round(b.left)}+${Math.round(b.width)}`; });
      return { header: r('header'), view3d: r(SEL.view3d), list: r(SEL.list), camera: r(SEL.camera), details: r(SEL.details), frames: r(SEL.frames), headerKids: kids(header.firstElementChild || header), barText: (bar.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300), barRect: (() => { const b = bar.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; })() };
    }, SEL);
    facts.push(`${w}×${h}: ${JSON.stringify(m)}`);
    await s.context.close();
  }
  fs.writeFileSync(path.join(OUT, 'now_layout.txt'), facts.join('\n') + '\n');
  console.log(facts.join('\n'));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
