// Section 8 — reading the scoring: found / missed / false alarm / not scored, the reason line,
// the photo's two kinds of box, the 3D view's colours.
const LIST = 'section[aria-label="Objects"]';
const DETAILS = 'section[aria-label="Details"]';
const CAM = 'section[aria-label="Camera image"]';
const VIEW = 'section[aria-label="3D view"]';

module.exports = async (g) => {
  const { context, page } = await g.open();
  await page.getByRole('button', { name: 'Evaluate', exact: true }).first().click();
  await page.waitForTimeout(5000);
  const head = await g.head(page);
  g.fact('Evaluate의 맨 위 줄: 모델 yolov8n, 이 장면의 Precision 77% · Recall 68%', /yolov8n This scene Precision 77% Recall 68%/.test(head), head);
  const list = await g.text(page, LIST, 400);
  g.fact('목록은 지금 보는 사진 한 장(F)의 결과 13개이고, 다른 사진의 것은 "+ 27개 이 사진에 없음"으로 접혀 있다', /^RESULTS ?13 F photo/.test(list) && /\+ 27개 이 사진에 없음/.test(list), list.slice(0, 80));
  const details = await g.text(page, DETAILS, 6000);
  g.fact('패널의 Frame 1 줄: 23 missed · 5 false alarms · 21 found · 7 not scored(사진 6장의 합)', /Frame 1 23 missed 5 false alarms 21 found 7 not scored/.test(details), (/Frame 1 [^A-Z]*?not scored/.exec(details) || [''])[0]);
  const legend3d = await g.text(page, VIEW, 300);
  g.fact('3D 화면의 범례: 어느 카메라든 찾음 / 모두 놓침 / 채점 제외', /어느 카메라든 찾음 모두 놓침 채점 제외/.test(legend3d), legend3d.slice(0, 80));
  const cam = await g.text(page, CAM, 200);
  g.fact('사진의 범례: 모델 / 라벨 · 대략적(3D 박스 투영)', /모델 라벨 · 대략적\(3D 박스 투영\)/.test(cam), cam);
  g.fact('찾음의 기준을 패널이 말한다(같은 클래스, 점수 0.25 이상, IoU 0.3 이상)', /찾음의 기준: 클래스가 같고, 점수가 0\.25 이상이고, 라벨과의 IoU가 0\.3 이상인 모델 박스가 있어야 합니다/.test(details), null);
  g.fact('40%보다 적게 보이는 라벨은 채점하지 않는다고 패널이 말한다', /40%보다 적게 보이는 라벨은 채점하지 않습니다/.test(details), null);
  g.fact('사진의 라벨 박스는 3D 박스를 투영한 대략적인 위치라고 패널이 말한다', /라벨 박스는 대략적인 위치입니다\. nuScenes의 3D 박스를 사진에 투영한 것이라 실제 물체보다 넉넉합니다/.test(details), null);

  // A missed label and a found one.
  await g.row(page, '68d411').click();
  await page.waitForTimeout(900);
  await page.mouse.move(900, 22);
  await page.waitForTimeout(300);
  const missed = await g.text(page, DETAILS, 200);
  g.fact('놓친 라벨을 고르면 이유 한 줄: 가장 가까운 모델 박스와 그것이 세지 않은 까닭', /Missed person · 19 m · 보이는 정도 40–60% 가장 가까운 모델 박스: person 0\.84 · IoU 0\.84 — 이미 다른 라벨과 짝지어졌습니다/.test(missed), missed.slice(0, 160));
  await g.shoot(page, 'eval', {
    marks: [
      [1, { sel: 'header *', text: 'This scene Precision 77% Recall 68%$' }, { pad: 2 }],
      [2, 'FILTERBAR'],
      [3, LIST],
      [4, { sel: `${VIEW} *`, text: '^어느 카메라든 찾음 모두 놓침 채점 제외' }],
      [5, CAM],
      [6, { sel: `${DETAILS} *`, text: '^Missed person · 19 m' }],
    ],
  });
  await g.row(page, '89eaf7').click();
  await page.waitForTimeout(900);
  const found = await g.text(page, DETAILS, 200);
  g.fact('찾은 라벨을 고르면 짝지어진 모델 박스의 점수와 IoU가 나온다', /^EVALUATION .*?Found person/.test(found) && /IoU 0\.\d+/.test(found), found.slice(0, 160));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // The four chips: show only one kind.
  const chips = await page.locator(`${LIST} [aria-pressed]`).evaluateAll((bs) => bs.map((b) => `${b.getAttribute('aria-label') || b.title || b.innerText}`.replace(/\s+/g, ' ').slice(0, 60)));
  g.fact('목록 위의 Show only 칩 넷(놓침 · 헛짚음 · 찾음 · 채점 제외)', chips.length >= 4, chips);
  await page.locator(`${LIST} [aria-pressed]`).first().click();
  await page.waitForTimeout(800);
  const only = await page.locator(`${LIST} li`).evaluateAll((lis) => lis.map((li) => li.innerText.replace(/\s+/g, ' ').trim()).filter((t) => / m /.test(t)));
  g.fact('칩(Missed: 10)을 누르면 목록에 놓침 10줄만 남는다(점수 없는 줄)', only.length === 10 && only.every((t) => / — /.test(t)), only.length);
  await page.locator(`${LIST} [aria-pressed]`).first().click();
  await page.waitForTimeout(500);
  await context.close();
};
