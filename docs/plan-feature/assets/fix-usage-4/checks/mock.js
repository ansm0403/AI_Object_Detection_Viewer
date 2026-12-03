// MOCK-UPS, not checks: the proposals for #24, #28, #25, #26 drawn ON the running app (the real
// layout computes everything that is not the proposal itself). Each shot is taken twice:
// `<name>_before.jpg` (the app as it is) and `<name>_after.jpg` (with the proposal drawn in).
// Next to every shot the numbers that decide whether it fits are printed.
//   usage: node mock.js <repoRoot> <outDir> [24|28|25|26 ...]
const { launch, open, INIT, bind, path, OUT } = require('../../F11/checks/lib11');

const only = process.argv.slice(4);
const wants = (n) => only.length === 0 || only.includes(String(n));
const log = (label, value) => console.log(`${label}  ${typeof value === 'string' ? value : JSON.stringify(value)}`);
// the three windows of every decision + one width BETWEEN them (where a wrapping layout breaks first)
const WINDOWS = [[1536, 700], [1400, 700], [1280, 720], [1152, 720], [1024, 768]];

const AMBER = '#fcd34d';
const TAG = 'position:absolute;z-index:20;pointer-events:none;border-radius:4px;padding:2px 6px;font-size:10px;font-weight:500;line-height:14px;white-space:nowrap;background:rgba(9,9,11,.78);';

/** Bars: are they one line, and how much room is left between their left and right halves. */
const BARS = () => {
  const header = document.querySelector('header');
  const kids = [...header.children].filter((k) => k.getBoundingClientRect().width > 0).map((k) => k.getBoundingClientRect());
  const done = document.querySelector('button[aria-label="Done"]');
  let edit = null;
  if (done) {
    const bar = done.parentElement.parentElement; const group = bar.lastElementChild;
    const left = [...bar.children].filter((k) => k !== group && k.getBoundingClientRect().width > 0);
    edit = { height: Math.round(bar.getBoundingClientRect().height), room: Math.round(group.getBoundingClientRect().left - Math.max(...left.map((k) => k.getBoundingClientRect().right))), outside: Math.round(Math.max(0, group.getBoundingClientRect().right - bar.getBoundingClientRect().right)), sentence: !!left.find((k) => k.getAttribute('data-part') === 'edit-sentence') };
  }
  const panel = document.querySelector('section[aria-label="Details"]');
  const scroller = panel ? [...panel.querySelectorAll('div')].find((d) => /overflow-y-auto/.test(d.className)) : null;
  const content = scroller ? [...scroller.children].reduce((sum, c) => sum + c.getBoundingClientRect().height, 0) : null;
  return {
    header: { height: Math.round(header.getBoundingClientRect().height), room: kids.length > 1 ? Math.round(kids[1].left - kids[0].right) : null },
    edit,
    panel: scroller ? { visible: scroller.clientHeight, content: Math.round(content), free: Math.round(scroller.clientHeight - content) } : null,
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};

(async () => {
  const browser = await launch();
  const session = async (w, h) => { const s = bind(await open(browser, { width: w, height: h, init: INIT })); await s.load(); return s; };
  const pair = async (s, name, draw, arg) => {
    await s.shot(`${name}_before`);
    const before = await s.page.evaluate(BARS);
    const drawn = await s.page.evaluate(draw, arg);
    await s.wait(250);
    const after = await s.page.evaluate(BARS);
    await s.shot(`${name}_after`);
    log(name, { before, after, drawn });
  };
  const reject = async (s, id) => { await s.row(id).click(); await s.wait(700); await s.page.keyboard.press('r'); await s.wait(600); };

  // ---------------------------------------------------------------- #24
  // Three rejected boxes, one of them edited. Proposal: "edited" takes a rejected box off the
  // to-do count ("left"), N / P skip it, and the screen says so. Nothing new is stored.
  if (wants(24)) for (const [w, h] of WINDOWS) {
    const s = await session(w, h);
    for (const id of ['6dafc1', '44ee4e', '7a770e']) await reject(s, id);
    await s.edit('7a770e'); await s.type('length', '5.00'); await s.page.keyboard.press('Escape'); await s.wait(1200);
    await s.row('44ee4e').click(); await s.wait(600);
    // review screen: the count in the top bar
    await pair(s, `24_${w}x${h}_review`, () => {
      const b = document.querySelector('[data-part="next-rejected"]');
      if (!b) return 'no rejected count on screen';
      const shown = b.getBoundingClientRect().width > 0;
      b.innerHTML = '3 rejected <span style="color:#a1a1aa">· 2 left</span>';
      return shown ? 'count rewritten' : 'count is hidden at this width (tooltip only)';
    });
    // the editor on a rejected box that has no edit yet
    await s.page.keyboard.press('e'); await s.wait(2200);
    await pair(s, `24_${w}x${h}_editor_left`, () => {
      const walk = document.querySelector('[data-part="rejected-walk"]');
      walk.insertAdjacentHTML('beforeend', ' <span style="color:#a1a1aa">· 2 left</span>');
      return 'walk: + "· 2 left"';
    });
    // … and on the edited one
    await s.page.keyboard.press('Escape'); await s.wait(1000);
    await s.edit('7a770e');
    await pair(s, `24_${w}x${h}_editor_edited`, () => {
      const walk = document.querySelector('[data-part="rejected-walk"]');
      walk.insertAdjacentHTML('beforeend', ' <span style="color:#a1a1aa">· 2 left</span>');
      const p = document.querySelector('[data-part="verdict"]');
      p.innerHTML = 'The verdict stays <span style="color:#d4d4d8">Rejected</span> · edited, so not counted as left';
      return 'walk + the panel line';
    });
    // the end of the pass: every rejected box has an edit
    await pair(s, `24_${w}x${h}_editor_end`, () => {
      const walk = document.querySelector('[data-part="rejected-walk"]');
      walk.innerHTML = '<span style="color:#fda4af">Rejected</span> 3 / 3 <span style="color:#6ee7b7">· 0 left</span>';
      for (const label of ['Previous rejected box', 'Next rejected box']) { const b = document.querySelector(`button[aria-label="${label}"]`); b.disabled = true; }
      return 'walk: "· 0 left", ‹ › off';
    });
    if (w === 1536) {
      // the alternative: an explicit mark the reviewer sets (a stored field)
      await pair(s, `24_${w}x${h}_editor_explicit`, () => {
        const next = document.querySelector('button[aria-label="Next rejected box"]');
        const b = next.cloneNode(true); b.disabled = false; b.setAttribute('aria-label', 'mock');
        b.innerHTML = '✓ Mark done <kbd style="display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border:1px solid currentColor;border-radius:3px;font-size:10px;font-weight:600;opacity:.7;font-family:monospace">D</kbd>';
        b.style.borderColor = 'rgba(52,211,153,.5)'; b.style.color = '#a7f3d0';
        next.insertAdjacentElement('afterend', b);
        const walk = document.querySelector('[data-part="rejected-walk"]');
        walk.innerHTML = '<span style="color:#fda4af">Rejected</span> 3 / 3 <span style="color:#a1a1aa">· 1 done</span>';
        return 'explicit: "Mark done" + "· 1 done"';
      });
    }
    log(`24 ${w}x${h} errors`, s.errors);
    await s.page.context().close();
  }

  // ---------------------------------------------------------------- #28
  // Practice, answers revealed: the distance to the real label stays on screen while editing.
  if (wants(28)) for (const [w, h] of WINDOWS) {
    const s = await session(w, h);
    await s.practiceBtn().click(); await s.wait(3000);
    await s.page.locator('button', { hasText: /^Reveal answers$/ }).click(); await s.wait(400);
    await s.page.locator('section[aria-label="Details"] ul li button').first().click(); await s.wait(900);
    await s.page.keyboard.press('e'); await s.wait(2200);
    const draw = (AMBER_TAG) => {
      const svg = document.querySelector('svg[aria-label="Top view of the frame"]');
      const root = svg.parentElement; const width = root.getBoundingClientRect().width;
      const name = [...root.querySelectorAll('span')].find((x) => /top view/i.test(x.innerText));
      const top = name.getBoundingClientRect().bottom - root.getBoundingClientRect().top + 6;
      const tag = document.createElement('span');
      tag.setAttribute('data-mock', 'closeness');
      tag.style.cssText = `${AMBER_TAG}top:${top}px;left:8px;color:#d4d4d8;box-shadow:inset 0 0 0 1px rgba(245,158,11,.45);font-variant-numeric:tabular-nums;`;
      const wide = width >= 420;
      tag.innerHTML = `<span style="color:#fcd34d">${wide ? 'To the real label' : 'Real label'}</span> · ${wide ? 'centre ' : ''}1.29 → <b style="color:#6ee7b7">0.42</b> m · ${wide ? 'size ' : ''}0.00 m · ${wide ? 'heading ' : ''}0.0°`;
      root.appendChild(tag);
      const r = tag.getBoundingClientRect(); const rr = root.getBoundingClientRect();
      const compass = root.querySelector('[data-part="compass"]');
      const box = root.querySelector('[data-part="box"]').getBoundingClientRect();
      const hits = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
      return { view: Math.round(width), tag: Math.round(r.width), spare: Math.round(rr.right - r.right), form: wide ? 'long' : 'short', overCompass: compass ? hits(r, compass.getBoundingClientRect()) : false, overBox: hits(r, box) };
    };
    await pair(s, `28_${w}x${h}_focus`, draw, TAG);
    await s.page.evaluate(() => document.querySelectorAll('[data-mock]').forEach((e) => e.remove()));
    await s.page.keyboard.press('v'); await s.wait(2200);
    await pair(s, `28_${w}x${h}_split`, draw, TAG);
    log(`28 ${w}x${h} errors`, s.errors);
    await s.page.context().close();
  }

  // ---------------------------------------------------------------- #25
  // Arrow keys act in the view under the pointer; a side / front view says so while it has them.
  if (wants(25)) for (const [w, h] of WINDOWS) {
    const s = await session(w, h);
    await s.edit('8a26f7'); // the most oblique long box of frame 1: 32.6° to the car
    const draw = (AMBER_TAG) => {
      const out = [];
      for (const kind of ['side', 'front']) {
        const view = document.querySelector(`[data-part="elevation"][data-kind="${kind}"]`);
        const r = view.getBoundingClientRect();
        const size = view.querySelector('[data-part="elevation-size"]');
        const bottom = size ? r.bottom - size.getBoundingClientRect().top + 4 : 8;
        const hint = document.createElement('span');
        hint.setAttribute('data-mock', 'keys');
        const roomy = r.width >= 200;
        hint.style.cssText = `${AMBER_TAG}left:8px;bottom:${bottom}px;color:#bae6fd;box-shadow:inset 0 0 0 1px rgba(56,189,248,.45);`;
        hint.textContent = roomy ? (kind === 'side' ? '← → back / front · ↑ ↓ down / up' : '← → left / right · ↑ ↓ down / up') : '← → · ↑ ↓';
        view.appendChild(hint);
        if (kind === 'side') view.style.boxShadow = 'inset 0 0 0 1px rgba(56,189,248,.6)';
        const h = hint.getBoundingClientRect();
        const others = [...view.querySelectorAll('span')].filter((x) => x !== hint && x.getBoundingClientRect().width > 0);
        const hits = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
        out.push({ kind, view: Math.round(r.width), hint: Math.round(h.width), spare: Math.round(r.right - h.right), overText: others.some((o) => hits(h, o.getBoundingClientRect())) });
      }
      const keys = document.querySelector('[data-part="legend-keys"]');
      return { views: out, topViewLine: keys ? keys.innerText : null };
    };
    await pair(s, `25_${w}x${h}_focus`, draw, TAG);
    await s.page.evaluate(() => { document.querySelectorAll('[data-mock]').forEach((e) => e.remove()); document.querySelectorAll('[data-part="elevation"]').forEach((e) => { e.style.boxShadow = ''; }); });
    await s.page.keyboard.press('v'); await s.wait(2200);
    await pair(s, `25_${w}x${h}_split`, draw, TAG);
    log(`25 ${w}x${h} errors`, s.errors);
    await s.page.context().close();
  }

  // ---------------------------------------------------------------- #26
  // A size field that is hovered / focused lights its edges in every view.
  if (wants(26)) for (const [w, h] of WINDOWS) {
    const s = await session(w, h);
    await s.edit('44ee4e'); // the bicycle rack: 4.74 m wide, 1.34 m long
    const draw = ([field, color]) => {
      document.querySelectorAll('[data-mock]').forEach((e) => e.remove());
      const centre = (name) => { const b = document.querySelector(`svg[aria-label="Top view of the frame"] [data-handle="${name}"]`).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
      const pairs = field === 'width' ? [['front-left', 'front-right'], ['back-left', 'back-right']] : [['front-left', 'back-left'], ['front-right', 'back-right']];
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('data-mock', 'edges');
      svg.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:30;pointer-events:none';
      const line = (a, b, widthPx = 4) => { const l = document.createElementNS('http://www.w3.org/2000/svg', 'line'); l.setAttribute('x1', a[0]); l.setAttribute('y1', a[1]); l.setAttribute('x2', b[0]); l.setAttribute('y2', b[1]); l.setAttribute('stroke', color); l.setAttribute('stroke-width', widthPx); l.setAttribute('stroke-linecap', 'round'); svg.appendChild(l); };
      for (const [a, b] of pairs) line(centre(a), centre(b));
      // the same dimension in the view that shows it across: Length in the side view, Width in the front view
      const view = document.querySelector(`[data-part="elevation"][data-kind="${field === 'width' ? 'front' : 'side'}"]`);
      const box = view.querySelector('[data-part="elevation-box"]').getBoundingClientRect();
      line([box.left, box.top], [box.right, box.top]); line([box.left, box.bottom], [box.right, box.bottom]);
      const size = view.querySelector('[data-part="elevation-size"]');
      if (size) size.style.color = color;
      document.body.appendChild(svg);
      // a label at the middle of the first edge, pushed away from the box
      const [a, b] = pairs[0].map(centre); const boxRect = document.querySelector('svg[aria-label="Top view of the frame"] [data-part="box"]').getBoundingClientRect();
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const c = [boxRect.left + boxRect.width / 2, boxRect.top + boxRect.height / 2];
      const d = Math.hypot(mid[0] - c[0], mid[1] - c[1]) || 1;
      const tag = document.createElement('span'); tag.setAttribute('data-mock', 'edge-name');
      const value = document.querySelector(`input[data-field="${field}"]`).value;
      tag.style.cssText = `position:fixed;z-index:31;pointer-events:none;border-radius:4px;padding:1px 5px;font-size:10px;font-weight:600;line-height:14px;white-space:nowrap;background:rgba(9,9,11,.85);color:${color};transform:translate(-50%,-50%);left:${mid[0] + ((mid[0] - c[0]) / d) * 34}px;top:${mid[1] + ((mid[1] - c[1]) / d) * 22}px`;
      tag.textContent = `${field === 'width' ? 'Width' : 'Length'} ${value} m`;
      document.body.appendChild(tag);
      const t = tag.getBoundingClientRect(); const top = document.querySelector('svg[aria-label="Top view of the frame"]').getBoundingClientRect();
      return { field, edgeNameInsideTopView: t.left >= top.left && t.right <= top.right && t.top >= top.top && t.bottom <= top.bottom };
    };
    for (const field of ['width', 'length']) {
      await s.page.locator(`input[data-field="${field}"]`).focus(); await s.wait(300);
      await pair(s, `26_${w}x${h}_${field}`, draw, [field, AMBER]);
      await s.page.evaluate(() => { document.querySelectorAll('[data-mock]').forEach((e) => e.remove()); document.querySelectorAll('[data-part="elevation-size"]').forEach((e) => { e.style.color = ''; }); });
    }
    await s.page.keyboard.press('Escape'); await s.wait(300);
    await s.page.keyboard.press('v'); await s.wait(2200);
    await s.page.locator('input[data-field="width"]').focus(); await s.wait(300);
    await pair(s, `26_${w}x${h}_width_split`, draw, ['width', AMBER]);
    log(`26 ${w}x${h} errors`, s.errors);
    await s.page.context().close();
  }

  await browser.close();
  console.log(`\nmock-ups → ${path.resolve(OUT)}`);
})().catch((e) => { console.error(e); process.exit(1); });
