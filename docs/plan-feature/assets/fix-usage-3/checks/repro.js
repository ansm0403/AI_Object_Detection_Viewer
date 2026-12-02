// REPRODUCTION, not a check (2026-11-30): the five findings of the third round
// (HANDOFF chapter 10: #16, #29 "the panel is too short", #5, #38, #42), looked
// at again on the real app (production build on :3100, a fresh browser) BEFORE
// anything is changed. Prints what the screen measures now.
//   usage: node repro.js <repoRoot> <outDir> [megvii_val_mini4.json]
const { SEL, launch, open, OUT, fs, path, INIT, bind } = require('../../F10/checks/lib10');

const MINI = process.argv[4];
const lines = [];
const fact = (n, label, value = '') => {
  const v = typeof value === 'string' ? value : JSON.stringify(value);
  const line = `#${String(n).padStart(2, '0')}  ${label}${v !== '' ? `  →  ${v}` : ''}`;
  lines.push(line);
  console.log(line);
};

/** The details panel: every fixed part above the scrolling area, the scrolling area, and the blocks inside it. */
const PANEL = () => {
  const clean = (el, n = 34) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, n) : null);
  const h = (el) => Math.round(el.getBoundingClientRect().height);
  const sec = document.querySelector('section[aria-label="Details"]');
  const panel = sec.firstElementChild;
  const scroll = [...panel.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)) || null;
  const zone = (label) => { const el = document.querySelector(`section[aria-label="${label}"]`); if (!el) return null; const b = el.getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}`; };
  return {
    window: `${innerWidth}x${innerHeight}`,
    zones: { view3d: zone('3D view'), list: zone('Objects'), camera: zone('Camera image'), thumbs: zone('Camera thumbnails'), details: zone('Details') },
    title: clean(panel.querySelector('h2')),
    fixed: [...panel.children].filter((el) => el !== scroll).map((el) => `${h(el)}px "${clean(el, 26)}"`),
    fixedTotal: [...panel.children].filter((el) => el !== scroll).reduce((sum, el) => sum + h(el), 0),
    scroll: scroll ? { visible: scroll.clientHeight, content: scroll.scrollHeight, screens: Math.round((scroll.scrollHeight / Math.max(1, scroll.clientHeight)) * 10) / 10 } : null,
    blocks: scroll ? [...scroll.children].map((el) => `${h(el)}px "${clean(el.querySelector('h3')) || clean(el, 26)}"`) : [],
    // blocks taller than what is visible at once: they cannot be read without scrolling inside the block
    tallerThanVisible: scroll ? [...scroll.children].filter((el) => h(el) > scroll.clientHeight).length : 0,
    pageScrolls: document.documentElement.scrollHeight > document.documentElement.clientHeight,
  };
};

const SIZES = [[1536, 700], [1280, 720], [1024, 768]];
const ONLY = process.env.ONLY || 'RE3XPG';
const safely = async (name, fn) => { if (!ONLY.includes(name)) return; try { await fn(); } catch (e) { fact('!!', `${name} stopped`, String(e).slice(0, 400)); } };

(async () => {
  const browser = await launch();
  const start = async (width, height) => {
    const s = bind(await open(browser, { width, height, init: INIT }));
    await s.load();
    const shot = async (name) => { await s.parkMouse(); await s.wait(300); await s.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 86 }); };
    const panel = () => s.page.evaluate(PANEL);
    return { ...s, shot, panel };
  };

  // ---- #16: the Review panel --------------------------------------------------
  await safely('R', async () => {
    for (const [w, hgt] of SIZES) {
      const s = await start(w, hgt);
      const tag = `${w}x${hgt}`;
      fact(16, `${tag} Review, nothing selected`, await s.panel());
      await s.rows().first().click(); await s.wait(900);
      fact(16, `${tag} Review, a box selected (not reviewed)`, await s.panel());
      await s.shot(`16_review_selected_${w}`);
      const id = await s.selectedId();
      await s.page.keyboard.press('r'); await s.wait(900);
      if ((await s.selectedId()) !== id) { await s.row(id.slice(0, 8)).click(); await s.wait(700); }
      fact(16, `${tag} Review, the box rejected (reasons + note are on)`, await s.panel());
      await s.shot(`16_review_rejected_${w}`);
      await s.practiceBtn().click(); await s.wait(2500);
      await s.rows().first().click(); await s.wait(900);
      fact(16, `${tag} Review, practice set, a box selected`, await s.panel());
      await s.shot(`16_review_practice_${w}`);
      await s.context.close();
    }
  });

  // ---- #29: the Evaluate panel --------------------------------------------------
  await safely('E', async () => {
    for (const [w, hgt] of SIZES) {
      const s = await start(w, hgt);
      const tag = `${w}x${hgt}`;
      await s.mode('Evaluate'); await s.wait(2500);
      fact(29, `${tag} Evaluate, nothing selected`, await s.panel());
      await s.shot(`29_evaluate_${w}`);
      await s.rows().first().click(); await s.wait(900);
      fact(29, `${tag} Evaluate, a result selected`, await s.panel());
      await s.shot(`29_evaluate_selected_${w}`);
      // scroll the panel to its end: what the last screenful shows
      await s.page.evaluate(() => { const p = document.querySelector('section[aria-label="Details"]').firstElementChild; const sc = [...p.children].find((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)); sc.scrollTop = 150; });
      await s.shot(`29_evaluate_selected_scrolled_${w}`);
      await s.context.close();
    }
  });

  // ---- F10: the 3D results panel ---------------------------------------------------
  await safely('3', async () => {
    if (!MINI || !fs.existsSync(MINI)) { fact('F10', 'skipped: give megvii_val_mini4.json as the third argument'); return; }
    for (const [w, hgt] of SIZES) {
      const s = await start(w, hgt);
      const tag = `${w}x${hgt}`;
      await s.mode('Evaluate'); await s.wait(1500);
      await s.upload(MINI);
      fact('F10', `${tag} 3D results, nothing selected`, await s.panel());
      await s.shot(`F10_results_${w}`);
      await s.rows().first().click(); await s.wait(900);
      fact('F10', `${tag} 3D results, a result selected`, await s.panel());
      await s.shot(`F10_results_selected_${w}`);
      await s.context.close();
    }
  });

  // ---- #42: Explore, "Largest value first" ---------------------------------------------
  await safely('X', async () => {
    const s = await start(1536, 700);
    await s.mode('Explore'); await s.wait(1500);
    const rowsOf = () => s.page.evaluate(() => [...document.querySelectorAll('ul[aria-label="Matching frames"] > li > button')].map((b) => {
      const head = b.querySelector('span.font-semibold');
      const value = b.querySelector('span.text-amber-300');
      const m = /#(\d+)\s*(scene-\d+)?/.exec((head.innerText || '').replace(/\s+/g, ' '));
      return { frame: Number(m[1]), scene: m[2] || null, value: value ? value.innerText.trim() : null };
    }));
    for (const preset of ['Crowded', 'No-LiDAR boxes', 'Model missed']) {
      await s.page.locator('button', { hasText: preset }).first().click(); await s.wait(2500);
      await s.page.locator(`${SEL.list} select`).selectOption('value'); await s.wait(1200);
      const rows = await rowsOf();
      // a row that is the frame next to (0.5 s from) the row above it, in the same scene
      let neighbours = 0; let longest = 1; let run = 1;
      for (let i = 1; i < rows.length; i += 1) {
        const near = rows[i].scene === rows[i - 1].scene && Math.abs(rows[i].frame - rows[i - 1].frame) === 1;
        if (near) { neighbours += 1; run += 1; longest = Math.max(longest, run); } else run = 1;
      }
      // how many of the first 20 rows are within 2 s (4 frames) of an EARLIER row of the same scene
      const top = rows.slice(0, 20);
      const repeats = top.filter((row, i) => top.slice(0, i).some((earlier) => earlier.scene === row.scene && Math.abs(earlier.frame - row.frame) <= 4)).length;
      const scenesInTop = new Set(top.map((row) => row.scene)).size;
      fact(42, `"${preset}" · Largest value first · ${rows.length} rows`, { first20: top.map((row) => `${row.scene.replace('scene-', '')}#${row.frame}=${row.value}`).join(' '), rowsRightAfterTheirNeighbour: neighbours, longestRunOfNeighbours: longest, first20_within2sOfAnEarlierRow: repeats, first20_scenes: scenesInTop });
      if (preset === 'Crowded') await s.shot('42_explore_value_order');
      await s.page.locator(`${SEL.list} select`).selectOption('scene'); await s.wait(500);
    }
    fact(42, 'the order choices on screen', await s.page.evaluate(() => [...document.querySelectorAll('section[aria-label="Objects"] select option')].map((o) => o.innerText)));
    await s.context.close();
  });

  // ---- #38: the report and the two thresholds ------------------------------------------
  await safely('P', async () => {
    for (const [w, hgt] of [[1536, 700], [1024, 768]]) {
      const s = await start(w, hgt);
      const tag = `${w}x${hgt}`;
      await s.mode('Evaluate'); await s.wait(2500);
      await s.page.locator('header button', { hasText: 'Report' }).first().click(); await s.wait(2500);
      const read = () => s.page.evaluate(() => {
        const clean = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null);
        const report = document.querySelector('[role="dialog"][aria-label="Evaluation report"]');
        const slider = document.querySelector('input[type="range"]');
        const iou = document.querySelector('[aria-label="Minimum overlap (IoU)"]');
        const reach = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { visible: b.width > 0 && b.height > 0, onTop: top === el || el.contains(top), disabled: !!el.disabled, at: `${Math.round(b.left)},${Math.round(b.top)}` }; };
        return {
          reportOpen: !!report,
          reportRect: report ? (() => { const b = report.getBoundingClientRect(); return `${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)}`; })() : null,
          measuredWith: report ? clean(report.querySelector('[aria-label="Measured with"]')) : null,
          total: report ? clean(report.querySelector('[aria-label="Total"] dl')) : null,
          controlsInsideReport: report ? report.querySelectorAll('input[type="range"], [role="group"] button[aria-pressed]').length : 0,
          slider: reach(slider), sliderValue: slider ? slider.value : null,
          iou: iou ? [...iou.querySelectorAll('button')].map((b) => ({ text: b.innerText.trim(), pressed: b.getAttribute('aria-pressed'), ...reach(b) })) : null,
          reportBody: report ? (() => { const sc = report.querySelector('.overflow-y-auto'); return { visible: sc.clientHeight, content: sc.scrollHeight }; })() : null,
        };
      });
      const before = await read();
      fact(38, `${tag} report open: where the two thresholds are`, before);
      await s.shot(`38_report_${w}`);
      // do the controls of the filter bar work while the report is open?
      await s.setScore(0.5); await s.wait(2500);
      const afterScore = await read();
      fact(38, `${tag} MIN SCORE moved to 0.50 with the report open`, { stillOpen: afterScore.reportOpen, measuredWith: afterScore.measuredWith, total: afterScore.total, changed: afterScore.total !== before.total });
      await s.page.locator('[aria-label="Minimum overlap (IoU)"] button', { hasText: '0.5' }).click(); await s.wait(2500);
      const afterIou = await read();
      fact(38, `${tag} IoU 0.5 clicked with the report open`, { stillOpen: afterIou.reportOpen, measuredWith: afterIou.measuredWith, total: afterIou.total, changed: afterIou.total !== afterScore.total });
      await s.shot(`38_report_changed_${w}`);
      // with the keyboard: where does Tab go from the report's Close button?
      const tabs = [];
      for (let i = 0; i < 6; i += 1) { await s.page.keyboard.press('Tab'); tabs.push(await s.page.evaluate(() => { const a = document.activeElement; const inReport = !!a.closest('[role="dialog"]'); return `${inReport ? 'report' : 'outside'}:${(a.getAttribute('aria-label') || a.innerText || a.tagName).replace(/\s+/g, ' ').trim().slice(0, 24)}`; })); }
      fact(38, `${tag} six Tabs after the change`, tabs);
      await s.context.close();
    }
  });

  // ---- #5: our own car in the 3D view ----------------------------------------------------
  await safely('G', async () => {
    for (const [w, hgt] of [[1440, 900], [1536, 700]]) {
      const s = await start(w, hgt);
      const scene = await s.page.evaluate(() => {
        const sc = window.__scenes[window.__scenes.length - 1];
        const kinds = {}; const names = [];
        sc.traverse((o) => { const k = o.isLineSegments ? 'LineSegments' : o.isPoints ? 'Points' : o.isInstancedMesh ? 'InstancedMesh' : o.isMesh ? 'Mesh' : o.isLine ? 'Line' : o.isLight ? 'Light' : o.type; kinds[k] = (kinds[k] || 0) + 1; if (o.name) names.push(o.name); });
        return { kinds, names: [...new Set(names)], ego: names.filter((n) => /ego|car/i.test(n)) };
      });
      fact(5, `${w}x${hgt} Review: what the 3D scene holds`, scene);
      fact(5, `${w}x${hgt} draw calls per frame (nothing selected)`, await s.drawCalls());
      if (w === 1536) {
        await s.shot('05_3d_no_car');
        await s.rows().first().click(); await s.wait(900);
        await s.page.keyboard.press('e'); await s.wait(1800);
        const editor = await s.page.evaluate(() => { const svg = document.querySelector('svg[aria-label="Top view of the frame"]'); if (!svg) return null; const parts = [...svg.querySelectorAll('[data-part]')].map((e) => e.getAttribute('data-part')); const legend = (svg.closest('section') || document.body).innerText.replace(/\s+/g, ' ').match(/[^.·]*\b(car|ego)\b[^.·]*/gi); return { parts: [...new Set(parts)], words: legend ? legend.slice(0, 4) : null }; });
        fact(5, 'the top-view editor: how it marks our car', editor);
        await s.shot('05_editor_car_marker');
      }
      await s.context.close();
    }
  });

  await browser.close();
  fs.writeFileSync(path.join(OUT, 'repro.txt'), `${lines.join('\n')}\n`);
  console.log(`\nrepro → ${OUT}`);
})();
