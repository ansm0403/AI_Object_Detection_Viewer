// Renders docs/architecture/aid-architecture.svg in a real browser and checks what cannot be
// checked by reading the file: does every text stay inside its box, do the edge labels touch
// anything. It also measures the edge labels (label-widths.json, read by generate.mjs) and writes
// a PNG preview (in the temp folder unless a path is given).
//
//   node scripts/architecture/check.cjs [preview.png]
//
// Exit code 1 when a problem is found or when the label widths changed (run generate.mjs again).
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '../..');
const svgPath = path.join(root, 'docs/architecture/aid-architecture.svg');
const widthsPath = path.join(__dirname, 'label-widths.json');
const pngPath = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'aid-architecture-preview.png'));
const { chromium } = require(path.join(root, 'node_modules', 'playwright'));

/** Free space a text must keep to the left and right border of its box, in px. */
const MIN_SLACK = 10;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1300 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(svgPath).href);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const result = await page.evaluate((minSlack) => {
    const widths = {};
    for (const g of document.querySelectorAll('.edge-label')) {
      let w = 0;
      for (const t of g.querySelectorAll('text')) w = Math.max(w, t.getBBox().width);
      widths[g.dataset.label] = Math.ceil(w);
    }
    const problems = [];
    for (const g of document.querySelectorAll('.node')) {
      const [x, y, w, h] = g.dataset.box.split(',').map(Number);
      for (const t of g.querySelectorAll('text')) {
        const b = t.getBBox();
        const slack = Math.min(b.x - x, x + w - (b.x + b.width));
        if (slack < minSlack || b.y < y + 4 || b.y + b.height > y + h - 4)
          problems.push(`node text "${t.textContent}" is too close to its border (${slack.toFixed(1)}px)`);
      }
    }
    for (const g of document.querySelectorAll('.cluster')) {
      const r = g.querySelector('rect').getBBox();
      for (const t of g.querySelectorAll('text')) {
        const b = t.getBBox();
        const slack = Math.min(b.x - r.x, r.x + r.width - (b.x + b.width));
        if (slack < minSlack)
          problems.push(`cluster text "${t.textContent}" is too close to its border (${slack.toFixed(1)}px)`);
      }
    }
    // The plate of an edge label must not touch a box or another plate.
    const plates = [...document.querySelectorAll('.edge-label')].map((g) => ({
      name: g.querySelector('text').textContent,
      box: g.querySelector('rect').getBBox(),
    }));
    const boxes = [...document.querySelectorAll('.node rect, .cluster rect')].map((r) => r.getBBox());
    const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    plates.forEach((p, i) => {
      if (boxes.some((b) => hit(p.box, b))) problems.push(`label "${p.name}" overlaps a box`);
      plates.forEach((q, j) => j > i && hit(p.box, q.box) && problems.push(`label "${p.name}" overlaps "${q.name}"`));
    });
    const fonts = [...document.fonts].map((f) => `${f.family}: ${f.status}`);
    return { widths, problems, fonts };
  }, MIN_SLACK);
  await page.locator('svg').screenshot({ path: pngPath });
  await browser.close();

  const before = fs.existsSync(widthsPath) ? fs.readFileSync(widthsPath, 'utf8') : '';
  const after = `${JSON.stringify(result.widths, null, 2)}\n`;
  const widthsChanged = before !== after;
  if (widthsChanged) fs.writeFileSync(widthsPath, after);

  console.log(`fonts: ${result.fonts.join(', ') || 'none embedded'}`);
  console.log(`preview: ${pngPath}`);
  for (const p of result.problems) console.log(`PROBLEM: ${p}`);
  if (widthsChanged) console.log('label widths changed → run generate.mjs again, then this check once more');
  if (result.problems.length === 0 && !widthsChanged) console.log('ok: no text leaves its box, no label overlaps');
  process.exit(result.problems.length > 0 || widthsChanged ? 1 : 0);
})();
