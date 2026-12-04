// Section 14 — keys not checked in an earlier section: Z (photo), [ / ] (camera), V (editor layout).
// The other keys of the table are checked in sections 3–7 and 10.
const CAM = 'section[aria-label="Camera image"]';

module.exports = async (g) => {
  const { context, page } = await g.open();
  await g.row(page, '34daad').click();
  await page.waitForTimeout(900);
  await page.mouse.move(900, 22);
  const before = await g.text(page, CAM, 80);
  await page.keyboard.press('z');
  await page.waitForTimeout(600);
  const full = await g.text(page, CAM, 80);
  await page.keyboard.press('z');
  await page.waitForTimeout(600);
  g.fact('Z: 사진을 전체 ↔ 확대로 바꾼다', /3D box projected/.test(before) && !/3D box projected/.test(full) && /3D box projected/.test(await g.text(page, CAM, 80)), { before: before.slice(0, 50), full: full.slice(0, 50) });
  const cam = async () => (await g.text(page, CAM, 30)).split(' ')[0];
  const c0 = await cam();
  await page.keyboard.press(']');
  await page.waitForTimeout(700);
  const c1 = await cam();
  await page.keyboard.press('[');
  await page.waitForTimeout(700);
  g.fact('] / [: 다음 / 앞 카메라의 사진으로 바꾼다(고른 박스는 그대로)', c1 !== c0 && (await cam()) === c0 && /34daad/.test((await g.text(page, 'section[aria-label="Objects"] li[data-selected="true"]')) || ''), { c0, c1 });
  await page.keyboard.press('e');
  await page.waitForTimeout(1500);
  const split = page.locator('button[aria-label="3D view next to the top view"]');
  const p0 = await split.getAttribute('aria-pressed');
  await page.keyboard.press('v');
  await page.waitForTimeout(900);
  const p1 = await split.getAttribute('aria-pressed');
  g.fact('V(편집 화면): 3D 화면을 위에서 본 화면 옆에 놓고 뺀다', p0 === 'false' && p1 === 'true', { p0, p1 });
  await page.keyboard.press('v');
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await context.close();
};
