// Section 10 — can the result be trusted: the report (conditions, total, per drive, day vs night at
// the same distance, unconfirmed false alarms) and the sample check (estimate and range).
const DIALOG = '[role="dialog"]';
const DETAILS = 'section[aria-label="Details"]';

module.exports = async (g) => {
  const { context, page } = await g.open();
  await page.getByRole('button', { name: 'Evaluate', exact: true }).first().click();
  await page.waitForTimeout(5000);
  await page.locator('header button', { hasText: 'Report' }).click();
  await page.waitForSelector(DIALOG);
  await page.waitForTimeout(1200);
  const r = await g.text(page, DIALOG, 6000);
  g.fact('보고서는 장면 10개 전부 · 프레임 404개 · 사진 2,424장', /장면 10개 전부 · 프레임 404개 · 사진 2,424장/.test(r), null);
  g.fact('조건부터 말한다: yolov8n · no fine-tuning · input 1280 · score ≥ 0.25 · IoU ≥ 0.3, 라벨은 투영한 3D 박스(대략적)', /Measured with yolov8n no fine-tuning input 1280 score ≥ 0\.25 IoU ≥ 0\.3 라벨 = 사진에 투영한 3D 박스\(대략적인 위치\)/.test(r), null);
  g.fact('TOTAL: Precision 65.7%(10,240개 중 6,726개), Recall 56.0%(12,018개 중 6,726개)', /TOTAL Precision 65\.7% 모델 박스 10,240개 중 6,726개가 라벨과 맞음 Recall 56\.0% 라벨 12,018개 중 6,726개를 찾음/.test(r) && (6726 / 10240 * 100).toFixed(1) === '65.7' && (6726 / 12018 * 100).toFixed(1) === '56.0', null);
  g.fact('라벨 12,018개는 서로 다른 물체 654개가 여러 번 찍힌 것, 주행 8번', /라벨 12,018개는 서로 다른 물체 654개가 0\.5초 간격으로 여러 번 찍힌 것입니다\. 모두 주행 8번에서 나왔습니다/.test(r), null);
  g.fact('"모델의 성능"이 아니라고 말한다', /이 데이터와 이 규칙에서 나온 값이지 “모델의 성능”이 아닙니다/.test(r), null);
  g.fact('헛짚음 3,514개 중 1,452개(41%)는 근처에 라벨이 없고, 아직 아무도 확인하지 않았다', /헛짚음 3,514개 중 1,452개\(41%\)는 근처에 어떤 라벨도 없습니다/.test(r) && /아직 아무도 확인하지 않았습니다\. 그래서 실제 Precision은 더 높을 수 있지만, 얼마나 높은지는 모릅니다/.test(r) && Math.round(1452 / 3514 * 100) === 41, null);
  g.fact('낮 Recall 64.1%(주행 7번), 밤 32.7%(주행 1번, 하룻밤 한 곳)', /낮: 주행 7번, Recall 64\.1% \(5,711 \/ 8,916\)\. 밤: 주행 1번\(장면 3개\), Recall 32\.7% \(1,015 \/ 3,102\)\. 하룻밤, 한 곳의 자료입니다/.test(r), null);
  g.fact('거리를 낮과 맞추면 밤은 33.9%: 거리로 설명되는 차이는 1.2%p, 나머지 원인은 이 표로 알 수 없다', /31\.4%p 차이입니다\. 거리 조건을 낮과 똑같이 맞추면 밤은 33\.9%입니다\. 즉, 거리로 설명되는 차이는 1\.2%p입니다/.test(r) && /나머지 차이의 원인은 이 표로 알 수 없습니다/.test(r), null);
  g.fact('보고서 안에서는 기준을 바꾸지 않는다(위의 줄에서 바꾼다고 안내)', /점수와 IoU는 위의 줄에서 바꿉니다/.test(r), null);
  // The report has three columns; the first is taller than a 700px window, so the report alone is
  // taken in a 1536×1000 window (the guide's caption says so), one picture per column.
  await page.setViewportSize({ width: 1536, height: 1000 });
  await page.waitForTimeout(800);
  const column = (re) => page.evaluate((re) => {
    const d = document.querySelector('[role="dialog"]');
    const r = new RegExp(re);
    const all = [...d.querySelectorAll('*')].filter((e) => r.test(e.innerText.replace(/\s+/g, ' ').trim()));
    const el = all.filter((e) => !all.some((o) => o !== e && e.contains(o)))[0];
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.left - 4, y: b.top - 4, width: b.width + 8, height: b.height + 8 };
  }, re);
  await g.shoot(page, 'report-head', { clip: await column('^Measured with yolov8n.*대략적인 위치[)]$') });
  await g.shoot(page, 'report-total', {
    clip: await column('^TOTAL .*표본 100개 확인하기'),
    marks: [
      [1, { sel: `${DIALOG} *`, text: '^라벨 12,018개는 서로 다른 물체' }, { pos: 'tr' }],
      [2, { sel: `${DIALOG} *`, text: '^아직 확인하지 않았습니다' }, { pos: 'tr' }],
    ],
  });
  await g.shoot(page, 'report-drive', {
    clip: await column('^RECALL BY DRIVE .*하룻밤, 한 곳의 자료입니다[.]$'),
  });
  await g.shoot(page, 'report-daynight', {
    clip: await column('^DAY VS NIGHT AT THE SAME DISTANCE .*주행 한 번에서 나왔습니다[.]$'),
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await page.setViewportSize({ width: 1536, height: 700 });
  await page.waitForTimeout(800);
  g.fact('Esc로 보고서를 닫는다', (await page.locator(DIALOG).count()) === 0, null);

  // The sample check.
  await page.getByRole('button', { name: /Sample check/ }).first().click();
  await page.waitForTimeout(4000);
  const bar = await g.bar(page);
  g.fact('Sample check: 근처에 라벨이 없는 헛짚음 1,452개 중 무작위 100개, 언제나 같은 박스', /근처에 라벨이 없는 헛짚음 1,452개 중 무작위 100개/.test(bar) && /언제나 같은 박스/.test(bar), bar);
  const p0 = await g.text(page, DETAILS, 600);
  g.fact('첫 표본: scene-0757 · 프레임 31 · F, 모델 예측 car 0.37, "실제로 물체가 있나요?"', /100개 중 1번째 · scene-0757 · 프레임 31 · F 모델 예측: car, 점수 0\.37/.test(p0) && /이 박스와 겹치는 라벨이 없습니다\. 실제로 물체가 있나요\? A Real object R Model wrong U Unclear/.test(p0), p0.slice(0, 160));
  g.fact('판정 전에는 추정하지 않는다', /아직 판정한 것이 없어 추정할 수 없습니다/.test(p0), null);
  for (const key of ['a', 'r', 'a']) {
    await page.waitForTimeout(700);
    await page.keyboard.press(key);
    await page.waitForTimeout(700);
  }
  const p3 = await g.text(page, DETAILS, 900);
  g.fact('판정이 쌓이면 추정과 범위가 나온다(판정 3개)', /100개 중 3개 판정/.test(p3) && /\d+%/.test(p3) && /–/.test(p3), (/ESTIMATE SO FAR.*?판단 불가/.exec(p3) || [p3])[0].slice(0, 300));
  g.fact('범위의 단서: 표본 추정이지 1,452개를 다 본 것이 아니고, 같은 물체가 다음 프레임에도 나와 실제 범위는 더 넓다', /표본으로 추정한 값이지 박스 1,452개를 모두 확인한 것이 아닙니다/.test(p3) && /실제 범위는 이보다 조금 더 넓습니다/.test(p3), null);
  await page.mouse.move(900, 22);
  await g.shoot(page, 'sample', {
    marks: [
      [1, 'FILTERBAR'],
      [2, 'section[aria-label="Objects"]'],
      [3, { sel: `${DETAILS} *`, text: '^이 박스와 겹치는 라벨이 없습니다' }, { pos: 'tr' }],
      [4, { sel: `${DETAILS} *`, text: '^ESTIMATE SO FAR' }, { pos: 'tr' }],
    ],
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(3000);
  g.fact('Esc로 표본 검수에서 나온다', /^MIN SCORE/.test(await g.bar(page)), (await g.bar(page)).slice(0, 30));
  await context.close();

  // Same sample in another fresh browser.
  const again = await g.open();
  await again.page.getByRole('button', { name: 'Evaluate', exact: true }).first().click();
  await again.page.waitForTimeout(4000);
  await again.page.getByRole('button', { name: /Sample check/ }).first().click();
  await again.page.waitForTimeout(4000);
  const q = await g.text(again.page, DETAILS, 200);
  g.fact('다른 브라우저에서 열어도 첫 표본이 같다', /scene-0757 · 프레임 31 · F 모델 예측: car, 점수 0\.37/.test(q), q.slice(0, 100));
  await again.context.close();
};
