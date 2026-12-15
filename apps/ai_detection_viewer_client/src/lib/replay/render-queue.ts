/**
 * F14 — 화면 스레드에서 "그려지기를 기다리는 sweep 한 장"을 담는 칸.
 *
 * Worker는 sweep이 오는 대로 넘겨 주고, 3D 화면은 디스플레이 프레임마다 한 번 그린다.
 * 보통은 화면이 더 빠르다(초당 60번 대 20번). 그렇지 못할 때 — 느린 컴퓨터, 바쁜 순간 —
 * 앞의 sweep이 그려지기 전에 다음 sweep이 도착한다. 둘을 차례로 그리면 한 프레임 동안
 * 지난 순간을 보여 주고 그만큼 뒤처진다. 그래서 새 sweep이 기다리던 것을 밀어내고
 * 그 자리를 차지한다(쌓지 않는다). 밀려난 sweep의 버퍼는 곧바로 Worker의 버퍼 풀로
 * 돌아가고, 여기서 "화면이 버린 수"로 센다.
 *
 * sweep의 타입을 제네릭으로 두어 평범한 값으로 테스트한다. 순수 코드다.
 */
export class RenderQueue<Sweep> {
  private waiting: Sweep | null = null;
  private dropped = 0;

  /**
   * sweep 하나가 도착했다. 밀어낸 sweep을 돌려준다(부른 쪽이 그 버퍼를 풀에
   * 돌려준다). 기다리던 것이 없었으면 null.
   */
  offer(sweep: Sweep): Sweep | null {
    const replaced = this.waiting;
    this.waiting = sweep;
    if (replaced !== null) this.dropped += 1;
    return replaced;
  }

  /** 지금 그릴 sweep. 기다리는 것이 없으면 null. */
  take(): Sweep | null {
    const sweep = this.waiting;
    this.waiting = null;
    return sweep;
  }

  /**
   * 세지 않고 칸을 비운다(이동했을 때: 기다리던 sweep은 떠나온 순간의 것이다).
   * 버퍼를 돌려줄 수 있게, 비운 것을 돌려준다.
   */
  clear(): Sweep | null {
    return this.take();
  }

  /** 그려지기 전에 밀려난 sweep의 수. */
  droppedCount(): number {
    return this.dropped;
  }
}
