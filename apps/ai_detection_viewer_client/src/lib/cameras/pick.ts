import type { Detection2D, Frame } from '@/lib/types';
import { cameraViews } from './views';

/**
 * (F6) 한 물체를 볼 때 어느 카메라를 보여 줄지.
 *
 * 이웃한 카메라는 시야의 가장자리가 조금 겹친다. 그래서
 * 그 자리의 물체는 사진 두 장에 찍히고, 보통 한쪽에는
 * 온전히, 다른 쪽에는 이미지 테두리에 잘려 나온다.
 * 박스를 대조할 사진은 물체가 더 많이 보이는 쪽이다.
 */

/**
 * 투영한 박스가 사진 안에 얼마나 들어와 있는지, 0–1.
 *
 * `bbox`는 투영한 꼭짓점 8개를 감싸는 사각형을 이미지에 맞춰
 * 자른 것이고, `corners`는 자르지 않은 그 8개의 점이다. 두
 * 넓이의 비율이 사진에 실제로 담긴 박스의 비율이다. 1 = 전부
 * 보임, 0.2 = 5분의 4가 이미지 가장자리 밖에 있음.
 *
 * 꼭짓점이 없는 박스(손으로 그린 2D 박스나 F4 이전에 준비한 데이터)는
 * 전부 보이는 것으로 친다. 잘렸다고 볼 근거가 없기 때문이다.
 */
export function visibleFraction(detection: Detection2D): number {
  const corners = detection.corners;
  if (!corners || corners.length === 0) return 1;
  let minU = Infinity;
  let minV = Infinity;
  let maxU = -Infinity;
  let maxV = -Infinity;
  for (const [u, v] of corners) {
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const fullArea = (maxU - minU) * (maxV - minV);
  const { width, height } = detection.bbox;
  if (!(fullArea > 0) || !(width > 0) || !(height > 0)) return 0;
  // 1을 넘지 않게 한다. 반올림 오차로 온전한 박스끼리 순위가 갈리면 안 된다.
  return Math.min(1, (width * height) / fullArea);
}

type Ranked = { name: string; fraction: number; area: number; order: number };

/** 잘 보이는 순서: 보이는 비율이 큰 쪽, 그다음 이미지에서 더 큰 쪽, 그다음 카메라 순서. */
const byBestView = (a: Ranked, b: Ranked) =>
  b.fraction - a.fraction || b.area - a.area || a.order - b.order;

const rank = (name: string, detection: Detection2D, order: number): Ranked => ({
  name,
  fraction: visibleFraction(detection),
  area: detection.bbox.width * detection.bbox.height,
  order,
});

/**
 * 한 물체를 보는 카메라들. 잘 보이는 순서다. 박스가 가장 많이
 * 보이는 카메라가 먼저이고(`visibleFraction`), 같으면
 * 이미지에서 박스가 더 큰 쪽, 그다음은 프레임의 카메라 순서다.
 *
 * 어느 카메라에도 안 보이면 빈 배열이다. 첫 번째 항목이 박스를
 * 대조할 사진이고, 목록과 라벨도 이 순서로 이름을 보여 준다.
 */
export function camerasByBestView(frame: Frame, objectId: string): string[] {
  const ranked: Ranked[] = [];
  cameraViews(frame).forEach((view, order) => {
    const detection = view.detections2D.find((d) => d.id === objectId);
    if (detection) ranked.push(rank(view.name, detection, order));
  });
  return ranked.sort(byBestView).map((r) => r.name);
}

/**
 * 카메라에 보이는 프레임의 모든 물체에 대해 `camerasByBestView`를
 * 한 번에 구한다. 행마다 답이 필요한 목록에서 쓴다.
 */
export function bestViewsByObject(frame: Frame): Map<string, string[]> {
  const ranked = new Map<string, Ranked[]>();
  cameraViews(frame).forEach((view, order) => {
    for (const detection of view.detections2D) {
      const entry = rank(view.name, detection, order);
      const list = ranked.get(detection.id);
      if (list) list.push(entry);
      else ranked.set(detection.id, [entry]);
    }
  });
  const names = new Map<string, string[]>();
  for (const [id, list] of ranked) names.set(id, list.sort(byBestView).map((r) => r.name));
  return names;
}

/**
 * 지금 보여 주는 카메라가 있을 때, `objectId`를 위해 화면에 띄울 카메라.
 *
 *  1. 물체가 없거나 어느 카메라에도 안 보이면 → `current` 유지(찾아볼 것이 없다).
 *  2. `current`에 보이면 → `current` 유지. 박스가 이미 보이는데 사용자가
 *     보던 사진이 바뀌면 안 된다. 이웃한 카메라가 더 많이 보여 주더라도 그렇다.
 *  3. 그 밖에는 가장 잘 보이는 카메라(`camerasByBestView`).
 *
 * 이 프레임의 카메라 이름을 돌려주거나 `current`를 그대로 돌려준다(`null`이거나
 * 프레임에 없는 이름일 수도 있다. 그때 무엇을 쓸지는 호출하는 쪽이 정한다).
 * 순수 함수: 선택이나 프레임이 바뀔 때 페이지가 호출한다.
 */
export function pickCamera(
  frame: Frame,
  objectId: string | null | undefined,
  current: string | null,
): string | null {
  if (!objectId) return current;
  const seeing = camerasByBestView(frame, objectId);
  if (seeing.length === 0) return current;
  return current !== null && seeing.includes(current) ? current : seeing[0];
}

/**
 * 카메라가 늘어선 줄에서 `current`의 옆 카메라(`direction` +1 =
 * 오른쪽, −1 = 왼쪽). 줄의 양 끝은 이어져 있다. 카메라가 차를 빙
 * 둘러 서 있으므로, 마지막에서 오른쪽으로 가면 첫 번째가 나온다.
 *
 * `current`가 줄에 없으면 → +1은 첫 번째 카메라,
 * −1은 마지막 카메라. 줄이 비어 있으면 → `null`.
 */
export function stepCamera(
  row: readonly string[],
  current: string | null,
  direction: 1 | -1,
): string | null {
  if (row.length === 0) return null;
  const index = current === null ? -1 : row.indexOf(current);
  if (index === -1) return direction === 1 ? row[0] : row[row.length - 1];
  return row[(index + direction + row.length) % row.length];
}
