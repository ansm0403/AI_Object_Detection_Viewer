// MOCKUPS, not checks (2026-11-29): what the wording / display changes of this
// round could look like, drawn onto the real app (production build on :3100)
// before any source file is touched. Every "mock" shot is the running app with
// text nodes replaced or small elements added by script; "now" is the app as is.
// Three widths, to see whether a line wraps or a word is cut.
//   usage: node mock.js <repoRoot> <outDir> [screens, e.g. S1,S4]
const { SEL, launch, open, OUT, REPO, fs, path } = require('../../fix-usage/checks/lib');
const WANT = (process.argv[4] || 'S1,S2,S3,S4,S5,S7,S8').split(',');
const WIDTHS = [[1536, 700], [1280, 720], [1024, 768]];
const log = [];
const say = (...a) => { const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); log.push(line); console.log(line); };

const HELPERS = `window.__m = {
  miss: [],
  text(re, to, root) {
    const w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) { if (re.test(n.nodeValue)) { n.nodeValue = n.nodeValue.replace(re, to); return true; } }
    this.miss.push(String(re)); return false;
  },
  find(sel, re, root) { const el = [...(root || document).querySelectorAll(sel)].find((e) => re.test((e.innerText || '').trim())); if (!el) this.miss.push(sel + ' ' + re); return el || null; },
  kbd(t) { return '<kbd style="display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:3px;border:1px solid currentColor;font-family:ui-monospace,monospace;font-size:10px;font-weight:600;line-height:1;opacity:.7;margin-left:6px">' + t + '</kbd>'; },
};`;

async function start(browser, width, height) {
  const s = await open(browser, { width, height });
  await s.load();
  const { page, wait } = s;
  const shot = async (name) => { await s.parkMouse(); await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 86 }); say('SHOT', name); };
  const mock = async (fn, arg) => { await page.evaluate(HELPERS); const miss = await page.evaluate(fn, arg); if (miss && miss.length) say('  NOT APPLIED', miss); await wait(250); };
  /** One line (no wrap) and nothing cut, in the bars that must stay on one line. */
  const measure = async (label) => {
    const m = await page.evaluate(() => {
      const header = document.querySelector('header');
      const tops = [...header.querySelectorAll(':scope > div > *')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2));
      const groups = [...header.children].map((c) => c.getBoundingClientRect());
      const spare = groups.length === 2 ? Math.round(groups[1].left - groups[0].right) : null;
      const bar = header.parentElement.nextElementSibling;
      const cut = (root) => (root ? [...root.querySelectorAll('span, button, p, h2, h3, label, li, dt, dd')].filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).overflowX !== 'auto').map((el) => (el.innerText || '').replace(/\s+/g, ' ').slice(0, 40)) : []);
      const list = document.querySelector('section[aria-label="Objects"]');
      const listHead = list ? list.querySelector('div') : null;
      return {
        headerHeight: Math.round(header.getBoundingClientRect().height),
        headerLines: new Set(tops.map((t) => Math.round(t / 6))).size,
        spareBetweenHeaderHalves: spare,
        pageScrollsSideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        cutInHeader: cut(header), cutInFilterBar: cut(bar).slice(0, 6), cutInListHead: cut(listHead).slice(0, 6),
        cutInPanelHead: cut(document.querySelector('section[aria-label="Details"]')).slice(0, 6),
      };
    });
    say(' MEASURE', label, m);
  };
  return { ...s, shot, mock, measure };
}

// ---------------------------------------------------------------- the edits
const mockReview = () => {
  const m = window.__m; const header = document.querySelector('header');
  m.text(/detections/, 'boxes', header);
  const prog = header.querySelector('div[title^="Reviewed boxes"]');
  if (prog) { prog.firstElementChild.insertAdjacentHTML('beforeend', '<span style="color:#71717a"> · this scene</span>'); } else m.miss.push('progress');
  const reset = m.find('button', /^Reset$/); if (reset) { reset.textContent = 'Reset filters'; reset.style.whiteSpace = 'nowrap'; }
  const tl = document.querySelector('button[aria-label="Reset to first frame"]'); if (tl) m.text(/Reset/, 'First frame', tl);
  // #4: a way back to the first view, inside the 3D view
  const cap = m.find('section[aria-label="3D view"] span, section[aria-label="3D view"] div', /^LIDAR/);
  if (cap) {
    const host = cap.offsetParent || cap.parentElement;
    host.insertAdjacentHTML('beforeend', '<button type="button" style="position:absolute;top:8px;right:8px;z-index:10;display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 9px;border-radius:6px;font-size:11px;color:#d4d4d8;background:rgba(24,24,27,.85);box-shadow:inset 0 0 0 1px #3f3f46">↺ Reset view</button>');
  }
  // #8: the note that says where the box IS becomes the way to get there
  const note = m.find('section[aria-label="Camera image"] span', /^Selected box is outside/);
  if (note) note.innerHTML = note.innerText.replace(/seen by (.+)$/, (all, cams) => 'seen by ' + cams.split(', ').map((c) => '<span style="text-decoration:underline;text-underline-offset:2px;font-weight:600;cursor:pointer">' + c + '</span>').join(', ') + ' <span style="opacity:.75">← click</span>');
  return m.miss;
};
const mockDistances = (map) => {
  const m = window.__m;
  for (const li of document.querySelectorAll('section[aria-label="Objects"] li')) {
    const id = li.querySelector('span.font-mono'); const key = id ? (id.getAttribute('title') || '').slice(0, 6) : null;
    const span = [...li.querySelectorAll('span')].find((x) => /^\d+ m$/.test(x.innerText.trim()));
    if (span && key && map[key] !== undefined) { span.textContent = map[key].toFixed(1) + ' m'; span.style.width = 'auto'; span.style.minWidth = '44px'; }
  }
  return m.miss;
};
const mockQueueDone = (hidden) => {
  const m = window.__m;
  const q = document.querySelector('span[title^="Unreviewed boxes in this list"]');
  if (q) q.innerHTML = q.innerText + ' <span style="color:#fcd34d">· ' + hidden + ' hidden</span>'; else m.miss.push('queue');
  m.text(/No unreviewed boxes left in this list/, 'List done · ' + hidden + ' hidden by filters');
  const head = document.querySelector('header div[title^="Reviewed boxes"]');
  if (head) head.firstElementChild.insertAdjacentHTML('beforeend', '<span style="color:#71717a"> · this scene</span>');
  m.text(/detections/, 'boxes', document.querySelector('header'));
  const reset = m.find('button', /^Reset$/); if (reset) { reset.textContent = 'Reset filters'; reset.style.whiteSpace = 'nowrap'; }
  return m.miss;
};
const mockPractice = () => {
  const m = window.__m;
  const h = m.find('h3', /^Practice score$/i); if (!h) return m.miss;
  const sec = h.closest('section'); const dl = sec.querySelector('dl'); const p = sec.querySelector('dl + p');
  const lab = (t) => '<span style="flex:none;width:72px;font-size:11px;color:#a1a1aa">' + t + '</span>';
  dl.insertAdjacentHTML('afterbegin', lab('This frame'));
  const found = (p.innerText.match(/all frames (.*)$/) || [0, ''])[1].replace(/ found/, '');
  p.style.cssText = 'display:flex;align-items:baseline;column-gap:16px;margin-top:2px;font-size:12px;color:#a1a1aa';
  p.innerHTML = lab('All frames') + '<span>Found <b style="color:#f4f4f5;font-weight:600">' + found + '</b></span>';
  return m.miss;
};
const mockExportMenu = (kind) => {
  const m = window.__m; const menu = document.querySelector('[role="menu"]'); if (!menu) return ['menu'];
  const json = m.find('button', /Download JSON/, menu); const csv = m.find('button', /Download CSV/, menu);
  const scope = kind === 'practice' ? 'this scene only' : 'all 10 scenes';
  if (json) m.text(/for tools/, scope + ' · for tools', json);
  if (csv) m.text(/for spreadsheets/, scope + ' · for spreadsheets', csv);
  if (kind === 'practice') m.text(/in all scenes/, 'in this scene (practice)', menu);
  return m.miss;
};
const mockEvaluate = (o) => {
  const m = window.__m; const header = document.querySelector('header');
  m.text(/detections/, 'boxes', header);
  const hl = [...header.querySelectorAll('div[title]')].find((d) => /Precision/.test(d.innerText));
  if (hl) { const first = [...hl.children].find((c) => /Precision/.test(c.innerText)); first.insertAdjacentHTML('beforebegin', '<span style="color:#d4d4d8">This scene</span>'); } else m.miss.push('headline');
  const reset = m.find('button', /^Reset$/); if (reset) { reset.textContent = 'Reset filters'; reset.style.whiteSpace = 'nowrap'; }
  const details = document.querySelector('section[aria-label="Details"]');
  const scene = m.find('p', /^This scene/, details);
  if (scene) scene.insertAdjacentHTML('beforeend', o.classFilter ? ' <span style="color:#fcd34d">· all classes — not filtered</span>' : ' <span>· all classes</span>');
  const list = document.querySelector('section[aria-label="Objects"]');
  const badge = list.querySelector('span[title^="Results of the"]');
  if (badge) { badge.textContent = badge.textContent + ' photo'; if (innerWidth < 1400) m.text(/distance · score/, '', badge.parentElement); }
  const show = list.querySelector('[aria-label="Outcomes to show"]');
  if (show) m.text(/Show/, 'Show only', show);
  const foot = [...list.querySelectorAll('p')].find((x) => /boxe?s? not in this photo/.test(x.innerText));
  if (foot) { foot.style.display = 'flex'; foot.style.justifyContent = 'space-between'; foot.insertAdjacentHTML('beforeend', '<span style="white-space:nowrap">J / K to step</span>'); } else m.miss.push('list foot');
  const view = document.querySelector('section[aria-label="3D view"]');
  m.text(/not evaluated/, 'not scored · select a box for why', view);
  if (o.edits) {
    const leg = m.find('span', /^found by a camera$/, view); const row = leg ? leg.parentElement : null;
    const a = row ? row.getBoundingClientRect() : null; const b = view.getBoundingClientRect();
    if (getComputedStyle(view).position === 'static') view.style.position = 'relative';
    if (row) view.insertAdjacentHTML('beforeend', '<span style="position:absolute;z-index:10;left:' + (a.left - b.left) + 'px;top:' + (a.bottom - b.top + 6) + 'px;display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:6px;font-size:11px;color:#fcd34d;background:rgba(24,24,27,.9);box-shadow:inset 0 0 0 1px rgba(245,158,11,.4);white-space:nowrap">original labels · your ' + o.edits + ' box edit' + (o.edits === 1 ? ' is' : 's are') + ' not applied here</span>');
  }
  return m.miss;
};
const mockOtherCamera = () => {
  const m = window.__m; const details = document.querySelector('section[aria-label="Details"]');
  const p = [...details.querySelectorAll('p')].find((x) => /other cameras?:/.test(x.innerText));
  if (!p) return ['other camera line'];
  const [reason, other] = p.innerText.split(/ — (?=other camera)/);
  // Same line, no extra height (the panel shows few lines at 1536×700): the part
  // about the other photo is set apart by colour and says what it compares.
  p.textContent = reason + ' '; p.removeAttribute('title');
  p.insertAdjacentHTML('beforeend', '<span style="color:#fcd34d;white-space:nowrap">· same object in ' + other.replace(/^other camera(s?): /, '').replace(/^(\S+) (.+)$/, '$1: $2') + '</span>');
  return m.miss;
};
const mockExplore = () => {
  const m = window.__m; const header = document.querySelector('header');
  m.text(/detections/, 'boxes', header);
  const list = document.querySelector('section[aria-label="Objects"]');
  m.text(/^Results$/, 'Matches', list);
  m.text(/K \/ J to step/, 'J / K to step', list);
  const reset = m.find('button', /^Reset$/); if (reset) { reset.textContent = 'Clear search'; reset.style.whiteSpace = 'nowrap'; }
  const details = document.querySelector('section[aria-label="Details"]');
  m.text(/^(\d+) model missed$/, '$1 labels missed, added over the 6 photos', details);
  const tl = document.querySelector('button[aria-label="Reset to first frame"]'); if (tl) m.text(/Reset/, 'First frame', tl);
  return m.miss;
};
const mockSample = () => {
  const m = window.__m; const details = document.querySelector('section[aria-label="Details"]');
  m.text(/judged — not final/, 'judged · first 100 done', details);
  const exit = m.find('button', /^Exit sample check$/); if (exit) exit.insertAdjacentHTML('beforeend', m.kbd('Esc'));
  m.text(/detections/, 'boxes', document.querySelector('header'));
  return m.miss;
};

// ---------------------------------------------------------------- the screens
(async () => {
  const browser = await launch();
  const each = async (name, fn) => {
    if (!WANT.includes(name)) return;
    for (const [w, h] of WIDTHS) {
      try { const s = await start(browser, w, h); await fn(s, `${name}_${w}`, w); if (s.errors.length) say('  page errors', s.errors.slice(0, 2)); await s.context.close(); } catch (e) { say('SCREEN FAILED', name, w, String(e).slice(0, 240)); }
    }
  };

  // S1 — Review: top bar, filter bar, timeline, list distances, 3D reset, the "outside this camera" note
  await each('S1', async (s, tag, w) => {
    const { page, wait } = s;
    const map = {};
    if (w === 1536) {
      const n = Math.min(await s.rows().count(), 16);
      for (let i = 0; i < n; i += 1) {
        await s.rows().nth(i).click(); await wait(260);
        const c = await page.evaluate(() => { const t = document.querySelector('section[aria-label="Details"]').innerText.match(/3D bbox\s*c \[([^\]]+)\]/); const id = document.querySelector('section[aria-label="Objects"] li[data-selected="true"] span.font-mono'); return t && id ? [id.getAttribute('title').slice(0, 6), t[1].split(',').map(Number)] : null; });
        if (c) map[c[0]] = Math.hypot(...c[1]);
      }
      say('  distances (first rows, from the panel\'s box centre)', Object.fromEntries(Object.entries(map).map(([k, v]) => [k, +v.toFixed(2)])));
    }
    await s.row('ca5b3c').click(); await wait(800);
    await page.keyboard.press(']'); await wait(1000);
    await s.shot(`${tag}_now`); await s.measure(`${tag} now`);
    await s.mock(mockReview); if (w === 1536) await s.mock(mockDistances, map);
    await s.shot(`${tag}_mock`); await s.measure(`${tag} mock`);
  });

  // S2 — Review with a distance filter, every LISTED box reviewed
  await each('S2', async (s, tag, w) => {
    if (w !== 1536) return;
    const { page, wait } = s;
    await page.evaluate(() => { const el = document.querySelector('input[type="range"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '15'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await wait(900);
    const ids = await page.evaluate(() => [...document.querySelectorAll('section[aria-label="Objects"] li')].filter((li) => getComputedStyle(li).opacity === '1').map((li) => li.querySelector('span.font-mono').getAttribute('title').slice(0, 6)));
    say('  listed at ≤ 15 m', ids);
    for (const id of ids) { await s.row(id).click(); await wait(700); await page.keyboard.press('a'); await wait(500); }
    await wait(700);
    const now = await page.evaluate(() => ({ queue: document.querySelector('span[title^="Unreviewed boxes in this list"]').innerText, queueTitle: document.querySelector('span[title^="Unreviewed boxes in this list"]').title, review: document.querySelector('section[aria-label="Details"]').innerText.replace(/\s+/g, ' ').slice(0, 260), top: document.querySelector('header div[title^="Reviewed boxes"]').innerText.replace(/\s+/g, ' '), visible: (document.body.innerText.match(/\d+\/\d+ visible/) || [null])[0] }));
    say('  #21 now', now);
    await s.shot(`${tag}_now`);
    await s.mock(mockQueueDone, 40 - ids.length);
    await s.shot(`${tag}_mock`);
  });

  // S3 — Practice: the score card, the Export menu (practice and real)
  await each('S3', async (s, tag, w) => {
    if (w !== 1536) return;
    const { page, wait } = s;
    const menuLines = () => page.evaluate(() => [...document.querySelectorAll('[role="menu"] p, [role="menu"] button')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    const exportJson = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[role="menu"] button', { hasText: /Download JSON/ }).click()]); const f = path.join(OUT, d.suggestedFilename()); await d.saveAs(f); const j = JSON.parse(fs.readFileSync(f, 'utf8')); fs.unlinkSync(f); return { name: d.suggestedFilename(), practice: j.practice, scenes: Array.isArray(j.scenes) ? j.scenes.map((x) => x.name || x) : j.scenes, reviews: (j.reviews || []).length }; };
    // real: one verdict in two scenes
    await s.rows().first().click(); await wait(700); await page.keyboard.press('a'); await wait(600);
    await s.scene('scene-1077'); await s.rows().first().click(); await wait(700); await page.keyboard.press('a'); await wait(600);
    await page.locator('header button', { hasText: /^Export/ }).click(); await wait(400);
    say('  #47 real menu', await menuLines());
    await s.shot(`${tag}_real_menu_now`);
    await s.mock(mockExportMenu, 'real'); await s.shot(`${tag}_real_menu_mock`);
    say('  #47 real file', await exportJson());
    await page.keyboard.press('Escape'); await wait(300);
    // practice
    await s.practiceBtn().click(); await wait(4500);
    await s.rows().first().click(); await wait(700); await page.keyboard.press('r'); await wait(600);
    await s.rows().nth(1).click(); await wait(700);
    await s.shot(`${tag}_practice_card_now`);
    await s.mock(mockPractice); await s.shot(`${tag}_practice_card_mock`);
    await page.locator('header button', { hasText: /^Export/ }).click(); await wait(400);
    say('  #47 practice menu', await menuLines());
    await s.shot(`${tag}_practice_menu_now`);
    await s.mock(mockExportMenu, 'practice'); await s.shot(`${tag}_practice_menu_mock`);
    say('  #47 practice file', await exportJson());
  });

  // S4 — Evaluate: headline, list head, legend, the edited box that is drawn as shipped
  await each('S4', async (s, tag, w) => {
    const { page, wait } = s;
    await s.row('34daad').click(); await wait(700);
    await page.keyboard.press('e'); await wait(1500);
    for (let i = 0; i < 6; i += 1) { await page.keyboard.press('Shift+ArrowUp'); await wait(120); }
    await wait(1100); await page.keyboard.press('Escape'); await wait(1100);
    await s.mode('Evaluate'); await wait(1500);
    await page.locator('button[aria-label="person"]').first().click(); await wait(1000);
    await s.shot(`${tag}_now`); await s.measure(`${tag} now`);
    await s.mock(mockEvaluate, { classFilter: true, edits: 1 });
    await s.shot(`${tag}_mock`); await s.measure(`${tag} mock`);
  });

  // S5 — Evaluate: the same object, another verdict in another photo
  await each('S5', async (s, tag, w) => {
    if (w !== 1536) return;
    const { page, wait } = s;
    await s.mode('Evaluate'); await wait(1500);
    await page.locator(`${SEL.thumbs} button[aria-label^="CAM_FRONT_RIGHT"]`).first().click(); await wait(900);
    await s.rows().first().click(); await wait(700);
    await s.shot(`${tag}_now`);
    await s.mock(mockOtherCamera); await s.shot(`${tag}_mock`);
    // #33, for the record: the slider at its lowest
    await page.evaluate(() => { const el = document.querySelector('input[type="range"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '0'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await wait(1200); await s.shot(`${tag}_minscore_now`);
  });

  // S7 — Explore: the list title, Reset, presets, the model condition's value
  await each('S7', async (s, tag, w) => {
    const { page, wait } = s;
    await s.mode('Explore'); await wait(1500);
    await page.locator('button[aria-pressed]', { hasText: /^Model missed/ }).click(); await wait(2500);
    await s.shot(`${tag}_now`); await s.measure(`${tag} now`);
    await s.mock(mockExplore);
    await s.shot(`${tag}_mock`); await s.measure(`${tag} mock`);
  });

  // S8 — Sample check: a finished sample of 100 read as half of 200; leaving
  await each('S8', async (s, tag, w) => {
    if (w === 1280) return;
    const { page, wait } = s;
    const judged = path.join(REPO, 'docs/evaluation/false-alarm-sample_20261127-1018.json');
    const before = fs.readFileSync(judged);
    await s.mode('Evaluate'); await wait(1500);
    await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
    await s.chooseFile(judged);
    await s.dialogButton('Import').click(); await wait(900);
    await s.dialogButton('Close').click(); await wait(600);
    say('  the judged file was only read', Buffer.compare(before, fs.readFileSync(judged)) === 0);
    await page.locator('[aria-label="Sample size"] button', { hasText: /^200$/ }).click(); await wait(1500);
    say('  #39 now', await page.evaluate(() => (document.querySelector('section[aria-label="Details"]').innerText.replace(/\s+/g, ' ').match(/ESTIMATE SO FAR.{0,120}/i) || [null])[0]));
    await s.shot(`${tag}_now`); await s.measure(`${tag} now`);
    await s.mock(mockSample);
    await s.shot(`${tag}_mock`); await s.measure(`${tag} mock`);
  });

  fs.appendFileSync(path.join(OUT, 'mock_log.txt'), `\n---- ${new Date().toISOString()} · ${WANT.join(',')}\n${log.join('\n')}\n`);
  await browser.close();
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
