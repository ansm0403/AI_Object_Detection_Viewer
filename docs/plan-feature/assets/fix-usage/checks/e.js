// Edge cases of the import (2026-11-29) — conditions steps C and D never tried:
// the box editor open during an import, a phone-width window, two tabs, a
// double click on "Import", the Enter key, a click outside the dialog.
//   usage: node e.js <repoRoot> <outDir>
const { OUT, SEL, REVIEW_KEY, EDIT_KEY, check, note, finish, launch, open, fs, path } = require('./lib');

const TMP = path.join(OUT, '_files');
fs.mkdirSync(TMP, { recursive: true });

(async () => {
  const browser = await launch();

  // ---- make a file: 2 reviews + 1 edit
  const s = await open(browser);
  const { page, wait } = s;
  await s.load();
  const menuBtn = page.locator('header button', { hasText: /^Export/ });
  const verdict = async (t, prefix, key) => { await t.row(prefix).click(); await t.wait(600); await t.page.keyboard.press(key); await t.wait(500); };
  await verdict(s, '34daad', 'a'); await verdict(s, 'ca5b3c', 'u');
  await s.row('e2878e').click(); await wait(600); await page.keyboard.press('e'); await wait(1200);
  await page.keyboard.press('ArrowUp'); await wait(1400); await page.keyboard.press('Escape'); await wait(900);
  await menuBtn.click(); await wait(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Download JSON/ }).click()]);
  const FILE = path.join(TMP, 'export.json'); await dl.saveAs(FILE); await wait(300);
  const REVIEWS = await s.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes');
  const EDITS = await s.scopeJson(EDIT_KEY, 'edits', 'nuscenes');
  const fileEdit = JSON.parse(fs.readFileSync(FILE, 'utf8')).reviews.find((r) => r.edit).edit.edited;

  // ---- E1: the editor is open on the very box whose edit the import replaces
  await s.row('e2878e').click(); await wait(600); await page.keyboard.press('e'); await wait(1200);
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowLeft');
  await wait(1400);
  const moved = await s.scopeJson(EDIT_KEY, 'edits', 'nuscenes');
  await s.chooseFile(FILE);
  let d = await s.dialog();
  check('E1 with the box editor open, a file can still be chosen and the dialog opens over the editor', d && d.title === 'Import reviews' && d.inViewport && moved !== EDITS, d && d.rows.join(' ; '));
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Control+z'); await wait(1200);
  check('E1 arrow keys and Ctrl+Z typed while the dialog is open do not move or undo the box behind it', (await s.scopeJson(EDIT_KEY, 'edits', 'nuscenes')) === moved);
  await page.locator('[role="dialog"] label', { hasText: 'Replace with the file' }).click(); await wait(200);
  await s.dialogButton('Import').click(); await wait(700);
  const after = JSON.parse(await s.scopeJson(EDIT_KEY, 'edits', 'nuscenes'));
  check('E1 "replace" while editing: the stored edit is the file\'s, no page error', after.length === 1 && JSON.stringify(after[0][1].translation) === JSON.stringify(fileEdit.translation) && s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
  await s.shot('e1_replace_while_editing');
  await s.dialogButton('Close').last().click(); await wait(600);
  const editorOpen = (await page.locator('section[aria-label="Top view"]').count()) > 0;
  note('E1 after closing the dialog: is the editor still open', editorOpen);
  if (editorOpen) { await page.keyboard.press('Escape'); await wait(900); }
  const head1 = await s.text('header', 400);
  check('E1 back on the review screen: the top bar counts the imported records (Reviewed 2 / 2424 … 1 edited), no page error', /Reviewed 2 \/ 2424 · this scene 0 rejected 1 unsure 1 edited/.test(head1) && s.errors.length === 0, head1.slice(-90));

  // ---- E2: a double click on "Import" must not close the result unseen
  await s.chooseFile(FILE);
  await s.dialogButton('Import').dblclick(); await wait(300);
  d = await s.dialog();
  check('E2 a double click on "Import" imports once and the result stays on screen', d !== null && /^Added 0 reviews and 0 box edits\./.test(d.status || ''), d ? d.status : 'dialog closed');
  await wait(500);
  await s.dialogButton('Close').last().click(); await wait(300);
  check('E2 …and Close works once the result has been on screen for a moment', (await s.dialog()) === null);

  // ---- E3: a click outside the dialog closes it, importing nothing
  const before3 = JSON.stringify(await s.rawStorage());
  await s.chooseFile(FILE);
  await page.mouse.click(20, 350); await wait(300);
  check('E3 a click outside the dialog closes it without importing', (await s.dialog()) === null && JSON.stringify(await s.rawStorage()) === before3);

  // ---- E4: two tabs — an import in one shows up in the other
  const other = await open(browser, { context: s.context });
  await other.load();
  await menuBtn.click(); await wait(300);
  await page.getByRole('menuitem', { name: /Delete all reviews/ }).click(); await wait(200);
  await page.getByRole('menuitem', { name: /Click again to delete/ }).click(); await wait(800);
  const otherEmpty = await other.text('header', 400);
  await s.chooseFile(FILE);
  await s.dialogButton('Import').click(); await wait(1200);
  const otherFull = await other.text('header', 400);
  check('E4 two tabs: after a delete and an import in tab A, tab B shows 0 and then the imported 2 without a reload', /Reviewed 0 \/ 2424/.test(otherEmpty) && /Reviewed 2 \/ 2424/.test(otherFull), `${otherEmpty.slice(-60)} → ${otherFull.slice(-70)}`);
  await other.rows().nth(5).click(); await other.wait(600); await other.page.keyboard.press('a'); await other.wait(700);
  const both = JSON.parse(await s.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes'));
  check('E4 …and a verdict then given in tab B keeps the imported ones (3 in storage)', both.length === 3, `stored ${both.length}`);
  await other.page.close();
  await s.dialogButton('Close').last().click(); await wait(300);
  await s.context.close();

  // ---- E5: Enter right after the dialog opens takes the safe default ("add")
  {
    const e = await open(browser);
    await e.load();
    await verdict(e, '34daad', 'r'); // the file says "approved" for this box
    await e.chooseFile(FILE);
    await e.page.keyboard.press('Enter'); await e.wait(600);
    const stored = JSON.parse(await e.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes'));
    const mine = stored.find(([k]) => k.endsWith('34daad64b1ea4b4bb5b3b6ef1d3b2d6b') || /34daad/.test(k));
    const x = await e.dialog();
    check('E5 Enter on the freshly opened dialog imports with "Add what is missing": the browser\'s own verdict on a shared box stays', stored.length === 2 && mine && mine[1].verdict === 'rejected' && x && /^Added 1 review and 1 box edit\./.test(x.status || ''), x && x.status);
    await e.context.close();
  }

  // ---- E6: a phone-width window
  {
    const n = await open(browser, { width: 390, height: 844, waitCanvas: false });
    await n.page.goto(require('./lib').URL, { waitUntil: 'networkidle', timeout: 120000 }); await n.wait(4000);
    const input = await n.page.locator('input[aria-label="Import a JSON export"]').count();
    if (input === 0) {
      note('E6 390px: the Export menu (and its file input) is not on screen at this width');
    } else {
      await n.chooseFile(FILE);
      const x = await n.dialog();
      const side = await n.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      check('E6 390px: the dialog fits the window (no part outside, no sideways page scroll), with the Import button reachable', x && x.inViewport && !side && x.buttons.includes('Import'), x && { inViewport: x.inViewport, cut: x.cut, side });
      await n.shot('e6_dialog_390');
      await n.dialogButton('Import').click(); await n.wait(600);
      check('E6 …and the import works there', (await n.scopes()).reviews.nuscenes === 2 && n.errors.length === 0, n.errors.slice(0, 2).join(' | '));
    }
    await n.context.close();
  }

  // ---- E7: a low window (the dialog must scroll inside, buttons stay reachable)
  {
    const lo = await open(browser, { width: 1280, height: 420 });
    await lo.load();
    await verdict(lo, 'ca5b3c', 'a');
    await lo.chooseFile(FILE);
    const x = await lo.dialog();
    const buttonVisible = await lo.page.evaluate(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].find((el) => el.innerText.trim() === 'Import'); if (!b) return false; const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    check('E7 1280×420: the dialog stays inside the window and "Import" is visible (its middle scrolls)', x && x.inViewport && buttonVisible, x && { inViewport: x.inViewport });
    await lo.shot('e7_dialog_low_window');
    await lo.context.close();
  }

  fs.rmSync(TMP, { recursive: true, force: true });
  await browser.close();
  process.exit(finish('e') === 0 ? 0 : 1);
})().catch((e) => { console.error('SCRIPT ERROR', e); finish('e'); process.exit(2); });
