// Section 11 — 3D detection results: the model menu, the sample (synthetic) file, the confirm
// dialog, the scored screen; what stays and what does not.
const os = require('os');
const path = require('path');
const fs = require('fs');
const MENU = '[role="menu"]';
const DIALOG = '[role="dialog"]';
const DETAILS = 'section[aria-label="Details"]';

module.exports = async (g) => {
  const { context, page } = await g.open();
  await page.getByRole('button', { name: 'Evaluate', exact: true }).first().click();
  await page.waitForTimeout(5000);
  await page.locator('header [data-part="model-menu"]').click();
  await page.waitForSelector(MENU);
  await page.waitForTimeout(400);
  const menu = await g.text(page, MENU, 800);
  g.fact('모델 메뉴: yolov8n(2D, 함께 든 결과) · Upload 3D results… · Download sample results(합성)', /MODEL TO SCORE yolov8n 2D SHIPPED/.test(menu) && /Upload 3D results… nuScenes 탐지 결과 파일\(\.json\)\. 이 브라우저에서만 읽고 서버로 보내지 않습니다/.test(menu) && /Download sample results SYNTHETIC 이 앱의 라벨로 만든 연습용 파일\(1\.3 MB\)\. 모델의 결과가 아닙니다/.test(menu), menu.slice(0, 200));
  g.fact('실제 모델의 결과는 nuScenes가 공개한 파일(437 MB)로 볼 수 있다고 안내한다', /nuscenes\.org\/data\/detection-megvii\.zip 437 MB/.test(menu), null);
  await g.shoot(page, 'model-menu', {
    clip: MENU,
    marks: [
      [1, { sel: `${MENU} [role="menuitem"]`, text: 'Upload 3D results' }, { pos: 'tr' }],
      [2, { sel: `${MENU} [role="menuitem"]`, text: 'Download sample results' }, { pos: 'tr' }],
    ],
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-'));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Download sample results/ }).click()]);
  const file = path.join(dir, dl.suggestedFilename());
  await dl.saveAs(file);
  g.fact('연습용 파일을 내려받는다(synthetic_3d_results.json)', dl.suggestedFilename() === 'synthetic_3d_results.json', dl.suggestedFilename());

  await page.locator('header [data-part="model-menu"]').click();
  await page.waitForSelector(MENU);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: /Upload 3D results/ }).click()]);
  await chooser.setFiles(file);
  await page.waitForSelector(DIALOG, { timeout: 30000 });
  await page.waitForTimeout(800);
  const c = await g.text(page, DIALOG, 2000);
  g.fact('쓰기 전에 창이 묻는다: 파일의 프레임 162 · 쓴 것 162 · 건너뜀 0 · 파일에 없음 242 · 박스 5,000', /이 3D 결과를 쓸까요\?/.test(c) && /Frames in the file 162 Used 162/.test(c) && /Skipped 0/.test(c) && /Not covered 242/.test(c) && /Boxes read 5,000/.test(c), c.slice(0, 160));
  g.fact('합성 파일이라 모델의 성능을 알 수 없다고 창이 말한다', /파일에 합성이라고 적혀 있습니다\. 모델의 결과가 아니라, 라벨을 옮기고 빼고 지어내서 만든 파일입니다\. 이 파일로 탐지 모델의 성능을 알 수 없습니다/.test(c), null);
  g.fact('이 탭에만 남고 새로 고치면 사라지며 서버로 보내지 않는다', /이 탭에만 남습니다\. 새로 고치면 사라집니다\. 서버로 보내는 것은 없습니다/.test(c), null);
  await g.shoot(page, 'upload-confirm', {
    clip: DIALOG,
    marks: [
      [1, { sel: `${DIALOG} *`, text: '^Frames in the file 162.*Boxes read 5,000' }, { pos: 'tr' }],
      [2, { sel: `${DIALOG} *`, text: '^파일에 합성이라고 적혀 있습니다' }, { pos: 'tr' }],
    ],
  });
  await page.getByRole('button', { name: /Use these results/ }).click();
  await page.waitForTimeout(5000);
  await page.mouse.move(900, 22);
  const head = await g.head(page);
  const bar = await g.bar(page);
  const d = await g.text(page, DETAILS, 3000);
  g.fact('맨 위 줄이 올린 파일과 이 장면(scene-0916)의 점수로 바뀐다', /3D synthetic_3d_results\.json SYNTHETIC This scene Precision \d+% Recall \d+%/.test(head), head);
  g.fact('필터 줄: 3D는 겹침이 아니라 중심 거리로 짝짓는다(MATCH WITHIN 0.5 · 1 · 2 · 4 m)', /MATCH WITHIN 0\.5 1 2 4 m/.test(bar), bar.slice(0, 60));
  g.fact('패널: 합성 파일이라 이 숫자로 모델의 성능을 알 수 없다', /합성 파일입니다\. 라벨로 만든 것이지 모델의 결과가 아닙니다\. 이 숫자로 모델의 성능을 알 수 없습니다/.test(d), null);
  g.fact('패널: 파일 전체 Precision 90% · Recall 71% · mAP 0.618 · NDS 0.619(프레임 162개)', /Precision 90% ?· ?Recall 71% ?· ?mAP 0\.618 ?· ?NDS 0\.619/.test(d), (/SCENES IN THIS FILE.{0,120}/.exec(d) || [''])[0]);
  g.fact('3D 화면의 이름표: + MODEL BOXES', /LIDAR · MEASURED 3D \+ MODEL BOXES/.test(await g.text(page, 'section[aria-label="3D view"]', 100)), null);
  await g.shoot(page, 'upload-result', {
    marks: [
      [1, { sel: 'header *', text: 'SYNTHETIC This scene Precision \\d+% Recall \\d+%$' }, { pad: 2, pos: 'l' }],
      [2, { sel: 'button', text: '^0\\.5$' }, { pos: 'tr' }],
      [3, 'section[aria-label="3D view"]'],
      [4, { sel: `${DETAILS} *`, text: '^합성 파일입니다' }, { pos: 'tr' }],
    ],
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(6000);
  await page.getByRole('button', { name: 'Evaluate', exact: true }).first().click();
  await page.waitForTimeout(4000);
  g.fact('새로 고치면 올린 결과는 사라지고 yolov8n으로 돌아온다', /yolov8n This scene Precision 77% Recall 68%/.test(await g.head(page)), (await g.head(page)).slice(-60));
  fs.rmSync(dir, { recursive: true, force: true });
  await context.close();
};
