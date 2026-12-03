import { makeRng } from '@/lib/geometry/pointcloud-generator';

/**
 * (F7.5) 재현 가능한 무작위 표본을 뽑는다.
 *
 * 표본(SAMPLE)은 더 큰 집합(모집단, POPULATION)에서 무작위로
 * 고른 일부다. 전체 대신 그 일부를 살펴본다. 여기서는 근처에
 * 라벨이 없는 헛짚음 1,452개 중 100개다. 표본에서 본 비율이
 * 전체에 대해 무언가를 말해 주려면 모든 항목이 뽑힐 확률이
 * 같았어야 한다. 사람이 "흥미로운" 박스를 고르면 안 된다.
 *
 * 뽑는 방법: 순서가 고정된 모집단을 시드가 있는 난수 생성기로
 * 한 번만 섞는다. 크기 N의 표본은 그렇게 섞은 순서의 첫 N개다.
 *  - 모집단과 시드가 같으면 → 언제 어느 컴퓨터에서든
 *    순서가 같다. 앱을 다시 열어도 같은 표본이 나온다.
 *  - 무작위 순서의 첫 N개는 크기 N의 단순 무작위 표본이다.
 *    그래서 200개짜리 표본은 100개짜리 표본으로 시작한다.
 *    표본을 늘려도 이미 내린 판정이 모두 유지된다.
 */

/** 앱이 쓰는 단 하나의 시드. 표본의 정의에 속하고, 내보내기 파일에도 적힌다. */
export const SAMPLE_SEED = 20261127;

/**
 * `items`를 시드로 정한 무작위 순서로 돌려준다(Fisher–Yates 셔플). 입력은
 * 바꾸지 않는다. 결정적이다. 결과는 항목의 순서와 `seed`에만 좌우된다.
 */
export function drawOrder<T>(items: readonly T[], seed: number = SAMPLE_SEED): T[] {
  const order = [...items];
  const random = makeRng(seed);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** 크기가 `size`인 표본: 뽑은 순서의 첫 `size`개(그보다 적으면 전부). */
export function sampleOf<T>(order: readonly T[], size: number): T[] {
  const n = Number.isFinite(size) ? Math.max(0, Math.floor(size)) : 0;
  return order.slice(0, n);
}
