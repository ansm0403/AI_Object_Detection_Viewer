import * as THREE from 'three';
import type { Detection3D, Point3D } from '@/lib/types';
import type { BevPoint } from './bev';
import { isValidBoxValues, normalizeAngle, type BoxValues } from './box';
import { MAX_BOX_SIZE, MAX_LIFT, MIN_BOX_SIZE } from './gestures';
import { MAX_METRES_PER_PIXEL, MIN_METRES_PER_PIXEL, type BevView, type PixelSize } from './view';

/**
 * 수정 중인 박스의 옆 화면과 앞 화면(F11).
 *
 * 위에서 본 화면으로는 높이를 볼 수 없지만 이 두 화면으로는 볼 수
 * 있다. 평면도 옆의 입면도처럼, 박스 하나를 옆과 앞에서 바라본다.
 *
 *  - 옆 화면: 박스의 오른쪽에서 본다. 가로 = 박스의
 *            길이(length)이고, 박스의 앞이 화면 오른쪽이다.
 *  - 앞 화면: 박스의 앞면을 마주 본다. 가로 = 박스의 너비(width)이고,
 *            박스의 왼쪽이 화면 오른쪽이다(마주 오는 차를 볼 때처럼).
 *  - 두 화면 모두 세로는 박스의 높이(height)이고 위쪽이 위다.
 *
 * 화면은 모니터의 축이 아니라 박스 자신의 축을 따른다. 비스듬히 선
 * 박스도 여기서는 똑바로 선 직사각형이고, 가로는 정확히 박스의 길이
 * 또는 너비다. nuScenes 박스는 수직축으로만 회전하므로(측정함:
 * `box.ts`) 박스의 "위"는 중력 기준의 위와 같다. 그래서 이 화면에서
 * 끌기가 알려 줄 값은 위로 몇 미터인지, 숫자 하나뿐이다.
 *
 * 화면의 점은 위에서 본 화면의 점(`BevPoint`)처럼 미터 단위의
 * `[x, y]`다. 그래서 `view.ts`의 확대 / 이동 / viewBox 계산을 함께 쓴다.
 *   x = 박스 중심에서 가로로 떨어진 거리(미터).
 *   y = 기준 박스(데이터셋의 라벨)의 중심에서 아래로 내려간
 *       거리(미터). 화면의 y가 아래로 커지므로 아래쪽이 양수다.
 * 세로의 원점은 수정 중인 박스가 아니라 라벨이다. 그래서 박스를 들어
 * 올리면 주변이 움직이는 것이 아니라 화면 안에서 박스가 움직인다.
 *
 * 순수 계산(Immutable Rule #3): React도 스토어도 DOM도 쓰지 않는다.
 */
export type ElevationKind = 'side' | 'front';

export const ELEVATION_KINDS: readonly ElevationKind[] = ['side', 'front'];

/** 화면 안의 직사각형. 화면의 점 좌표다(y가 아래로 커지므로 `top < bottom`). */
export type ElevationRect = { left: number; right: number; top: number; bottom: number };

/**
 * 화면이 바라보는 방향으로, 박스를 벗어난 점을 어디까지
 * 그릴지(앞뒤 각각, 미터). 화면은 박스 두께만큼의 얇은
 * 판(slab)만 그린다. 그러지 않으면 옆에 주차된 차와 뒤의 벽이
 * 박스 위에 겹쳐 보인다. 여유를 두는 이유는 박스가 물체보다
 * 조금 좁을 때도 물체 표면의 점이 남게 하기 위해서다.
 */
export const SLAB_MARGIN = 0.3;

/**
 * 박스가 화면에서 차지하는 직사각형.
 * @param reference 세로의 원점으로 삼는 박스(라벨).
 */
export function elevationRectOf(
  values: BoxValues,
  kind: ElevationKind,
  reference: BoxValues,
): ElevationRect {
  const [width, length, height] = values.size;
  const half = (kind === 'side' ? length : width) / 2;
  const up = values.translation[2] - reference.translation[2];
  return { left: -half, right: half, top: -(up + height / 2), bottom: -(up - height / 2) };
}

/**
 * 다른 박스(수정을 시작한 라벨)가
 * `values`의 화면에서 그리는 윤곽.
 *
 * 화면은 `values`의 축을 따라 놓인다. 다른 자리에 있거나 다르게 회전한
 * 박스는 비스듬히 보인다. 이때 보이는 것은 그 박스의 실루엣이다. 두
 * 박스의 수직축이 같으므로 실루엣도 똑바로 선 직사각형이고, 그 너비는
 * 회전한 바닥면이 화면의 가로축을 따라 차지하는 길이다. 자리와 방향이
 * 같은 박스라면 `elevationRectOf`와 같은 결과다.
 */
export function elevationSilhouetteOf(
  other: BoxValues,
  values: BoxValues,
  kind: ElevationKind,
  reference: BoxValues,
): ElevationRect {
  const [width, length, height] = other.size;
  const ax = Math.cos(values.yaw);
  const ay = Math.sin(values.yaw);
  const dx = other.translation[0] - values.translation[0];
  const dy = other.translation[1] - values.translation[1];
  // 다른 박스의 중심이 화면의 가로축에서 어디인지. 가로축은
  // 옆 화면이면 박스의 앞쪽, 앞 화면이면 박스의 왼쪽이다.
  const centre = kind === 'side' ? dx * ax + dy * ay : -dx * ay + dy * ax;
  const turn = normalizeAngle(other.yaw - values.yaw);
  const c = Math.abs(Math.cos(turn));
  const s = Math.abs(Math.sin(turn));
  const half = kind === 'side' ? (c * length + s * width) / 2 : (s * length + c * width) / 2;
  const up = other.translation[2] - reference.translation[2];
  return {
    left: centre - half,
    right: centre + half,
    top: -(up + height / 2),
    bottom: -(up - height / 2),
  };
}

/** 화면이 그리는 LiDAR 점. 그려진 박스의 중심을 기준으로 한 좌표다. */
export type SlabPoints = {
  /** `[가로, 위]` 쌍. 박스 중심에서 잰 미터 값이다(위쪽이 양수). */
  coords: number[];
  /** 점마다 박스 안에 있는지 여부. (안에 있는 점은 다른 색으로 그린다.) */
  inside: boolean[];
  /** 박스 안의 점 개수. 같은 박스의 `countInside`와 같은 값이다. */
  insideCount: number;
};

/**
 * 프레임의 점 중에서 이 박스의 화면이 그릴 점. 화면이
 * 바라보는 방향으로 박스 두께(+ `margin`)만큼의 판
 * 안에 있는 점을 골라 박스 자신의 축으로 옮긴다.
 *
 * 점과 박스는 모두 렌더 좌표계에 있다. 그 좌표계의 박스
 * 회전값에는 차의 기울기가 이미 들어 있으므로, 도로가 어떻든 세
 * 번째 축은 박스 자신의 "위"다. 점마다 하는 계산은
 * `makeInsideTest`와 같고, 비교만 하고 버리는 대신 좌표를 남긴다.
 *
 * `reach`는 점이 가로와 위아래로 얼마나 멀리까지 있어도 되는지를
 * 제한한다(박스의 면에서 잰 미터 값). 화면은 박스 주변까지만
 * 보여 주는데 한 프레임에는 점이 수천 개 있기 때문이다.
 */
export function slabPoints(
  points: readonly Point3D[],
  bbox3D: Detection3D['bbox3D'],
  kind: ElevationKind,
  { margin = SLAB_MARGIN, reach = 30 }: { margin?: number; reach?: number } = {},
): SlabPoints {
  const [cx, cy, cz] = bbox3D.center;
  const [length, width, height] = bbox3D.size;
  const r = bbox3D.rotation ?? [0, 0, 0, 1];
  const e = new THREE.Matrix4().makeRotationFromQuaternion(
    new THREE.Quaternion(r[0], r[1], r[2], r[3]).invert(),
  ).elements;
  const hx = length / 2;
  const hy = width / 2;
  const hz = height / 2;
  // 옆 화면: 박스의 왼쪽 축을 따라 바라보고 앞쪽 축을 보여
  // 준다. 앞 화면: 앞쪽 축을 따라 바라보고 왼쪽 축을 보여 준다.
  const side = kind === 'side';
  const depthLimit = (side ? hy : hx) + margin;
  const acrossLimit = (side ? hx : hy) + reach;
  const upLimit = hz + reach;
  const coords: number[] = [];
  const inside: boolean[] = [];
  let insideCount = 0;
  for (const point of points) {
    const dx = point.x - cx;
    const dy = point.y - cy;
    const dz = point.z - cz;
    // 열 우선(column-major) 4×4 행렬: 회전의 i번째 행은(e[i], e[i + 4], e[i + 8])이다.
    const front = e[0] * dx + e[4] * dy + e[8] * dz;
    const left = e[1] * dx + e[5] * dy + e[9] * dz;
    if (Math.abs(side ? left : front) > depthLimit) continue;
    const across = side ? front : left;
    if (Math.abs(across) > acrossLimit) continue;
    const up = e[2] * dx + e[6] * dy + e[10] * dz;
    if (Math.abs(up) > upLimit) continue;
    const isInside = Math.abs(front) <= hx && Math.abs(left) <= hy && Math.abs(up) <= hz;
    coords.push(across, up);
    inside.push(isInside);
    if (isInside) insideCount += 1;
  }
  return { coords, inside, insideCount };
}

/**
 * 화면을 박스에 맞출 때 박스 둘레에 비워 두는 여백(미터). 긴 변의 3분의
 * 1 정도로 하되, 0.5 m보다 작지 않게 하고(보행자가 점처럼 작아지지
 * 않도록) 1.5 m보다 크지 않게 한다(버스가 선처럼 줄어들지 않도록).
 */
const FIT_MARGIN_MIN_METRES = 0.5;
const FIT_MARGIN_MAX_METRES = 1.5;
/** 화면 높이 중 이름표와 크기 표시 줄이 차지하는 픽셀. 박스는 나머지 높이에 맞춘다. */
export const ELEVATION_RESERVED_PX = 56;

const clampScale = (value: number) =>
  Math.min(MAX_METRES_PER_PIXEL, Math.max(MIN_METRES_PER_PIXEL, value));

/** 직사각형(박스)을 가운데에 둔 화면. 박스가 무엇 위에 서 있는지 보이도록 둘레에 여유를 둔다. */
export function fitElevation(rect: ElevationRect, size: PixelSize): BevView {
  const across = rect.right - rect.left;
  const up = rect.bottom - rect.top;
  const margin = Math.min(
    FIT_MARGIN_MAX_METRES,
    Math.max(FIT_MARGIN_MIN_METRES, 0.3 * Math.max(across, up)),
  );
  const width = Math.max(1, size.width);
  const height = Math.max(40, size.height - ELEVATION_RESERVED_PX);
  const centre: BevPoint = [(rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2];
  return {
    centre,
    metresPerPixel: clampScale(Math.max((across + 2 * margin) / width, (up + 2 * margin) / height)),
  };
}

/**
 * 옆 / 앞 화면에서 잡을 수 있는 것. 이 화면들은 위에서 본 화면이
 * 보여 줄 수 없는 값만 바꾸고, 다른 값은 건드리지 않는다.
 *  - `top`:    윗면이 포인터를 따라간다. 바닥은 그대로다(높이가 바뀐다).
 *  - `bottom`: 바닥면이 포인터를 따라간다. 윗면은
 *              그대로다(높이와, 박스가 놓인 위아래 자리가 바뀐다).
 *  - `lift`:   박스 전체가 위아래로 움직인다. 크기는 그대로다.
 */
export type ElevationHandle = 'top' | 'bottom' | 'lift';

export const ELEVATION_HANDLES: readonly ElevationHandle[] = ['top', 'bottom', 'lift'];

const clampSize = (value: number) => Math.min(MAX_BOX_SIZE, Math.max(MIN_BOX_SIZE, value));

/**
 * 옆 화면이나 앞 화면에서 `handle`을
 * `metresUp`(양수 = 위)만큼 끈 뒤의 박스.
 *
 * `start`는 `dragBox`에서처럼 끌기를 시작한 순간의 박스다.
 * 그래서 출발한 자리로 되돌려 끌면 정확히 시작할 때의 박스가
 * 나온다. 한계는 숫자 칸과 같다. 높이는 0.1 … 50 m이고,
 * 바닥은 `label`의 바닥에서 위아래로 20 m를 넘지 못한다.
 * x, y, 너비, 길이, yaw는 여기서 절대 바뀌지 않는다.
 */
export function dragElevation(
  start: BoxValues,
  handle: ElevationHandle,
  metresUp: number,
  label: BoxValues,
): BoxValues {
  if (!Number.isFinite(metresUp)) return start;
  const [x, y, z] = start.translation;
  const [width, length, height] = start.size;
  const labelBottom = label.translation[2] - label.size[2] / 2;
  const lowest = labelBottom - MAX_LIFT;
  const highest = labelBottom + MAX_LIFT;
  const bottom = z - height / 2;
  const top = z + height / 2;

  let newBottom = bottom;
  let newTop = top;
  if (handle === 'top') {
    newTop = bottom + clampSize(height + metresUp);
  } else if (handle === 'bottom') {
    // 바닥은 ±20 m 범위를 벗어날 수 없고, 박스는 가장 작은
    // 박스보다 얇아지거나 가장 큰 박스보다 높아질 수 없다.
    const wanted = Math.min(highest, Math.max(lowest, bottom + metresUp));
    newBottom = top - clampSize(top - wanted);
  } else {
    newBottom = Math.min(highest, Math.max(lowest, bottom + metresUp));
    newTop = newBottom + height;
  }
  const newHeight = newTop - newBottom;
  const next: BoxValues = {
    translation: [x, y, (newTop + newBottom) / 2],
    size: [width, length, newHeight],
    yaw: start.yaw,
  };
  return isValidBoxValues(next) ? next : start;
}

/**
 * (사용 중 발견 #25) 포인터가 옆 / 앞 화면 위에 있을 때 누른 화살표 키로 움직인
 * 박스. `delta`는 그 화면에 보이는 방향 그대로다(미터, x는 오른쪽, y는 아래).
 * `nudgeBox`가 위에서 본 화면에 보이는 방향으로 한 걸음을 받는 것과 같다.
 *
 *  - 가로: 옆 화면의 오른쪽은 박스의 앞이고, 앞 화면의 오른쪽은
 *    박스의 왼쪽이다(마주 오는 차를 볼 때처럼 박스를 마주 본다).
 *  - 위 / 아래: 박스 전체를 옮긴다. 끌 때와 같은 ±20 m
 *    범위 안에서 움직인다(`dragElevation`의 `lift`).
 *
 * 크기와 방향은 절대 바뀌지 않는다. 범위를 벗어나는 걸음은 적용하지 않는다.
 */
export function nudgeInElevation(
  values: BoxValues,
  kind: ElevationKind,
  delta: BevPoint,
  label: BoxValues,
): BoxValues {
  const [across, down] = delta;
  if (!Number.isFinite(across) || !Number.isFinite(down)) return values;
  const ax = Math.cos(values.yaw);
  const ay = Math.sin(values.yaw);
  // 화면의 "오른쪽"이 실제 세계에서 향하는 방향: 박스의 앞 또는 왼쪽.
  const [ux, uy] = kind === 'side' ? [ax, ay] : [-ay, ax];
  const [x, y, z] = values.translation;
  const moved: BoxValues = { ...values, translation: [x + across * ux, y + across * uy, z] };
  return down === 0 ? moved : dragElevation(moved, 'lift', -down, label);
}
