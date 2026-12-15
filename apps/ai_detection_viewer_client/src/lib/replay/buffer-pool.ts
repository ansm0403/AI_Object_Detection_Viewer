/**
 * F14 — sweep마다 새 버퍼를 만드는 대신, Web Worker와 화면 스레드 사이를 오가며
 * 다시 쓰는 "정해진 수의" 점 버퍼 묶음.
 *
 * sweep 하나에는 위치 버퍼(점마다 float32 × 3)와 색 버퍼(점마다 byte × 3)가 필요하다.
 * 초당 20번 sweep마다 새로 만들면 1초에 약 10MB의 쓰레기(GC 대상)가 생긴다.
 * 그래서 이렇게 돈다:
 *
 *   worker: acquire() → 채움 → postMessage(…, [transfer])     이제 worker의 것이 아니다
 *   화면:   그것을 그리고, 다 쓰면 돌려보낸다
 *   worker: release() → 다시 빈 버퍼
 *
 * (ArrayBuffer를 transfer로 넘기면 복사 없이 소유권만 옮겨 간다. 보낸 쪽의
 * 참조는 비게 된다 — "detached".)
 *
 * 이 풀은 흐름 조절 장치이기도 하다. 절대 늘어나지 않는다: 모든 쌍이 나가 있으면
 * (화면이 아직 하나도 돌려주지 않았으면) `acquire()`가 null을 돌려주고 worker는
 * 기다린다 — 그동안 `Inbox`에서는 새 sweep이 기다리던 sweep을 밀어낸다. 그래서
 * 화면이 느리면 sweep이 버려질 뿐, 메모리가 늘어나지는 않는다.
 *
 * 순수 코드: worker API를 쓰지 않는다. 스레드 안전하지 않다(한 스레드 안에서만 쓴다).
 */

export type PointBuffers = {
  /** 점마다 x, y, z. byteLength = capacity * 12. */
  positions: ArrayBuffer;
  /** 점마다 r, g, b. byteLength = capacity * 3. */
  colors: ArrayBuffer;
};

export class BufferPool {
  private readonly free: PointBuffers[] = [];
  private readonly positionsBytes: number;
  private readonly colorsBytes: number;
  private out = 0;

  /**
   * @param pairs     동시에 있을 수 있는 sweep의 수(worker가 채우는 중 + 가는 중 + 화면에 있는 것)
   * @param capacity  버퍼 하나에 담을 수 있는 점의 수
   */
  constructor(
    readonly pairs: number,
    readonly capacity: number,
  ) {
    this.positionsBytes = capacity * 3 * Float32Array.BYTES_PER_ELEMENT;
    this.colorsBytes = capacity * 3;
    for (let i = 0; i < pairs; i += 1) {
      this.free.push({ // 처음에 한 번만 만든다. 이 뒤로 새 버퍼는 만들지 않는다
        positions: new ArrayBuffer(this.positionsBytes),
        colors: new ArrayBuffer(this.colorsBytes),
      });
    }
  }

  /** 빈 버퍼 한 쌍. 모두 나가 있으면 null(→ 호출한 쪽은 기다린다). 새로 만들지 않는다. */
  acquire(): PointBuffers | null {
    const pair = this.free.pop();
    if (!pair) return null;
    this.out += 1;
    return pair;
  }

  /**
   * 한 쌍을 돌려받는다. 쓸 수 있는 우리 버퍼가 아니면 false를 돌려주고 무시한다:
   * 크기가 다르거나, 이미 다른 곳으로 넘겨진 버퍼(detached 버퍼는 byteLength가 0).
   * 이런 것을 거절해야 다른 곳의 버그가 쓸모없는 버퍼를 돌게 만들지
   * 못한다.
   */
  release(pair: PointBuffers): boolean {
    if (
      pair.positions.byteLength !== this.positionsBytes ||
      pair.colors.byteLength !== this.colorsBytes ||
      this.out === 0
    ) {
      return false;
    }
    this.out -= 1;
    this.free.push(pair);
    return true;
  }

  available(): number {
    return this.free.length;
  }

  /** 지금 나가 있는 쌍의 수(내주고 아직 돌려받지 않은 것). */
  outstanding(): number {
    return this.out;
  }

  /** 이 풀이 가진 전체 바이트(버퍼가 지금 어디에 있든). 고정된 값이다. */
  bytes(): number {
    return this.pairs * (this.positionsBytes + this.colorsBytes);
  }
}
