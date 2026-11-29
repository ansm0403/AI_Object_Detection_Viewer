// REPRODUCTION, not a check (2026-11-29): the 29 findings chosen for this round
// (HANDOFF chapter 10: text/labels 19, small behaviours 10), looked at again on
// the real app (production build on :3100, a fresh browser) BEFORE anything is
// changed. Prints what the screen says now, one "#n" line per observation.
//   usage: node repro.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, fs, path } = require('../../fix-usage/checks/lib');

const lines = [];
const fact = (n, label, value = '') => {
  const v = typeof value === 'string' ? value : JSON.stringify(value);
  const line = `#${String(n).padStart(2, '0')}  ${label}${v !== '' ? `  →  ${v}` : ''}`;
  lines.push(line);
  console.log(line);
};

const threeInit = () => {
  window.__scenes = [];
  const t = new EventTarget();
  t.addEventListener('observe', (e) => { if (e.detail && e.detail.isScene) window.__scenes.push(e.detail); });
  window.__THREE_DEVTOOLS__ = t;
};

async function session(browser, opts = {}) {
  const s = await open(browser, { init: threeInit, ...opts });
  const { page, wait } = s;
  await s.load();
  const shot = async (name) => { await s.parkMouse(); await page.screenshot({ path: path.join(OUT, `${name}.png`) }); };
  const header = () => s.text('header', 400);
  const details = (n = 900) => s.text(SEL.details, n);
  const list = (n = 300) => s.text(SEL.list, n);
  const setRange = async (v) => {
    await page.evaluate((v) => {
      const el = document.querySelector('input[type="range"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, v);
    await wait(900);
  };
  const filterBar = () => page.evaluate(() => {
    const range = document.querySelector('input[type="range"]');
    let el = range; while (el && !/Reset/.test(el.innerText || '')) el = el.parentElement;
    return el ? el.innerText.replace(/\s+/g, ' ').trim().slice(0, 400) : null;
  });
  const resets = () => page.evaluate(() => [...document.querySelectorAll('button')]
    .filter((b) => /reset/i.test(b.innerText) && b.getBoundingClientRect().width > 0)
    .map((b) => `"${b.innerText.replace(/\s+/g, ' ').trim()}"${b.title ? ` (title: ${b.title})` : ''}${b.disabled ? ' [disabled]' : ''} @x${Math.round(b.getBoundingClientRect().left)},y${Math.round(b.getBoundingClientRect().top)}`));
  const cam = () => page.evaluate(() => {
    const sc = [...window.__scenes].reverse().find((x) => x.__r3f);
    if (!sc) return null;
    const st = sc.__r3f.root.getState();
    const r = (v) => [v.x, v.y, v.z].map((n) => +n.toFixed(2));
    return { pos: r(st.camera.position), target: st.controls ? r(st.controls.target) : null };
  });
  const boxes = () => page.evaluate(() => {
    const sc = [...window.__scenes].reverse().find((x) => x.__r3f);
    if (!sc) return null;
    const out = [];
    sc.traverse((o) => {
      if (o.isLineSegments) { const p = o.position.clone(); o.getWorldPosition(p); out.push([p.x, p.y, p.z].map((n) => n.toFixed(2)).join(',')); }
    });
    return out.sort();
  });
  const photo = () => page.evaluate(() => {
    const sec = document.querySelector('section[aria-label="Camera image"]');
    const svg = sec.querySelector('svg[viewBox]');
    const btn = document.querySelector('button[title^="Full image / zoom"]');
    return { camera: (sec.innerText.match(/CAM_[A-Z_]+/) || [null])[0], viewBox: svg ? svg.getAttribute('viewBox') : null, toggle: btn ? `${btn.getAttribute('aria-label')} · pressed=${btn.getAttribute('aria-pressed')}` : null, text: sec.innerText.replace(/\s+/g, ' ').trim().slice(0, 200) };
  });
  const rowsData = () => page.evaluate(() => [...document.querySelectorAll('section[aria-label="Objects"] li')].map((li) => {
    const id = li.querySelector('span.font-mono');
    return { id: id ? (id.getAttribute('title') || '').slice(0, 6) : null, text: li.innerText.replace(/\s+/g, ' ').trim(), dim: getComputedStyle(li).opacity };
  }));
  return { ...s, shot, header, details, list, setRange, filterBar, resets, cam, boxes, photo, rowsData };
}

const ONLY = (process.env.GROUPS || 'ABCDE');
const safely = async (name, fn) => { if (!ONLY.includes(name)) return; try { await fn(); } catch (e) { fact('!!', `${name} stopped`, String(e).slice(0, 300)); } };

(async () => {
  const browser = await launch();

  // ============================================================ A. Review, real annotations
  await safely('A', async () => {
    const s = await session(browser);
    const { page, wait } = s;
    await s.shot('A01_review');
    // ---- #1 #2
    const progress = () => page.evaluate(() => { const d = [...document.querySelectorAll('header div[title^="Reviewed boxes"]')][0]; return d ? { text: d.innerText.replace(/\s+/g, ' ').trim(), title: d.title } : null; });
    const sceneName = () => page.evaluate(() => (document.querySelector('button[aria-label^="Scene:"]') || {}).innerText);
    fact(1, `scene ${(await sceneName()).replace(/\s+/g, ' ')}: top bar`, await progress());
    fact(2, 'top bar, frame meta', (await s.header()).match(/Frame \d+\/\d+[^R]*/)[0].trim());
    fact(2, 'list title', (await s.list(60)));
    await page.locator('header button', { hasText: /^Export/ }).click(); await wait(400);
    fact(1, 'Export menu', await s.text('[role="menu"]', 500));
    fact(47, 'Export menu (real mode), every line', await page.evaluate(() => [...document.querySelectorAll('[role="menu"] p, [role="menu"] button')].map((e) => e.innerText.replace(/\s+/g, ' ').trim())));
    await s.shot('A02_export_menu');
    await page.keyboard.press('Escape'); await wait(300);
    // ---- #3
    fact(3, 'buttons with "Reset" in Review', await s.resets());
    // ---- #15
    await s.row('ca5b3c').click(); await wait(700);
    const sel0 = await s.selectedId();
    await s.row('ca5b3c').click(); await wait(500);
    const sel1 = await s.selectedId();
    await page.keyboard.press('Escape'); await wait(500);
    const sel2 = await s.selectedId();
    fact(15, 'select ca5b3c → click the same row again → Esc', [sel0 && sel0.slice(0, 6), sel1 && sel1.slice(0, 6), sel2 && sel2.slice(0, 6)]);
    // ---- #18
    const p0 = await s.photo();
    await page.locator('button[title^="Full image / zoom"]').click(); await wait(600);
    const p1 = await s.photo();
    await s.row('6dafc1').click(); await wait(900);
    const p2 = await s.photo();
    fact(18, 'photo with ca5b3c selected', p0);
    fact(18, 'after clicking the FULL/ZOOM toggle', p1);
    fact(18, 'after selecting another box (6dafc1)', p2);
    await s.shot('A03_full_after_select');
    await page.keyboard.press('z'); await wait(600);
    fact(18, 'after Z', await s.photo());
    // ---- #8
    await s.row('ca5b3c').click(); await wait(900);
    const steps = [];
    for (let i = 0; i < 6; i += 1) {
      const ph = await s.photo();
      steps.push(`${ph.camera}: ${ph.text.replace(/^CAM_[A-Z_]+\s*/, '').replace(/FULL ZOOM Z\s*/, '').slice(0, 90)}`);
      if (i === 1) await s.shot('A04_bracket_outside');
      await page.keyboard.press(']'); await wait(900);
    }
    fact(8, 'ca5b3c (seen by FR only), "]" pressed five times', steps);
    // ---- #4
    fact(4, 'buttons inside the 3D view', await page.evaluate(() => [...document.querySelectorAll('section[aria-label="3D view"] button')].map((b) => b.innerText || b.getAttribute('aria-label'))));
    const c0 = await s.cam();
    const box = await page.locator(`${SEL.view3d} canvas`).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 - 60, { steps: 8 }); await page.mouse.up();
    await page.mouse.wheel(0, -600); await wait(2500);
    const c1 = await s.cam();
    await page.locator('button[aria-label="Reset to first frame"]').click(); await wait(2500);
    const c2 = await s.cam();
    fact(4, '3D camera: start → after drag + zoom → after timeline "Reset"', [c0, c1, c2]);
    await s.shot('A05_3d_after_timeline_reset');
    // ---- #17
    await page.keyboard.press('Escape');
    const all = await s.rowsData();
    const before = await s.filterBar();
    await s.setRange(30);
    const at30 = await s.rowsData();
    const shown30 = new Set(at30.filter((r) => r.dim === '1').map((r) => r.id));
    const present30 = new Set(at30.map((r) => r.id));
    fact(17, 'filter bar before / at 30', [before, await s.filterBar()]);
    fact(17, 'rows that READ "30 m" in the unfiltered list', all.filter((r) => /\b30 m\b/.test(r.text)).map((r) => `${r.text} → at ≤30 m: ${present30.has(r.id) ? (shown30.has(r.id) ? 'listed' : 'listed, dimmed') : 'NOT listed'}`));
    fact(17, 'rows listed: all / at ≤ 30 m', [all.length, at30.length]);
    await s.shot('A06_distance_30');
    // ---- #21
    await s.setRange(15);
    const listed = await s.rowsData();
    fact(21, 'distance ≤ 15 m: list', await s.list(200));
    for (let i = 0; i < listed.length + 2; i += 1) {
      const left = await page.evaluate(() => { const t = document.querySelector('span[title^="Unreviewed boxes in this list"]'); return t ? parseInt(t.innerText, 10) : null; });
      if (!left) break;
      if (i === 0) { await s.rows().first().click(); }
      await wait(700);
      await page.keyboard.press('a'); await wait(500);
    }
    await wait(600);
    fact(21, 'after approving every listed box: queue bar', await page.evaluate(() => document.querySelector('span[title^="Unreviewed boxes in this list"]').innerText));
    fact(21, '… review block of the panel', (await s.details(330)));
    fact(21, '… top bar', await progress());
    await s.shot('A07_filtered_done');
    // ---- #23 (review side) / #40
    fact(23, 'review block: key hints', await page.evaluate(() => [...document.querySelectorAll('section[aria-label="Details"] kbd')].map((k) => `${k.innerText}:${(k.parentElement.innerText || '').replace(/\s+/g, ' ').trim()}`)));
    // reject one, open the editor on it
    await s.setRange(90);
    await s.row('ca5b3c').click(); await wait(700); await page.keyboard.press('r'); await wait(500);
    await s.row('ca5b3c').click(); await wait(700);
    // ---- #27: the 3D boxes before the edit / after / in Evaluate
    await s.row('34daad').click(); await wait(700);
    const b0 = await s.boxes();
    const centre0 = (await s.details(900)).match(/3D bbox c \[[^\]]+\]/);
    await page.keyboard.press('e'); await wait(1600);
    fact(23, 'editor: bar', await page.evaluate(() => { const b = document.querySelector('[data-part="rejected-walk"]'); const bar = b ? b.closest('div[class*="flex"]').parentElement : null; return (bar ? bar.innerText : document.body.innerText.slice(0, 0)).replace(/\s+/g, ' ').trim().slice(0, 300); }));
    fact(23, 'editor: N / P buttons', await page.evaluate(() => [...document.querySelectorAll('button[aria-label$="rejected box"]')].map((b) => `${b.getAttribute('aria-label')} · title: ${b.title} · text: ${b.innerText.replace(/\s+/g, ' ').trim()}`)));
    await s.shot('A08_editor');
    for (let i = 0; i < 6; i += 1) { await page.keyboard.press('Shift+ArrowUp'); await wait(120); }
    await wait(1200);
    await page.keyboard.press('Escape'); await wait(1200);
    await s.row('34daad').click(); await wait(800);
    const b1 = await s.boxes();
    const centre1 = (await s.details(900)).match(/3D bbox c \[[^\]]+\]/);
    fact(27, 'Review: selected-box centre before / after the edit', [centre0 && centre0[0], centre1 && centre1[0]]);
    fact(27, 'Review: number of 3D box positions that changed', b0 && b1 ? b1.filter((p) => !b0.includes(p)).length : 'no scene');
    await s.shot('A09_review_edited');
    // ---- #48
    await page.locator('header button', { hasText: /^Export/ }).click(); await wait(400);
    fact(47, 'Export menu after reviews exist', await page.evaluate(() => [...document.querySelectorAll('[role="menu"] p, [role="menu"] button')].map((e) => e.innerText.replace(/\s+/g, ' ').trim())));
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[role="menu"] button', { hasText: /Download JSON/ }).click()]);
    const file = path.join(OUT, download.suggestedFilename());
    await download.saveAs(file);
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    fact(48, 'file name', download.suggestedFilename());
    fact(48, 'inside the file', { exportedAt: json.exportedAt, firstReviewedAt: (json.reviews && json.reviews[0] && (json.reviews[0].reviewedAt || json.reviews[0].updatedAt)) || null, keys: Object.keys(json) });
    fact(48, 'this computer', await page.evaluate(() => ({ now: new Date().toString(), offsetMinutes: new Date().getTimezoneOffset() })));
    fact(47, 'real export: scenes covered', json.scenes ? json.scenes.length || json.scenes : (json.summary ? JSON.stringify(json.summary).slice(0, 200) : null));
    fs.unlinkSync(file);
    // ---- #27 continued: Evaluate
    await s.mode('Evaluate'); await wait(1500);
    const b2 = await s.boxes();
    fact(27, 'Evaluate: 3D box positions equal to BEFORE the edit / to AFTER the edit', b0 && b2 ? [JSON.stringify(b2) === JSON.stringify(b0), JSON.stringify(b2) === JSON.stringify(b1)] : 'no scene');
    await s.row('34daad').click().catch(() => {}); await wait(900);
    fact(27, 'Evaluate with the edited box selected: any word about the edit on screen?', await page.evaluate(() => (document.body.innerText.match(/[^\n]*\bedit(ed|s)?\b[^\n]*/gi) || []).slice(0, 5)));
    fact(27, 'Evaluate: 3D view texts', await s.text(SEL.view3d, 300));
    await s.shot('A10_evaluate_edited_box');
    fact('--', 'page errors (A)', s.errors.slice(0, 3));
    await s.context.close();
  });

  // ============================================================ B. Practice
  await safely('B', async () => {
    const s = await session(browser);
    const { page, wait } = s;
    await s.practiceBtn().click(); await wait(4500);
    await s.rows().first().click(); await wait(800);
    fact(22, 'practice score card', await page.evaluate(() => { const h = [...document.querySelectorAll('h3')].find((x) => /Practice score/i.test(x.innerText)); return h ? [...h.closest('section').querySelectorAll('dl > div, p')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()) : null; }));
    fact(1, 'practice: top bar', await page.evaluate(() => { const d = document.querySelector('header div[title^="Reviewed boxes"]'); return { text: d.innerText.replace(/\s+/g, ' ').trim(), title: d.title }; }));
    await s.shot('B01_practice_score');
    await page.locator('header button', { hasText: /^Export/ }).click(); await wait(400);
    fact(47, 'Export menu (practice mode), every line', await page.evaluate(() => [...document.querySelectorAll('[role="menu"] p, [role="menu"] button')].map((e) => e.innerText.replace(/\s+/g, ' ').trim())));
    await s.shot('B02_practice_export_menu');
    await page.keyboard.press('Escape');
    fact('--', 'page errors (B)', s.errors.slice(0, 3));
    await s.context.close();
  });

  // ============================================================ C. Evaluate
  await safely('C', async () => {
    const s = await session(browser);
    const { page, wait } = s;
    await s.mode('Evaluate'); await wait(1500);
    const headline = () => page.evaluate(() => { const d = [...document.querySelectorAll('header div[title]')].find((x) => /Precision/.test(x.innerText)); return d ? { text: d.innerText.replace(/\s+/g, ' ').trim(), title: d.title } : null; });
    const listHead = () => page.evaluate(() => { const sec = document.querySelector('section[aria-label="Objects"]'); const badge = sec.querySelector('span[title^="Results of the"]'); return { head: sec.innerText.replace(/\s+/g, ' ').trim().slice(0, 60), badge: badge ? `${badge.innerText} (title: ${badge.title})` : null, rows: sec.querySelectorAll('li').length, foot: (sec.innerText.match(/\+ \d+ box[^\n]*/) || [null])[0] }; });
    const chips = () => page.evaluate(() => [...document.querySelectorAll('[aria-label="Outcomes to show"] button')].map((b) => `${b.getAttribute('aria-label')} pressed=${b.getAttribute('aria-pressed')}${b.title ? ` title=${b.title}` : ''}`));
    const frameRow = async () => ((await s.details(900)).match(/Frame \d+ [^A]*?(?= ALL SCENES)/) || [null])[0];
    await s.shot('C01_evaluate');
    fact(12, 'Evaluate: list', await listHead());
    fact(31, 'Evaluate: panel "Frame" row (six photos)', await frameRow());
    fact(31, 'thumbnail row', await s.text(SEL.thumbs, 100));
    fact(32, '3D view legend', await s.text(SEL.view3d, 200));
    fact(32, 'list footnote', (await listHead()).foot);
    fact(37, 'top bar headline', await headline());
    fact(3, 'buttons with "Reset" in Evaluate', await s.resets());
    fact(40, 'Evaluate: any step hint on screen', await page.evaluate(() => (document.body.innerText.match(/[^\n]*to step[^\n]*/g) || [])));
    // ---- #7
    const h0 = await headline(); const l0 = await listHead(); const d0 = (await s.details(600)).match(/PRECISION.*?were found/);
    await page.locator('button[aria-label="person"]').first().click(); await wait(1200);
    const h1 = await headline(); const l1 = await listHead(); const d1 = (await s.details(600)).match(/PRECISION.*?were found/);
    fact(7, 'class chip "person" clicked: headline before / after', [h0 && h0.text, h1 && h1.text]);
    fact(7, '… panel numbers before / after', [d0 && d0[0], d1 && d1[0]]);
    fact(7, '… list before / after', [l0, l1]);
    fact(7, '… class chips now', await page.evaluate(() => [...document.querySelectorAll('button[aria-pressed][aria-label]')].filter((b) => /^(car|person|bicycle|truck|bus|motorcycle)$/.test(b.getAttribute('aria-label'))).map((b) => `${b.getAttribute('aria-label')}=${b.getAttribute('aria-pressed')}`)));
    await s.shot('C02_class_chip');
    await page.locator('button', { hasText: /^Reset$/ }).first().click(); await wait(900);
    // ---- #30
    const k0 = await chips();
    await page.locator('[aria-label="Outcomes to show"] button').nth(0).click(); await wait(700);
    const k1 = await chips(); const lk1 = await listHead();
    await s.shot('C03_outcome_chip');
    await page.locator('[aria-label="Outcomes to show"] button').nth(1).click(); await wait(700);
    const k2 = await chips();
    await page.locator('[aria-label="Outcomes to show"] button').nth(1).click(); await wait(500);
    await page.locator('[aria-label="Outcomes to show"] button').nth(0).click(); await wait(700);
    const k3 = await chips();
    fact(30, 'outcome chips: start', k0);
    fact(30, '… first chip clicked', [k1, lk1.rows]);
    fact(30, '… second chip clicked too', k2);
    fact(30, '… both clicked again', k3);
    // ---- #33
    const scoreLabel = () => page.evaluate(() => document.querySelector('input[type="range"]').closest('label').innerText.replace(/\s+/g, ' ').trim());
    const conditions = () => page.evaluate(() => { const p = document.querySelector('p[aria-label="Conditions"]'); return p ? p.innerText.replace(/\s+/g, ' ').trim() : null; });
    await s.setRange(0.05); const a05 = [await scoreLabel(), await conditions(), (await listHead()).rows, (await headline()).text];
    await s.setRange(0); const a00 = [await scoreLabel(), await conditions(), (await listHead()).rows, (await headline()).text];
    fact(33, 'slider at 0.05: label / conditions / rows / headline', a05);
    fact(33, 'slider at 0.00: label / conditions / rows / headline', a00);
    fact(33, 'slider attributes', await page.evaluate(() => { const el = document.querySelector('input[type="range"]'); return { min: el.min, max: el.max, step: el.step }; }));
    await s.shot('C04_min_score_zero');
    await page.locator('button', { hasText: /^Reset$/ }).first().click(); await wait(900);
    // ---- #34
    const found = [];
    for (const camName of ['CAM_FRONT_RIGHT', 'CAM_BACK_RIGHT', 'CAM_FRONT']) {
      await page.locator(`${SEL.thumbs} button[aria-label^="${camName}"]`).first().click(); await wait(900);
      const n = await s.rows().count();
      for (let i = 0; i < n && found.length < 3; i += 1) {
        await s.rows().nth(i).click(); await wait(350);
        const t = await s.details(400);
        if (/other camera/i.test(t)) { found.push(`${camName} row ${i + 1}: ${t.slice(0, 260)}`); if (found.length === 1) await s.shot('C05_other_camera'); }
      }
    }
    fact(34, 'rows whose panel text names another camera', found);
    // ---- #37
    await page.keyboard.press('Escape');
    await page.locator('header button', { hasText: /^Report$/ }).click(); await wait(1500);
    fact(37, 'report open: header headline', await headline());
    fact(37, 'report: first lines', await s.text('[role="dialog"]', 520));
    fact(37, 'every "Precision NN%" visible at once', await page.evaluate(() => (document.body.innerText.match(/Precision[^\n]{0,12}\d+(\.\d+)?%/gi) || [])));
    await s.shot('C06_report');
    fact(38, '(not in scope, seen in passing) controls inside the report', await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button, [role="dialog"] input')].map((b) => b.innerText || b.getAttribute('aria-label') || b.type).slice(0, 8)));
    await page.keyboard.press('Escape'); await wait(500);
    fact('--', 'page errors (C)', s.errors.slice(0, 3));
    await s.context.close();
  });

  // ============================================================ D. Explore
  await safely('D', async () => {
    const s = await session(browser);
    const { page, wait } = s;
    await s.mode('Explore'); await wait(1500);
    const bar = () => page.evaluate(() => { const t = [...document.querySelectorAll('span')].find((x) => /^Find frames where$/i.test(x.innerText.trim())); const b = t.parentElement; return { conditions: b.children[1].innerText.replace(/\s+/g, ' ').trim(), presets: [...b.querySelectorAll('button[aria-pressed]')].map((p) => `${p.innerText}=${p.getAttribute('aria-pressed')}`).join(' '), right: b.lastElementChild.previousElementSibling ? '' : '' }; });
    const editorState = () => page.evaluate(() => { const d = document.querySelector('[role="dialog"][aria-label="Add a condition"]'); if (!d) return null; const sel = d.querySelector('select'); return { kind: sel.options[sel.selectedIndex].text, fields: [...d.querySelectorAll('label')].map((l) => l.innerText.split('\n')[0].trim()), note: d.querySelector('p').innerText }; });
    fact(12, 'Explore: list head', await s.list(90));
    fact(40, 'Explore: step hint', await page.evaluate(() => (document.body.innerText.match(/[^\n]*to step[^\n]*/g) || [])));
    fact(3, 'buttons with "Reset" in Explore', await s.resets());
    await s.shot('D01_explore');
    // ---- #41 / #9
    await page.locator('button', { hasText: /^\+ condition$/ }).click(); await wait(500);
    fact(41, 'editor, first time', await editorState());
    await page.locator('[role="dialog"] select').first().selectOption({ label: 'Scene is a night scene' }); await wait(300);
    await page.locator('[role="dialog"] button', { hasText: /^Add$/ }).click(); await wait(900);
    fact(9, 'after adding "night" by hand', await bar());
    await page.locator('button', { hasText: /^\+ condition$/ }).click(); await wait(500);
    fact(41, 'editor, opened again', await editorState());
    await s.shot('D02_editor_remembers');
    await page.keyboard.press('Escape'); await wait(300);
    await page.locator('button[aria-pressed]', { hasText: /^Crowded$/ }).click(); await wait(900);
    fact(9, 'then preset "Crowded" clicked', await bar());
    await s.shot('D03_preset_replaced');
    await page.locator('button[aria-pressed]', { hasText: /^Crowded$/ }).click(); await wait(900);
    fact(9, 'then "Crowded" clicked again', await bar());
    fact(9, 'preset titles', await page.evaluate(() => [...document.querySelectorAll('button[aria-pressed][title]')].filter((b) => /Crowded|LiDAR|Night|missed|Unlabelled/.test(b.innerText)).map((b) => `${b.innerText}: ${b.title}`)));
    // ---- #43
    await page.locator('button[aria-pressed]', { hasText: /^Model missed/ }).click(); await wait(2500);
    fact(43, 'bar with the model preset', await bar());
    fact(43, 'panel: This frame + footnote', await s.details(1200));
    fact(43, 'first result rows', await s.list(260));
    fact(43, 'value title of the first row', await page.evaluate(() => { const v = document.querySelector('section[aria-label="Objects"] li span.text-amber-300'); return v ? `${v.innerText} (title: ${v.title})` : null; }));
    await s.shot('D04_model_condition');
    await page.locator('section[aria-label="Objects"] li button').first().click(); await wait(2500);
    fact(43, 'first hit opened: panel', (await s.details(500)));
    await s.mode('Evaluate'); await wait(2000);
    fact(43, 'same frame in Evaluate: panel Frame row', ((await s.details(900)).match(/Frame \d+ [^A]*?(?= ALL SCENES)/) || [null])[0]);
    fact('--', 'page errors (D)', s.errors.slice(0, 3));
    await s.context.close();
  });

  // ============================================================ E. Sample check
  await safely('E', async () => {
    const s = await session(browser);
    const { page, wait } = s;
    await s.mode('Evaluate'); await wait(1500);
    const sceneName = () => page.evaluate(() => (document.querySelector('button[aria-label^="Scene:"]') || {}).innerText.replace(/\s+/g, ' '));
    const sceneBefore = await sceneName();
    await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
    fact(36, 'sample check: verdict block', await page.evaluate(() => { const g = document.querySelector('[aria-label="Verdict"]'); return { question: g.previousElementSibling ? g.previousElementSibling.innerText.replace(/\s+/g, ' ').trim() : null, buttons: [...g.querySelectorAll('button')].map((b) => `${b.innerText.replace(/\s+/g, ' ').trim()} (title: ${b.title})`) }; }));
    fact(40, 'sample check: step hint', await page.evaluate(() => (document.body.innerText.match(/[^\n]*to step[^\n]*/g) || [])));
    await s.shot('E01_sample');
    for (const k of ['a', 'a', 'r']) { await wait(900); await page.keyboard.press(k); await wait(700); }
    const est = () => page.evaluate(() => { const sec = document.querySelector('section[aria-label="Details"]'); const m = sec.innerText.replace(/\s+/g, ' ').match(/ESTIMATE SO FAR.{0,260}/i); const head = document.querySelector('section[aria-label="Objects"]').innerText.replace(/\s+/g, ' ').slice(0, 70); return { panel: m ? m[0] : null, list: head }; });
    const e100 = await est();
    await page.locator('[aria-label="Sample size"] button', { hasText: /^200$/ }).click(); await wait(1500);
    const e200 = await est();
    await s.shot('E02_sample_200');
    fact(39, 'size 100 after 3 verdicts', e100);
    fact(39, 'size 200', e200);
    fact(39, 'size buttons', await page.evaluate(() => [...document.querySelectorAll('[aria-label="Sample size"] button')].map((b) => `${b.innerText} pressed=${b.getAttribute('aria-pressed')} (title: ${b.title})`)));
    await page.locator('[aria-label="Sample size"] button', { hasText: /^100$/ }).click(); await wait(1200);
    // ---- #10
    const inSample = () => page.evaluate(() => !!document.querySelector('[aria-label="Sample size"]'));
    await page.keyboard.press('Escape'); await wait(800);
    const afterEsc = await inSample();
    const sceneIn = await sceneName();
    await page.locator('button', { hasText: /^Exit sample check$/ }).click(); await wait(2500);
    fact(10, 'Esc inside the sample check: still in it?', afterEsc);
    fact(10, 'scene before entering / on the last sample / after "Exit sample check"', [sceneBefore, sceneIn, await sceneName()]);
    fact(10, 'after exit: header', await s.header());
    await s.shot('E03_after_exit');
    fact('--', 'page errors (E)', s.errors.slice(0, 3));
    await s.context.close();
  });

  fs.writeFileSync(path.join(OUT, `repro_${ONLY}.txt`), `repro · production build · 1536x700 · ${new Date().toISOString()}\n\n${lines.join('\n')}\n`);
  await browser.close();
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
