// MOCK-UPS, not a check (2026-11-30): the candidates for the third round of usage
// findings (#16, #29 "the panel is too short", #5, #38, #42), drawn ON the real
// app (production build on :3100) and photographed at three window sizes.
// Nothing in the source is changed: the page's own elements are hidden, moved or
// rewritten by script after it has loaded. Kept as the record of how the
// mock-ups were made.
//   usage: node mock.js <repoRoot> <outDir> [megvii_val_mini4.json]
//   MOCK=RE3XGP picks the groups (default: all).
const { SEL, launch, open, OUT, fs, path, INIT, bind } = require('../../F10/checks/lib10');

const MINI = process.argv[4];
const lines = [];
const say = (label, value = '') => {
  const v = typeof value === 'string' ? value : JSON.stringify(value);
  const line = `${label}${v !== '' ? `  →  ${v}` : ''}`;
  lines.push(line);
  console.log(line);
};

// ---- in the page ---------------------------------------------------------------
/** The details panel: what is fixed, what scrolls, how much of it is visible. */
const PANEL = () => {
  const clean = (el, n = 30) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, n) : null);
  const h = (el) => Math.round(el.getBoundingClientRect().height);
  const sec = document.querySelector('section[aria-label="Details"]');
  const panel = sec.firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)) || null;
  const box = sec.getBoundingClientRect();
  const view = scroll ? scroll.getBoundingClientRect() : null;
  // blocks of the scrolling area that are on screen WHOLE right now
  const whole = scroll ? [...scroll.children].filter((el) => { const b = el.getBoundingClientRect(); return b.height > 0 && b.top >= view.top - 1 && b.bottom <= view.bottom + 1; }).map((el) => clean(el.querySelector('h3')) || clean(el, 18)) : [];
  return {
    panel: `${Math.round(box.width)}x${Math.round(box.height)}`,
    fixed: [...panel.children].filter((el) => el !== scroll).reduce((sum, el) => sum + h(el), 0),
    visible: scroll ? scroll.clientHeight : null,
    content: scroll ? scroll.scrollHeight : null,
    wholeBlocksOnScreen: whole,
    view3d: (() => { const b = document.querySelector('section[aria-label="3D view"]').getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}`; })(),
    pageScrolls: document.documentElement.scrollHeight > document.documentElement.clientHeight,
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};
/** Hide (or show again) the large photo; the thumbnails stay. */
const HIDE_PHOTO = (hide) => { document.querySelector('section[aria-label="Camera image"]').style.display = hide ? 'none' : ''; };
/** A button at the right end of the details panel's title row. `null` removes it. */
const TOGGLE = (label) => {
  const head = document.querySelector('section[aria-label="Details"]').firstElementChild.firstElementChild;
  head.querySelectorAll('[data-mock="toggle"]').forEach((e) => e.remove());
  if (!label) return null;
  head.style.justifyContent = 'flex-start';
  head.querySelector('h2').style.marginRight = 'auto';
  const b = document.createElement('button');
  b.setAttribute('data-mock', 'toggle');
  b.innerHTML = label;
  b.style.cssText = 'flex:none;display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 7px;border-radius:5px;border:1px solid #52525b;color:#e4e4e7;font-size:11px;line-height:18px;white-space:nowrap;background:rgba(39,39,42,.6)';
  head.appendChild(b);
  const r = b.getBoundingClientRect(); const hr = head.getBoundingClientRect();
  const cut = [...head.children].some((el) => el.scrollWidth > el.clientWidth + 1);
  return { buttonWidth: Math.round(r.width), insideHeader: r.right <= hr.right - 8, headerTextCut: cut, headerOneLine: new Set([...head.children].map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2))).size === 1 };
};
/** Scroll the details panel so that the block with this heading is at the top. */
const SCROLL_TO = (heading) => {
  const panel = document.querySelector('section[aria-label="Details"]').firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY));
  if (heading === null) { scroll.scrollTop = 0; return 0; }
  const block = [...scroll.children].find((el) => el.querySelector('h3') && new RegExp(heading, 'i').test(el.querySelector('h3').innerText));
  scroll.scrollTop = block.offsetTop - scroll.offsetTop;
  return scroll.scrollTop;
};
/** The panel's blocks as a wide sheet over the list and the 3D view (three columns). `null` removes it. */
const SHEET = (title) => {
  document.querySelectorAll('[data-mock="sheet"]').forEach((e) => e.remove());
  if (!title) return null;
  const list = document.querySelector('section[aria-label="Objects"]').getBoundingClientRect();
  const view = document.querySelector('section[aria-label="3D view"]').getBoundingClientRect();
  const panel = document.querySelector('section[aria-label="Details"]').firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY));
  const blocks = [...scroll.children];
  const named = (re) => blocks.find((el) => el.querySelector('h3') && re.test(el.querySelector('h3').innerText));
  const sheet = document.createElement('div');
  sheet.setAttribute('data-mock', 'sheet');
  const width = view.right - list.left;
  sheet.style.cssText = `position:fixed;left:${list.left}px;top:${list.top}px;width:${width}px;height:${list.height}px;z-index:40;background:#18181b;border:1px solid #3f3f46;border-radius:8px;box-shadow:0 25px 50px -12px rgba(0,0,0,.6);display:flex;flex-direction:column;overflow:hidden`;
  const kbd = '<kbd style="border:1px solid currentColor;border-radius:3px;padding:0 4px;font:10px/16px ui-monospace,monospace;opacity:.7">Esc</kbd>';
  sheet.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:36px;padding:6px 14px;border-bottom:1px solid #27272a;flex:none"><div style="font-size:12px;font-weight:600;color:#f4f4f5">${title}</div><div style="display:inline-flex;gap:6px;align-items:center;font-size:12px;color:#a1a1aa">Close ${kbd}</div></div><div data-mock="sheet-body" style="flex:1;min-height:0;display:flex"></div>`;
  const body = sheet.querySelector('[data-mock="sheet-body"]');
  // Columns by hand, as the report does it: wide → three, narrower → two.
  const columns = width >= 1000 ? 3 : 2;
  const plan = columns === 3
    ? [[blocks[0], blocks[1], named(/class/i), named(/distance/i)], [named(/all scenes/i)], [named(/camera/i), blocks[blocks.length - 1]]]
    : [[blocks[0], blocks[1], named(/all scenes/i)], [named(/distance/i), named(/camera/i), named(/class/i), blocks[blocks.length - 1]]];
  const out = [];
  plan.forEach((group, i) => {
    const col = document.createElement('div');
    col.style.cssText = `flex:1;min-width:0;overflow-y:auto;${i > 0 ? 'border-left:1px solid #27272a' : ''}`;
    group.filter(Boolean).forEach((block) => col.appendChild(block.cloneNode(true)));
    body.appendChild(col);
    out.push(col);
  });
  document.body.appendChild(sheet);
  return { sheet: `${Math.round(width)}x${Math.round(list.height)}`, columns, perColumn: out.map((col) => ({ visible: col.clientHeight, content: col.scrollHeight, scrolls: col.scrollHeight > col.clientHeight + 1 })) };
};
/** One block of the panel at a time, chosen by a row of tabs. `null` removes the tabs. */
const TABS = (active) => {
  const panel = document.querySelector('section[aria-label="Details"]').firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY));
  panel.querySelectorAll('[data-mock="tabs"]').forEach((e) => e.remove());
  const blocks = [...scroll.children];
  blocks.forEach((b) => { b.style.display = ''; });
  if (!active) return null;
  const named = (re) => blocks.filter((el) => el.querySelector('h3') && re.test(el.querySelector('h3').innerText));
  const tabs = [['Scene', [blocks[0], blocks[1]]], ['All scenes', named(/all scenes/i)], ['Distance', named(/distance/i)], ['Camera', named(/camera/i)], ['Class', named(/class/i)], ['Notes', [blocks[blocks.length - 1]]]];
  const strip = document.createElement('div');
  strip.setAttribute('data-mock', 'tabs');
  strip.style.cssText = 'flex:none;display:flex;gap:2px;padding:0 8px;height:26px;align-items:stretch;border-bottom:1px solid #27272a';
  strip.innerHTML = tabs.map(([name]) => `<span style="display:inline-flex;align-items:center;padding:0 6px;font-size:11px;white-space:nowrap;${name === active ? 'color:#e0f2fe;box-shadow:inset 0 -2px 0 #38bdf8' : 'color:#a1a1aa'}">${name}</span>`).join('');
  panel.insertBefore(strip, scroll);
  const on = new Set(tabs.find(([name]) => name === active)[1]);
  blocks.forEach((b) => { b.style.display = on.has(b) ? '' : 'none'; });
  scroll.scrollTop = 0;
  const sr = strip.getBoundingClientRect();
  return { stripFits: strip.scrollWidth <= strip.clientWidth + 1, stripWidth: Math.round(sr.width), visible: scroll.clientHeight, content: scroll.scrollHeight };
};
/**
 * Review, compact: the "Selected" facts in short rows (class on the title line, centre and size on
 * their own lines, the "no confidence" row and block left out on measured data), and the reject
 * reasons + note moved from the fixed part to the top of the scrolling part.
 */
const COMPACT_REVIEW = () => {
  const panel = document.querySelector('section[aria-label="Details"]').firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY));
  const controls = [...panel.children].find((el) => el !== scroll && el.querySelector('button[aria-keyshortcuts]'));
  const reasons = controls.querySelector('[aria-label="Reject reasons"]');
  const note = controls.querySelector('input[aria-label="Review note"]');
  if (reasons || note) {
    const flow = document.createElement('div');
    flow.setAttribute('data-mock', 'flow');
    flow.style.cssText = 'display:flex;flex-direction:column;gap:6px;padding:6px 12px;border-bottom:1px solid #27272a';
    if (reasons) flow.appendChild(reasons);
    if (note) flow.appendChild(note);
    scroll.prepend(flow);
  }
  const blocks = [...scroll.children];
  const selected = blocks.find((el) => el.querySelector('h3') && /selected/i.test(el.querySelector('h3').innerText));
  const confidence = blocks.find((el) => el.querySelector('h3') && /confidence/i.test(el.querySelector('h3').innerText));
  const rows = {};
  [...selected.querySelectorAll(':scope > div')].forEach((row) => { const [label, value] = row.children; rows[label.innerText.trim()] = value; });
  if (rows.Class) {
    const text = (el) => (el ? el.innerText.replace(/\s+/g, ' ').trim() : '');
    const dot = rows.Class.querySelector('span') ? rows.Class.querySelector('span').style.backgroundColor : '#a1a1aa';
    const box3d = /c \[(.*?)\] · s \[(.*?)\]/.exec(text(rows['3D bbox']));
    const line = (label, value, wrap = false) => `<div style="display:flex;gap:10px;font-size:12px;line-height:18px"><span style="flex:none;width:52px;color:#71717a">${label}</span><span style="min-width:0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:#d4d4d8;font-variant-numeric:tabular-nums;${wrap ? 'word-break:break-all;color:#a1a1aa' : 'white-space:nowrap'}">${value}</span></div>`;
    const h3 = selected.querySelector('h3');
    const edited = rows.Edited ? `<div style="font-size:12px;line-height:18px;color:#fde68a">${text(rows.Edited)}</div>` : '';
    selected.setAttribute('style', 'padding:8px 12px 8px');
    selected.className = '';
    selected.innerHTML = `<div style="display:flex;align-items:center;gap:8px;margin-bottom:3px"><h3 class="${h3.className}" style="margin:0">Selected</h3><span style="display:inline-block;width:10px;height:10px;border-radius:9999px;background:${dot}"></span><span style="font-size:14px;line-height:18px;color:#f4f4f5">${text(rows.Class)}</span></div>${edited}${box3d ? line('Centre', box3d[1]) + line('Size', box3d[2]) : line('3D box', '—')}${line('2D box', text(rows['2D bbox']))}${line('Frame', text(rows.Frame), true)}${line('Id', text(rows.Id), true)}`;
  }
  if (confidence && /no confidence scores/i.test(confidence.innerText)) confidence.remove();
  scroll.scrollTop = 0;
};

// ---- #5: the car's marker, injected into the running three.js scene (as F9's mock-ups did) ----
const DRAW3D = (spec) => {
  const scene = window.__scenes[window.__scenes.length - 1];
  let wire = null;
  scene.traverse((o) => { if (!wire && o.isLineSegments && o.material && o.material.isLineBasicMaterial) wire = o; });
  const LineSegments = wire.constructor;
  const LineMaterial = wire.material.constructor;
  const Attribute = wire.geometry.attributes.position.constructor;
  const Geometry = Object.getPrototypeOf(wire.geometry.constructor.prototype).constructor;
  if (window.__mark3d) { scene.remove(window.__mark3d); window.__mark3d.geometry.dispose(); window.__mark3d.material.dispose(); window.__mark3d = null; }
  if (!spec) return 'cleared';
  const g = new Geometry(); g.setAttribute('position', new Attribute(spec.pts, 3));
  const object = new LineSegments(g, new LineMaterial({ color: spec.color, depthTest: false }));
  object.renderOrder = 10; scene.add(object); window.__mark3d = object;
  scene.__r3f.root.getState().invalidate();
  return 'drawn';
};
/** A flat arrow on the ground at the car's place, pointing forward (render −Z). A marker, not the car's outline. */
const carMarker = (color = '#e4e4e7') => {
  const outline = [[0, -2.6], [1.1, 1.4], [0, 0.7], [-1.1, 1.4]].map(([x, z]) => [x, 0.02, z]);
  const pts = []; outline.forEach((p, i) => { const q = outline[(i + 1) % outline.length]; pts.push(...p, ...q); });
  return { pts, color };
};
const CHIP3D = (html) => {
  const host = document.querySelector('section[aria-label="3D view"] canvas').closest('.relative');
  host.querySelectorAll('[data-mock="chip"]').forEach((e) => e.remove());
  if (!html) return null;
  host.insertAdjacentHTML('beforeend', `<span data-mock="chip" style="position:absolute;left:8px;bottom:8px;z-index:10;pointer-events:none;display:inline-flex;align-items:center;gap:6px;border-radius:4px;padding:2px 6px;font-size:10px;line-height:15px;color:#d4d4d8;background:rgba(9,9,11,.7);box-shadow:0 0 0 1px #3f3f46;white-space:nowrap">${html}</span>`);
  const chip = host.querySelector('[data-mock="chip"]').getBoundingClientRect();
  const hint = [...host.children].find((el) => /Drag/.test(el.innerText || ''));
  const hr = hint ? hint.getBoundingClientRect() : null;
  return { chipWidth: Math.round(chip.width), viewWidth: Math.round(host.getBoundingClientRect().width), gapToKeyHints: hr ? Math.round(hr.left - chip.right) : null };
};

// ---- #42: one row per moment ---------------------------------------------------------------
/** Keep the best frame of each moment (same scene, within `gap` frames), fold the others into it. */
const MOMENTS = (gap) => {
  const list = document.querySelector('ul[aria-label="Matching frames"]');
  const items = [...list.children];
  const rows = items.map((li) => { const b = li.querySelector('button'); const m = /#(\d+)\s*(scene-\d+)/.exec(b.querySelector('span.font-semibold').innerText.replace(/\s+/g, ' ')); return { li, frame: Number(m[1]), scene: m[2] }; });
  const kept = [];
  for (const row of rows) {
    const home = kept.find((k) => k.scene === row.scene && Math.abs(k.frame - row.frame) <= gap);
    if (home) { home.near.push(row.frame); row.li.style.display = 'none'; } else kept.push({ ...row, near: [] });
  }
  for (const k of kept) {
    if (k.near.length === 0) continue;
    const boxes = k.li.querySelector('span.text-\\[10px\\]');
    const lo = Math.min(k.frame, ...k.near); const hi = Math.max(k.frame, ...k.near);
    boxes.insertAdjacentHTML('beforebegin', `<span style="flex:none;font-size:10px;color:#fbbf24;font-variant-numeric:tabular-nums">+${k.near.length} · #${lo}–${hi}</span>`);
  }
  const bar = list.previousElementSibling;
  bar.insertAdjacentHTML('afterend', `<p data-mock="moments-note" style="flex:none;margin:0;padding:4px 12px;border-bottom:1px solid #27272a;font-size:11px;line-height:16px;color:#a1a1aa">${kept.length} moments · frames within ${gap / 2} s are one row</p>`);
  list.scrollTop = 0;
  const cut = [...list.querySelectorAll('button span')].filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && el.children.length === 0).map((el) => el.innerText.slice(0, 20));
  return { rowsBefore: rows.length, rowsAfter: kept.length, first12: kept.slice(0, 12).map((k) => `${k.scene.replace('scene-', '')}#${k.frame}${k.near.length ? `(+${k.near.length})` : ''}`).join(' '), scenesInFirst12: new Set(kept.slice(0, 12).map((k) => k.scene)).size, cutText: cut.slice(0, 5) };
};

// ---- #38: a pointer from the report to the bar that sets its thresholds -------------------------
const REPORT_HINT = (text) => {
  const row = document.querySelector('[role="dialog"][aria-label="Evaluation report"] [aria-label="Measured with"]');
  row.querySelectorAll('[data-mock="hint"]').forEach((e) => e.remove());
  if (!text) return null;
  row.insertAdjacentHTML('beforeend', `<span data-mock="hint" style="margin-left:auto;font-size:11px;color:#7dd3fc;white-space:nowrap">${text}</span>`);
  const r = row.getBoundingClientRect();
  return { rowHeight: Math.round(r.height), lines: new Set([...row.children].map((el) => Math.round(el.getBoundingClientRect().top))).size };
};

const SIZES = [[1536, 700], [1280, 720], [1024, 768]];
const WANT = process.env.MOCK || 'RE3XGP';

(async () => {
  const browser = await launch();
  const start = async (width, height) => {
    const s = bind(await open(browser, { width, height, init: INIT }));
    await s.load();
    const shot = async (name) => { await s.parkMouse(); await s.wait(350); await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 82 }); console.log(`SHOT ${name}`); };
    const panel = () => s.page.evaluate(PANEL);
    const ev = (fn, arg) => s.page.evaluate(fn, arg);
    return { ...s, shot, panel, ev };
  };
  const guarded = async (name, fn) => { try { await fn(); } catch (e) { say(`!! ${name} stopped`, String(e).slice(0, 400)); } };

  // ---- Review (#16) ---------------------------------------------------------------------
  if (WANT.includes('R')) for (const [w, hgt] of SIZES) await guarded(`R ${w}`, async () => {
    // a: a box selected, not reviewed
    let s = await start(w, hgt);
    await s.rows().first().click(); await s.wait(900);
    say(`R ${w} now · selected`, await s.panel()); await s.shot(`R0_now_selected_${w}`);
    await s.ev(HIDE_PHOTO, true); say(`R ${w} photo hidden · toggle`, await s.ev(TOGGLE, 'Show photo')); await s.wait(500);
    say(`R ${w} photo hidden · selected`, await s.panel()); await s.shot(`R2_hide_photo_selected_${w}`);
    await s.ev(HIDE_PHOTO, false); await s.ev(TOGGLE, null); await s.wait(400);
    await s.ev(COMPACT_REVIEW); await s.wait(300);
    say(`R ${w} compact · selected`, await s.panel()); await s.shot(`R1_compact_selected_${w}`);
    await s.context.close();
    // b: the box rejected (reasons and note are on)
    s = await start(w, hgt);
    await s.rows().first().click(); await s.wait(900);
    const id = await s.selectedId();
    await s.page.keyboard.press('r'); await s.wait(900);
    if ((await s.selectedId()) !== id) { await s.row(id.slice(0, 8)).click(); await s.wait(700); }
    say(`R ${w} now · rejected`, await s.panel()); await s.shot(`R0_now_rejected_${w}`);
    await s.ev(COMPACT_REVIEW); await s.wait(300);
    say(`R ${w} compact · rejected`, await s.panel()); await s.shot(`R1_compact_rejected_${w}`);
    await s.context.close();
  });

  // ---- Evaluate (#29) ------------------------------------------------------------------
  if (WANT.includes('E')) for (const [w, hgt] of SIZES) await guarded(`E ${w}`, async () => {
    const s = await start(w, hgt);
    await s.mode('Evaluate'); await s.wait(2500);
    await s.rows().first().click(); await s.wait(900);
    say(`E ${w} now`, await s.panel()); await s.shot(`E0_now_${w}`);
    await s.ev(SCROLL_TO, 'distance'); say(`E ${w} now · scrolled to "Recall by distance"`, await s.panel()); await s.shot(`E0_now_tables_${w}`);
    await s.ev(SCROLL_TO, null);
    await s.ev(HIDE_PHOTO, true); say(`E ${w} photo hidden · toggle`, await s.ev(TOGGLE, 'Show photo')); await s.wait(500);
    say(`E ${w} photo hidden`, await s.panel()); await s.shot(`E1_hide_photo_${w}`);
    await s.ev(SCROLL_TO, 'distance'); say(`E ${w} photo hidden · scrolled to "Recall by distance"`, await s.panel()); await s.shot(`E1_hide_photo_tables_${w}`);
    await s.ev(SCROLL_TO, null); await s.ev(HIDE_PHOTO, false); await s.ev(TOGGLE, null); await s.wait(400);
    say(`E ${w} wide sheet`, await s.ev(SHEET, 'This scene — scene-0916 <span style="font-weight:400;color:#71717a">· 41 frames · 246 photos</span>')); await s.shot(`E2_sheet_${w}`);
    await s.ev(SHEET, null);
    say(`E ${w} tabs · "Scene"`, await s.ev(TABS, 'Scene')); await s.shot(`E3_tabs_scene_${w}`);
    say(`E ${w} tabs · "Distance"`, await s.ev(TABS, 'Distance')); await s.shot(`E3_tabs_distance_${w}`);
    await s.context.close();
  });

  // ---- 3D results (F10's panel) -------------------------------------------------------------
  if (WANT.includes('3') && MINI && fs.existsSync(MINI)) for (const [w, hgt] of SIZES) await guarded(`3 ${w}`, async () => {
    const s = await start(w, hgt);
    await s.mode('Evaluate'); await s.wait(1500);
    await s.upload(MINI);
    await s.rows().first().click(); await s.wait(900);
    say(`F10 ${w} now`, await s.panel()); await s.shot(`F0_now_${w}`);
    await s.ev(HIDE_PHOTO, true); say(`F10 ${w} photo hidden · toggle`, await s.ev(TOGGLE, 'Show photo')); await s.wait(500);
    say(`F10 ${w} photo hidden`, await s.panel()); await s.shot(`F1_hide_photo_${w}`);
    await s.context.close();
  });

  // ---- #42 -----------------------------------------------------------------------------
  if (WANT.includes('X')) await guarded('X', async () => {
    for (const [preset, tag] of [['Crowded', 'crowded'], ['Model missed', 'missed']]) {
      const s = await start(1536, 700);
      await s.mode('Explore'); await s.wait(1500);
      await s.page.locator('button', { hasText: preset }).first().click(); await s.wait(2500);
      await s.page.locator(`${SEL.list} select`).selectOption('value'); await s.wait(1200);
      await s.shot(`X0_now_${tag}`);
      say(`#42 "${preset}" · one row per moment (2 s)`, await s.ev(MOMENTS, 4)); await s.shot(`X1_moments_${tag}`);
      await s.context.close();
    }
  });

  // ---- #5 -------------------------------------------------------------------------------
  if (WANT.includes('G')) for (const [w, hgt] of [[1536, 700], [1024, 768]]) await guarded(`G ${w}`, async () => {
    const s = await start(w, hgt);
    await s.frame(20); await s.wait(2500);
    const before = await s.drawCalls();
    await s.shot(`G0_now_${w}`);
    await s.ev(DRAW3D, carMarker());
    await s.wait(500);
    say(`#5 ${w} draw calls per frame: before → with the marker`, [before, await s.drawCalls()]);
    await s.shot(`G1_marker_${w}`);
    say(`#5 ${w} marker + a legend chip`, await s.ev(CHIP3D, '<svg width="9" height="11" viewBox="-1.3 -2.8 2.6 4.4" style="overflow:visible"><path d="M0 -2.6 L1.1 1.4 L0 0.7 L-1.1 1.4 Z" fill="none" stroke="#e4e4e7" stroke-width="0.35"/></svg>ego vehicle · a marker, not its size'));
    await s.shot(`G2_marker_and_chip_${w}`);
    await s.context.close();
  });

  // ---- #38 ------------------------------------------------------------------------------
  if (WANT.includes('P')) for (const [w, hgt] of [[1536, 700], [1024, 768]]) await guarded(`P ${w}`, async () => {
    const s = await start(w, hgt);
    await s.mode('Evaluate'); await s.wait(2500);
    await s.page.locator('header button', { hasText: 'Report' }).first().click(); await s.wait(2500);
    await s.shot(`P0_now_${w}`);
    say(`#38 ${w} hint in the report's conditions row`, await s.ev(REPORT_HINT, '↑ score and IoU: set in the bar above'));
    await s.shot(`P1_hint_${w}`);
    await s.context.close();
  });

  await browser.close();
  fs.appendFileSync(path.join(OUT, 'mock.txt'), `${lines.join('\n')}\n`);
  console.log(`\nmock → ${OUT}`);
})();
