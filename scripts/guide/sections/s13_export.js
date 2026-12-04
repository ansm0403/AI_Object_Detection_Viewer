// Section 13 — records: where they are kept, the Export menu, JSON / CSV, importing, deleting.
const fs = require('fs');
const os = require('os');
const path = require('path');
const MENU = '[role="menu"]';

module.exports = async (g) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-'));
  const { context, page } = await g.open();
  const reviewed = async () => Number((/Reviewed (\d+)/.exec(await g.head(page)) || [])[1]);
  await g.row(page, '34daad').click();
  await page.waitForTimeout(900);
  await page.keyboard.press('a');
  await page.waitForTimeout(700);
  const keys = await page.evaluate(() => Object.keys(localStorage));
  g.fact('판정은 브라우저의 localStorage에 저장된다', keys.some((k) => k.startsWith('ai-detection-viewer.review')), keys);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await page.waitForTimeout(4000);
  g.fact('새로 고쳐도 판정이 남는다', (await reviewed()) === 1, await reviewed());

  await page.locator('header button', { hasText: 'Export' }).click();
  await page.waitForSelector(MENU);
  await page.waitForTimeout(400);
  const menu = await g.text(page, MENU, 600);
  g.fact('Export 메뉴: 저장된 개수, Download JSON · CSV(장면 10개 전부), Import JSON…, Delete all reviews…(모든 장면)', /모든 장면에서 검수한 박스 1개 · 이 브라우저에 저장됨 Download JSON 장면 10개 전부 · 프로그램용 Download CSV 장면 10개 전부 · 표 프로그램용 Import JSON… 여기서 내보낸 파일 Delete all reviews… 모든 장면/.test(menu), menu);
  await g.shoot(page, 'export-menu', {
    clip: MENU,
    marks: [
      [1, { sel: `${MENU} [role="menuitem"]`, text: '^Download JSON' }, { pos: 'tr' }],
      [2, { sel: `${MENU} [role="menuitem"]`, text: '^Download CSV' }, { pos: 'tr' }],
      [3, { sel: `${MENU} [role="menuitem"]`, text: '^Import JSON' }, { pos: 'tr' }],
      [4, { sel: `${MENU} [role="menuitem"]`, text: '^Delete all reviews' }, { pos: 'tr' }],
    ],
  });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Download JSON/ }).click()]);
  const json = path.join(dir, dl.suggestedFilename());
  await dl.saveAs(json);
  const data = JSON.parse(fs.readFileSync(json, 'utf8'));
  g.fact('JSON 파일: 형식 review@3, 장면 10개, 판정 1개(승인)', data.format === 'ai-detection-viewer/review@3' && data.scenes.length === 10 && data.summary.reviewed === 1 && data.summary.approved === 1, { name: dl.suggestedFilename(), format: data.format, summary: data.summary });
  await page.locator('header button', { hasText: 'Export' }).click();
  await page.waitForSelector(MENU);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Download CSV/ }).click()]);
  const csv = path.join(dir, dl2.suggestedFilename());
  await dl2.saveAs(csv);
  const lines = fs.readFileSync(csv, 'utf8').trim().split(/\r?\n/);
  g.fact('CSV 파일: 머리줄 + 판정 한 줄', lines.length === 2, { name: dl2.suggestedFilename(), head: lines[0].slice(0, 120) });

  // Delete: the first click only arms it.
  await page.locator('header button', { hasText: 'Export' }).click();
  await page.waitForSelector(MENU);
  await page.getByRole('menuitem', { name: /Delete all reviews/ }).click();
  await page.waitForTimeout(400);
  const armed = await g.text(page, MENU, 600);
  g.fact('Delete all reviews…는 한 번 누르면 무엇을 지우고 무엇이 남는지 말하고, 한 번 더 눌러야 지운다', /한 번 더 누르면 검수 기록 1개를 지웁니다 실제 검수 기록 · 장면 10개 전부 · 되돌릴 수 없습니다 남는 것: 연습 검수 기록 · 표본 검수 판정 · 고친 박스/.test(armed) && (await reviewed()) === 1, armed.slice(-140));
  await page.getByRole('menuitem', { name: /한 번 더 누르면/ }).click();
  await page.waitForTimeout(600);
  g.fact('한 번 더 누르면 지워진다', (await reviewed()) === 0, await reviewed());
  await context.close();

  // Import into another (empty) browser.
  const other = await g.open();
  await other.page.locator('header button', { hasText: 'Export' }).click();
  await other.page.waitForSelector(MENU);
  const [chooser] = await Promise.all([other.page.waitForEvent('filechooser'), other.page.getByRole('menuitem', { name: /Import JSON/ }).click()]);
  await chooser.setFiles(json);
  await other.page.waitForSelector('[role="dialog"]');
  await other.page.waitForTimeout(600);
  const dlg = await g.text(other.page, '[role="dialog"]', 1200);
  g.fact('Import JSON…: 파일과 이 브라우저의 기록을 나란히 보여 주고 묻는다', /IMPORT REVIEWS/.test(dlg) && /IN THIS BROWSER IN THE FILE Reviews 0 1/.test(dlg) && /Cancel Import$/.test(dlg), dlg.slice(0, 200));
  await g.shoot(other.page, 'import', { clip: '[role="dialog"]' });
  await other.page.getByRole('button', { name: 'Import', exact: true }).click();
  await other.page.waitForTimeout(1200);
  g.fact('Import를 누르면 판정이 들어온다(Reviewed 1)', /Reviewed 1 /.test(await g.head(other.page)), (await g.head(other.page)).slice(0, 140));
  await other.context.close();
  fs.rmSync(dir, { recursive: true, force: true });
};
