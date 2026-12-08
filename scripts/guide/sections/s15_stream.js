// Section 15 — Stream (F14): a recorded drive, replayed by the replay server and drawn as it arrives.
//
// This section needs the replay server on :9090 with the bundle of scene-0916
// (`python scripts/prep_replay.py --scenes scene-0916`, then `./gradlew bootRun` in apps/replay_server).
// Without it the first fact fails and says so.
const PANEL = '[data-part="stream-panel"]';
const DETAILS = '[data-part="stream-details"]';
const VIEW = 'section[aria-label="3D view"]';

module.exports = async (g) => {
  let server = false;
  try {
    server = (await fetch('http://localhost:9090/api/scenes')).ok;
  } catch {
    server = false;
  }
  g.fact('재생 서버가 9090번에 켜져 있다(이 절을 찍으려면 필요하다)', server, server ? 'http://localhost:9090/api/scenes 200' : '연결 안 됨');
  if (!server) return;

  const { context, page } = await g.open();
  const panel = () => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return el ? { ...el.dataset, text: el.innerText } : null;
  }, PANEL);
  const until = async (fn, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await fn()) return true;
      await page.waitForTimeout(100);
    }
    return false;
  };

  // A box picked in Review stays picked in Stream (one selection for the whole app).
  const row = page.locator('section[aria-label="Objects"] span.font-mono').first();
  const pickedId = await row.getAttribute('title');
  await row.click();
  await page.locator('[data-mode="stream"]').click();
  await until(async () => Number((await panel())?.drawnTotal) >= 1, 15000);
  await page.waitForTimeout(800);

  let p = await panel();
  g.fact('스트리밍에 들어가면 왼쪽 칸의 제목이 "스트리밍"이고, 둘째 줄에 RECORDED DRIVE와 "달리는 차의 실시간 데이터가 아닙니다"가 있다', /^스트리밍/.test(p.text) && /RECORDED DRIVE/.test(await page.locator('[data-part="stream-bar"]').innerText()) && /달리는 차의 실시간 데이터가 아닙니다/.test(await page.locator('[data-part="stream-bar"]').innerText()), p.text.slice(0, 40));
  g.fact('첫 순간에는 점이 3만 개가 넘고(키프레임 화면은 약 5천 개), 박스는 라벨 그대로(measured)다', Number(p.points) > 30000 && p.boxSource === 'measured', { points: p.points, source: p.boxSource });
  const ticks = await page.locator('[data-part="stream-timeline"]').innerText();
  g.fact('시간 막대 옆에 "라벨이 있는 순간 41개"라고 적혀 있다', /라벨이 있는 순간 41개/.test(ticks), ticks.replace(/\s+/g, ' ').slice(-60));

  await page.locator('[data-part="stream-play"]').click();
  await page.waitForTimeout(4200);
  p = await panel();
  const received = Number((p.text.match(/Received\s*\n?\s*([\d.]+) \/s/) || [0, NaN])[1]);
  g.fact('Play를 누르면 초당 약 20번 받는다(Received)', received >= 18 && received <= 22, `Received ${received} /s`);
  let note = '';
  await until(async () => {
    note = await page.locator('[data-part="view-note"]').innerText().catch(() => '');
    return /interpolated/.test(note);
  }, 3000);
  g.fact('두 라벨 사이에서는 3D 칸에 노란 표시가 "… 라벨 사이를 채운 값"이라고 말한다', /interpolated/.test(note) && /라벨 사이를 채운 값/.test(note), note);
  await page.mouse.move(900, 22);
  await g.shoot(page, 'stream', {
    marks: [
      [1, '[data-mode="stream"]', { pos: 'tr' }],
      [2, PANEL],
      [3, VIEW],
      [4, '[data-part="stream-photo"]'],
      [5, '[data-part="stream-timeline"]'],
    ],
  });

  // Pause between two labels.
  await page.locator('[data-part="stream-play"]').click();
  await page.waitForTimeout(600);
  const track = await page.locator('[data-part="stream-track"]').boundingBox();
  await page.mouse.click(track.x + track.width * 0.105, track.y + track.height / 2);
  await page.waitForTimeout(1200);
  p = await panel();
  const details = await g.text(page, DETAILS, 600);
  g.fact('Review에서 고른 물체가 Stream에서도 골라져 있다(같은 ID)', details.includes(pickedId.slice(0, 6)), details.slice(0, 80));
  g.fact('멈춘 순간이 두 라벨 사이면 오른쪽 아래 칸이 "이 순간에는 라벨이 없습니다 … 직선으로 채운 값"이라고 하고 "… 라벨로" 버튼이 있다', p.boxSource === 'interpolated' && /라벨이 없습니다/.test(details) && /직선으로 채운 값/.test(details) && (await page.locator('[data-part="stream-to-label"]').count()) === 1, details.replace(/\s+/g, ' ').slice(0, 160));
  await g.shoot(page, 'stream-box', { clip: DETAILS, pad: 6 });
  await page.locator('[data-part="stream-to-label"]').click();
  await page.waitForTimeout(1200);
  p = await panel();
  g.fact('"… 라벨로"를 누르면 라벨이 있는 순간으로 가고 박스가 measured가 된다(노란 표시가 사라진다)', p.boxSource === 'measured' && (await page.locator('[data-part="view-note"]').count()) === 0, p.boxSource);

  await page.locator('[data-mode="review"]').click();
  await page.waitForTimeout(1200);
  const back = await g.text(page, 'section[aria-label="Details"]', 300);
  g.fact('Review로 돌아가도 같은 물체가 골라져 있다', back.includes(pickedId.slice(0, 6)), back.slice(0, 60));
  await context.close();
};
