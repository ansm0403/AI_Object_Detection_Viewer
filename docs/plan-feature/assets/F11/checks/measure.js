// F11 design measurement (not a check): how big the editor's parts are now.
//   usage: node measure.js <repoRoot> <outDir>
const { launch, open, OUT, path, INIT, bind } = require('../../F10/checks/lib10');

const lines = [];
const say = (label, value = '') => {
  const v = typeof value === 'string' ? value : JSON.stringify(value);
  const line = `${label}${v !== '' ? `  ->  ${v}` : ''}`;
  lines.push(line);
  console.log(line);
};

const READ = () => {
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width === 0 && b.height === 0 ? null : `${Math.round(b.width)}x${Math.round(b.height)} @${Math.round(b.left)},${Math.round(b.top)}`; };
  const zone = (label) => rect(document.querySelector(`section[aria-label="${label}"]`));
  const top = document.querySelector('section[aria-label="Top view"]');
  const part = (name) => rect(top && top.querySelector(`[data-part="${name}"]`));
  const details = document.querySelector('section[aria-label="Details"]');
  const panel = details.firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)) || null;
  const svg = top && top.querySelector('svg[aria-label="Top view of the frame"]');
  const boxEl = top && top.querySelector('[data-part="box"]');
  const bar = [...document.querySelectorAll('button')].find((b) => /^Done/.test(b.innerText.trim()));
  let barRow = bar; while (barRow && barRow.getBoundingClientRect().width < innerWidth * 0.9) barRow = barRow.parentElement;
  return {
    window: `${innerWidth}x${innerHeight}`,
    zones: { topView: zone('Top view'), view3d: zone('3D view'), list: zone('Objects'), camera: zone('Camera image'), thumbs: zone('Camera thumbnails'), details: zone('Details'), frames: zone('Frames') },
    view3dVisible: getComputedStyle(document.querySelector('section[aria-label="3D view"]')).visibility,
    bev: { svg: rect(svg), box: rect(boxEl), legend: part('legend'), scale: part('scale'), compass: part('compass'), label: rect(top && top.querySelector('span.absolute')) },
    panel: { title: panel.querySelector('h2') ? panel.querySelector('h2').innerText : null, fixed: [...panel.children].filter((el) => el !== scroll).map((el) => Math.round(el.getBoundingClientRect().height)), visible: scroll ? scroll.clientHeight : null, content: scroll ? scroll.scrollHeight : null, blocks: scroll ? [...scroll.children].map((el) => `${Math.round(el.getBoundingClientRect().height)} "${(el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 22)}"`) : [] },
    editBar: barRow ? { rect: rect(barRow), text: (barRow.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200) } : null,
    pageScrolls: document.documentElement.scrollHeight > document.documentElement.clientHeight,
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};

const SIZES = [[1536, 700], [1280, 720], [1024, 768], [1400, 700], [1440, 900]];

(async () => {
  const browser = await launch();
  for (const [w, h] of SIZES) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load();
    const tag = `${w}x${h}`;
    await s.rows().first().click(); await s.wait(900);
    say(`${tag} review, box selected (before the editor)`, await s.page.evaluate(READ));
    await s.page.keyboard.press('e'); await s.wait(2500);
    say(`${tag} editor FOCUS`, await s.page.evaluate(READ));
    await s.parkMouse(); await s.page.screenshot({ path: path.join(OUT, `now_${tag}_focus.png`) });
    await s.page.keyboard.press('v'); await s.wait(2500);
    say(`${tag} editor SPLIT`, await s.page.evaluate(READ));
    say(`${tag} draw calls in split`, await s.drawCalls());
    await s.parkMouse(); await s.page.screenshot({ path: path.join(OUT, `now_${tag}_split.png`) });
    // photo folded away: the panel gets its room
    const toggle = s.page.locator('[data-part="photo-toggle"]');
    if (await toggle.count()) {
      await toggle.click(); await s.wait(900);
      say(`${tag} editor SPLIT, photo hidden`, await s.page.evaluate(READ));
      await s.parkMouse(); await s.page.screenshot({ path: path.join(OUT, `now_${tag}_split_nophoto.png`) });
    }
    await s.page.context().close();
  }
  require('fs').writeFileSync(path.join(OUT, 'measure.txt'), lines.join('\n') + '\n');
  await browser.close();
})();
