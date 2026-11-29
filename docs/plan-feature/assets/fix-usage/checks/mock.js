// MOCKUPS, not checks (2026-11-29): what #45, #44 and #35/#46 could look like,
// drawn onto the real app (production build on :3100) before any of it is built.
// Elements are cloned from the app's own DOM or added with inline styles; no
// source file is touched. "now_*" shots are the app as it is.
//   usage: node mock.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, fs, path } = require('./lib');

(async () => {
  const browser = await launch();
  const s = await open(browser);
  const { page, wait } = s;
  await s.load();
  const shot = async (name) => { await s.parkMouse(); await page.screenshot({ path: path.join(OUT, `${name}.png`) }); console.log('SHOT', name); };

  // ---- a state worth looking at: 4 verdicts + 1 edit in scene-0916, 1 verdict in scene-1077
  const verdict = async (prefix, key) => { await s.row(prefix).click(); await wait(600); await page.keyboard.press(key); await wait(500); };
  await verdict('34daad', 'a');
  await verdict('ca5b3c', 'r'); await page.keyboard.press('2'); await wait(300);
  await verdict('6dafc1', 'u');
  await verdict('4591a9', 'a');
  await s.row('e2878e').click(); await wait(600); await page.keyboard.press('e'); await wait(1200);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await wait(1400);
  await page.keyboard.press('Escape'); await wait(900);
  await s.scene('scene-1077');
  await s.rows().first().click(); await wait(600); await page.keyboard.press('a'); await wait(600);
  await s.rows().nth(1).click(); await wait(600);

  const menuBtn = page.locator('header button', { hasText: /^Export/ });

  // ================================================================ #45 + #44: the Export menu
  await menuBtn.click(); await wait(400);
  await shot('01_now_menu');
  const menuHtml = await page.evaluate(() => document.querySelector('[role="menu"]').outerHTML);

  // proposal, not armed
  const propose = () => page.evaluate(() => {
    const menu = document.querySelector('[role="menu"]');
    menu.style.width = '300px';
    const items = [...menu.querySelectorAll('button')];
    const csv = items.find((b) => /Download CSV/.test(b.innerText));
    const reset = items.find((b) => /Reset reviews|Click again/.test(b.innerText));
    // #44: a third file item, in its own group
    const divider = menu.querySelector('div.border-t').cloneNode(true);
    const imp = csv.cloneNode(true);
    imp.disabled = false;
    imp.childNodes[0].textContent = 'Import JSON…';
    imp.querySelector('span').textContent = 'a file exported here';
    csv.after(divider, imp);
    // #45: the name says what it does and how far it reaches
    if (/Reset reviews/.test(reset.innerText)) {
      reset.querySelector('span').textContent = 'Delete all reviews…';
      const scope = document.createElement('span');
      scope.textContent = 'all scenes';
      scope.style.cssText = 'font-size:10px;color:rgb(253 164 175 / 0.7);white-space:nowrap';
      reset.appendChild(scope);
    }
  });
  await propose();
  await shot('02_mock_menu');

  // now, armed
  await page.keyboard.press('Escape'); await wait(300);
  await menuBtn.click(); await wait(300);
  await page.locator('[role="menu"] button', { hasText: /Reset reviews/ }).click(); await wait(300);
  await shot('03_now_menu_armed');
  // proposal, armed
  await propose();
  await page.evaluate(() => {
    const menu = document.querySelector('[role="menu"]');
    const reset = [...menu.querySelectorAll('button')].find((b) => /Click again/.test(b.innerText));
    const spans = [...reset.querySelectorAll('span')];
    const n = (/delete all (\d+)/.exec(spans[0].textContent) || [0, '?'])[1];
    spans[0].textContent = `Click again to delete all ${n} reviews`;
    spans[1].textContent = 'your real reviews · in all 10 scenes · no undo';
    const kept = spans[spans.length - 1];
    kept.textContent = 'kept: practice reviews · sample-check verdicts · box edits';
    kept.style.whiteSpace = 'normal';
    spans.slice(1).forEach((x) => { x.style.flexBasis = '100%'; });
  });
  await shot('04_mock_menu_armed');
  await page.keyboard.press('Escape'); await wait(300);

  // ================================================================ #44: the import dialog
  const dialog = (opts) => page.evaluate((o) => {
    document.getElementById('__mock_dialog')?.remove();
    const wrap = document.createElement('div');
    wrap.id = '__mock_dialog';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:60;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;font-family:inherit';
    const cell = 'padding:6px 10px;font-size:12px;';
    const num = `${cell}text-align:right;font-variant-numeric:tabular-nums;color:#f4f4f5;font-weight:600`;
    const row = (label, a, b, extra = '') => `<tr style="border-top:1px solid #27272a"><td style="${cell}color:#a1a1aa">${label}</td><td style="${num}">${a}</td><td style="${num}">${b}</td><td style="${cell}color:#71717a;font-size:11px">${extra}</td></tr>`;
    const choice = (on, title, body, danger) => `<label style="display:flex;gap:10px;align-items:flex-start;padding:9px 11px;border-radius:6px;margin-top:6px;box-shadow:inset 0 0 0 1px ${on ? 'rgb(56 189 248 / 0.5)' : '#3f3f46'};background:${on ? 'rgb(14 165 233 / 0.12)' : 'transparent'}"><span style="margin-top:3px;width:12px;height:12px;border-radius:50%;flex:none;box-shadow:inset 0 0 0 1.5px ${on ? '#38bdf8' : '#71717a'};background:${on ? 'radial-gradient(#38bdf8 45%, transparent 50%)' : 'transparent'}"></span><span><span style="display:block;font-size:12px;font-weight:600;color:${danger ? '#fda4af' : '#e4e4e7'}">${title}</span><span style="display:block;font-size:11px;color:#a1a1aa;margin-top:2px;line-height:1.45">${body}</span></span></label>`;
    const btn = (label, primary) => `<span style="display:inline-flex;align-items:center;height:28px;padding:0 14px;border-radius:6px;font-size:12px;${primary ? 'background:#0ea5e9;color:#082f49;font-weight:600' : 'color:#d4d4d8;box-shadow:inset 0 0 0 1px #3f3f46'}">${label}</span>`;
    wrap.innerHTML = `
      <div role="dialog" aria-label="${o.title}" style="width:600px;background:#18181b;border-radius:10px;box-shadow:0 0 0 1px #3f3f46, 0 24px 60px rgba(0,0,0,0.6);color:#e4e4e7">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #27272a">
          <span style="font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#e4e4e7">${o.title}</span>
          <span style="color:#71717a;font-size:14px">✕</span>
        </div>
        <div style="padding:14px 16px">
          <div style="font-family:ui-monospace,monospace;font-size:12px;color:#f4f4f5">${o.file}</div>
          <div style="font-size:11px;color:#a1a1aa;margin-top:3px">${o.meta}</div>
          ${o.error ? `<div style="margin-top:14px;padding:10px 12px;border-radius:6px;background:rgb(244 63 94 / 0.12);box-shadow:inset 0 0 0 1px rgb(244 63 94 / 0.4);font-size:12px;color:#fecdd3;line-height:1.5">${o.error}</div>` : ''}
          ${o.rows ? `<table style="width:100%;border-collapse:collapse;margin-top:12px"><tr><td></td><td style="${cell}text-align:right;color:#71717a;font-size:10px;text-transform:uppercase;letter-spacing:0.06em">In this browser</td><td style="${cell}text-align:right;color:#71717a;font-size:10px;text-transform:uppercase;letter-spacing:0.06em">In the file</td><td></td></tr>${o.rows.map((r) => row(...r)).join('')}</table>` : ''}
          ${o.done ? `<div style="margin-top:14px;padding:10px 12px;border-radius:6px;background:rgb(16 185 129 / 0.12);box-shadow:inset 0 0 0 1px rgb(16 185 129 / 0.35);font-size:12px;color:#a7f3d0;line-height:1.5">${o.done}</div>` : ''}
          ${o.choices ? `<div style="margin-top:14px;font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#71717a">How to bring it in</div>${o.choices.map((c) => choice(...c)).join('')}` : ''}
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;padding:12px 16px;border-top:1px solid #27272a">${o.buttons.map((b) => btn(...b)).join('')}</div>
      </div>`;
    document.body.appendChild(wrap);
  }, opts);

  await dialog({
    title: 'Import reviews',
    file: 'review_nuscenes_20261129-1900.json',
    meta: 'review@3 · exported 2026-11-29 19:00 · 10 scenes · real annotations (not practice)',
    rows: [
      ['Reviews', '5', '33', '30 approved · 2 rejected · 1 unsure'],
      ['Box edits', '1', '2', ''],
      ['On the same box', '', '3', 'reviewed here AND in the file'],
      ['Cannot be used', '', '0', 'rows whose box is not in this data'],
    ],
    choices: [
      [true, 'Add what is missing', 'Keeps the 5 reviews and 1 edit in this browser. Adds the 30 reviews and 1 edit that are only in the file. On the 3 boxes that are in both, this browser’s verdict stays.', false],
      [false, 'Replace with the file', 'Deletes the 5 reviews and 1 edit in this browser, then loads the 33 reviews and 2 edits of the file. No undo — download this browser’s reviews first if you may want them back.', true],
    ],
    buttons: [['Cancel', false], ['Import', true]],
  });
  await shot('05_mock_import_dialog');

  await dialog({
    title: 'Import reviews',
    file: 'review_nuscenes_20261129-1900.json',
    meta: 'review@3 · exported 2026-11-29 19:00 · 10 scenes · real annotations (not practice)',
    done: 'Added 30 reviews and 1 box edit. This browser now holds 35 reviews and 2 box edits. Practice reviews and sample-check verdicts were not touched.',
    buttons: [['Close', true]],
  });
  await shot('06_mock_import_done');

  await dialog({
    title: 'Import reviews',
    file: 'review_nuscenes_20261129-1900.csv',
    meta: 'not a file this app can read back',
    error: 'Nothing was imported. This is not a JSON export of this app (expected <span style="font-family:ui-monospace,monospace">ai-detection-viewer/review@3</span> or <span style="font-family:ui-monospace,monospace">false-alarm-sample@1</span>). The CSV file is for spreadsheets: it does not hold what a box was edited from, so it cannot be read back.',
    buttons: [['Close', true]],
  });
  await shot('07_mock_import_error');
  await page.evaluate(() => document.getElementById('__mock_dialog')?.remove());

  // ================================================================ #35 / #46: the sample check
  await s.mode('Evaluate');
  await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
  for (const k of ['a', 'a', 'r', 'u', 'a']) { await page.keyboard.press(k); await wait(1300); }
  await shot('08_now_sample_bar');

  const sampleMenu = (armed) => page.evaluate(([html, armed]) => {
    document.getElementById('__mock_menu')?.remove();
    const exportBtn = [...document.querySelectorAll('button')].find((b) => b.innerText.trim().replace(/\s*▼$/, '') === 'Export' && !b.closest('header'));
    if (!/▼/.test(exportBtn.innerText)) exportBtn.insertAdjacentHTML('beforeend', '<span style="font-size:8px;color:#71717a;margin-left:6px">▼</span>');
    const r = exportBtn.getBoundingClientRect();
    const host = document.createElement('div');
    host.id = '__mock_menu';
    host.innerHTML = html;
    const menu = host.firstElementChild;
    menu.style.cssText = `position:fixed;top:${r.bottom + 6}px;left:${r.right - 300}px;right:auto;width:300px;margin:0`;
    menu.setAttribute('aria-label', 'Export sample check');
    const judged = (/(\d+) of \d+ judged|(\d+) \/ \d+/.exec(document.body.innerText) || [])[1] || '5';
    menu.querySelector('p').textContent = `${judged} of 100 sampled boxes judged · saved in this browser`;
    [...menu.querySelectorAll('p')].slice(1).forEach((p) => p.remove());
    const items = [...menu.querySelectorAll('button')];
    const json = items.find((b) => /Download JSON/.test(b.innerText));
    const csv = items.find((b) => /Download CSV/.test(b.innerText));
    const reset = items.find((b) => /Reset reviews/.test(b.innerText));
    json.querySelector('span').textContent = 'sample + verdicts';
    const imp = csv; // reuse the second row as the import item
    imp.childNodes[0].textContent = 'Import JSON…';
    imp.querySelector('span').textContent = 'a sample file exported here';
    const divider = menu.querySelector('div.border-t');
    json.after(divider.cloneNode(true));
    if (!armed) {
      reset.querySelector('span').textContent = 'Clear all verdicts…';
      const scope = document.createElement('span');
      scope.textContent = 'this sample check';
      scope.style.cssText = 'font-size:10px;color:rgb(253 164 175 / 0.7);white-space:nowrap';
      reset.appendChild(scope);
    } else {
      reset.style.cssText = 'background:rgb(244 63 94 / 0.15);color:#fecdd3;flex-wrap:wrap;row-gap:2px';
      reset.innerHTML = `<span style="white-space:nowrap">Click again to clear all ${judged} verdicts</span><span style="flex-basis:100%;font-size:10px;color:rgb(253 164 175 / 0.8)">sample-check verdicts · no undo</span><span style="flex-basis:100%;font-size:10px;color:rgb(253 164 175 / 0.8)">kept: your reviews · practice reviews · box edits</span>`;
    }
    document.body.appendChild(host);
  }, [menuHtml, armed]);
  await sampleMenu(false);
  await shot('09_mock_sample_menu');
  await sampleMenu(true);
  await shot('10_mock_sample_menu_armed');
  await page.evaluate(() => document.getElementById('__mock_menu')?.remove());

  await dialog({
    title: 'Import sample-check verdicts',
    file: 'false-alarm-sample_20261127-1018.json',
    meta: 'false-alarm-sample@1 · exported 2026-11-27 10:18 · seed 20261127 · 100 of 1,452 — the same sample this app draws',
    rows: [
      ['Verdicts', '5', '100', '83 real object · 5 model wrong · 12 unclear'],
      ['On the same box', '', '5', 'judged here AND in the file'],
      ['Cannot be used', '', '0', 'boxes that are not in this app’s sample'],
    ],
    choices: [
      [true, 'Add what is missing', 'Keeps the 5 verdicts in this browser and adds the 95 that are only in the file.', false],
      [false, 'Replace with the file', 'Clears the 5 verdicts in this browser, then loads the 100 of the file. No undo.', true],
    ],
    buttons: [['Cancel', false], ['Import', true]],
  });
  await shot('11_mock_sample_import_dialog');

  console.log('errors', s.errors.slice(0, 3));
  await browser.close();
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
