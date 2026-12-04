// Section 9 — the numbers: Precision / Recall and what they count, the two thresholds, all scenes,
// day and night, distance and camera — and what the numbers are not.
const DETAILS = 'section[aria-label="Details"]';
const pct = (a, b) => Math.round((a / b) * 100);

module.exports = async (g) => {
  const { context, page } = await g.open();
  await page.getByRole('button', { name: 'Evaluate', exact: true }).first().click();
  await page.waitForTimeout(5000);
  await page.locator('[data-part="photo-toggle"]').click();
  await page.waitForTimeout(600);
  const d = await g.text(page, DETAILS, 8000);
  g.fact('조건 한 줄: yolov8n · no fine-tuning · input 1280 · score ≥ 0.25 · IoU ≥ 0.3', /yolov8n · no fine-tuning · input 1280 · score ≥ 0\.25 · IoU ≥ 0\.3/.test(d), null);
  g.fact('PRECISION 77% = 모델 박스 1778개 중 1364개가 라벨과 맞음', /PRECISION 77% 모델 박스 1778개 중 1364개가 라벨과 맞음/.test(d) && pct(1364, 1778) === 77, null);
  g.fact('RECALL 68% = 사진 246장의 라벨 2012개 중 1364개를 찾음', /RECALL 68% 사진 246장의 라벨 2012개 중 1364개를 찾음/.test(d) && pct(1364, 2012) === 68, null);
  const scores = await g.range(page, DETAILS, '^yolov8n · no fine-tuning', '^Frame 1 ');
  await g.shoot(page, 'eval-scores', {
    clip: scores,
    marks: [
      [1, { sel: `${DETAILS} *`, text: '^yolov8n · no fine-tuning' }, { pos: 'tr' }],
      [2, { sel: `${DETAILS} dl`, text: '^PRECISION 77%.*RECALL 68%' }, { pos: 'tr' }],
    ],
  });

  // All scenes, day and night, and the caveat under them.
  g.fact('모든 장면: 장면 10개 · 사진 2,424장, Precision 66% · Recall 56%(라벨 12,018개 중 6,726개)', /ALL SCENES 장면 10개 · 사진 2,424장 Precision 66% ?· ?Recall 56% ?라벨 12,018개 중 6,726개를 찾음/.test(d), null);
  g.fact('낮 장면 7개 · 주행 7번 Recall 64%(5,711 / 8,916), 밤 장면 3개 · 주행 1번 Recall 33%(1,015 / 3,102)', /Day 장면 7개 · 주행 7번 64% 5,711\/8,916 Night 장면 3개 · 주행 1번 33% 1,015\/3,102/.test(d) && pct(5711, 8916) === 64 && pct(1015, 3102) === 33, null);
  g.fact('그 아래 주의: 모델의 일반적인 성능이 아님 · 같은 물체가 약 20번 · 자료의 수는 주행 횟수로 · 밤은 주행 한 번 · 원인은 알 수 없음', /이 데이터와 이 규칙에서 나온 값이지 모델의 일반적인 성능이 아닙니다\. 프레임이 0\.5초 간격이라 같은 물체가 약 20번씩 나옵니다\. 그래서 자료가 몇 개인지는 주행 횟수로 봐야 합니다\. 밤 장면 3개는 모두 주행 한 번에서 나왔습니다\(하룻밤, 한 곳\)\. 낮과 밤의 차이가 왜 생겼는지는 이 값으로 알 수 없습니다\./.test(d), null);
  const all = await g.range(page, DETAILS, '^ALL SCENES', '^주행별, 거리별, 헛짚음');
  await g.shoot(page, 'eval-all', {
    clip: all,
    marks: [
      [1, { sel: `${DETAILS} *`, text: '^Day 장면 7개.*Night 장면 3개' }, { pos: 'tr' }],
      [2, { sel: `${DETAILS} *`, text: '^주행별, 거리별, 헛짚음' }, { pos: 'tr' }],
    ],
  });
  const caveat = await g.range(page, DETAILS, '^이 데이터와 이 규칙에서 나온 값이지');
  await g.shoot(page, 'eval-caveat', { clip: caveat });

  // Distance and camera.
  g.fact('거리별 Recall: 0–10 m 79% … 70–80 m 32%. 60–70 m(라벨 39개)는 56%로 앞 칸보다 높다', /0–10 m 79% 238\/301 .*?50–60 m 35% 16\/46 60–70 m 56% 22\/39 70–80 m 32% 9\/28/.test(d), null);
  g.fact('물체 기준: 1607개 중 1158개를 카메라 한 대 이상이 찾음(72%), 3D 화면의 색이 이 기준', /물체 기준: 1607개 중 1158개를 카메라 한 대 이상이 찾았습니다\(72%\)\. 3D 화면의 색이 이 기준입니다/.test(d) && pct(1158, 1607) === 72, null);
  g.fact('사진마다 따로 채점한다: 카메라 두 대에 보이는 물체는 라벨 2개', /사진마다 따로 채점합니다\. 카메라 두 대에 보이는 물체는 라벨 2개입니다/.test(d), null);
  const dist = await g.range(page, DETAILS, '^RECALL BY DISTANCE$', '^RECALL BY DISTANCE.*70–80 m 32% 9/28');
  await g.shoot(page, 'eval-distance', { clip: dist });
  const cams = await g.range(page, DETAILS, '^RECALL BY CAMERA$', '^물체 기준:');
  await g.shoot(page, 'eval-camera', {
    clip: cams,
    marks: [[1, { sel: `${DETAILS} *`, text: '^물체 기준:' }, { pos: 'tr' }]],
  });

  // The two thresholds move the numbers.
  const now = async () => (/This scene Precision (\d+)% Recall (\d+)%/.exec(await g.head(page)) || []).slice(1).map(Number);
  const base = await now();
  await page.getByRole('button', { name: '0.5', exact: true }).click();
  await page.waitForTimeout(1500);
  const iou5 = await now();
  g.fact('겹침 기준을 0.5로 올리면 Precision과 Recall이 모두 내려간다', iou5[0] < base[0] && iou5[1] < base[1], { 'IoU 0.3': base, 'IoU 0.5': iou5 });
  await page.getByRole('button', { name: '0.3', exact: true }).click();
  await page.waitForTimeout(1500);
  const slider = page.locator('input[type="range"]').first();
  await slider.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1500);
  const higher = await now();
  const barNow = await g.bar(page);
  g.fact('MIN SCORE를 올리면 Precision은 오르고 Recall은 내려간다', higher[0] > base[0] && higher[1] < base[1], { base, higher, bar: barNow.slice(0, 40) });
  await context.close();
};
