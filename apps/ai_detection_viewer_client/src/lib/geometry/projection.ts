import * as THREE from 'three';
import type { Detection2D } from '@/lib/types';
import { quatNuToThree, type Pose, type QuatXYZW, type Vec3 } from './transforms';

/**
 * nuScenes 연동을 위한 3D → 2D 투영(F2).
 *
 * nuScenes의 핵심 주석(annotation)은 3D뿐이고 2D 박스가 없다. 2D↔3D 선택
 * 동기화라는 이 앱의 특징을 지키기 위해, 각 3D 박스를 카메라 이미지에
 * 투영하고 투영된 꼭짓점 8개를 감싸는 축 정렬 사각형(AABB)을 2D 박스로
 * 쓴다. 투영된 2D 박스는 3D 박스와 같은 `instance` 주석에서 나오므로
 * 둘은 id 하나를 함께 쓴다(Immutable Rule #1). 그 연결은 파서가 한다.
 *
 * 여기의 모든 계산은 nuScenes의 물리 좌표 규약을 따른다(ego 좌표계는 z가
 * 위). `transforms.ts`의 렌더링용 축 변환(z-up→y-up)을 투영 전에 적용하면 안
 * 된다. 카메라의 내부 / 외부 파라미터가 이 규약으로 정의돼 있기 때문이다.
 *
 * 순수 계산(Immutable Rule #3 — React / Zustand 없음). 안에서는 Three.js의
 * 수학 클래스를 쓰지만, 밖으로는 일반 숫자와 `Detection2D['bbox']`만 내보낸다.
 *
 * 카메라 광학 좌표계(nuScenes): x→오른쪽, y→아래,
 * z→앞쪽(장면 안쪽). 그래서 카메라 앞에 있는 점은 z > 0이다.
 */

/** 3×3 카메라 내부 파라미터 행렬 K. 행 우선(row-major). */
export type Intrinsic = [
  [number, number, number],
  [number, number, number],
  [number, number, number],
];

export type PixelProjection = {
  /** 가로 픽셀 좌표(`inFront`일 때만 의미가 있다). */
  u: number;
  /** 세로 픽셀 좌표(`inFront`일 때만 의미가 있다). */
  v: number;
  /** 카메라 앞쪽으로의 거리, 미터(광학 좌표계의 z). */
  depth: number;
  /** 점이 카메라 앞에 있으면 true (depth > 0). */
  inFront: boolean;
};

/**
 * EGO 좌표의 점(물리) → 카메라 광학 좌표계:  p_cam = R_sensor⁻¹ · (p_ego − t_sensor).
 * "자식 좌표계로 들어가는" 계산은 `globalToEgo`와 같고, 여기서는 ego→sensor다.
 */
export function egoToCamera(pEgo: Vec3, sensor: Pose): Vec3 {
  const p = new THREE.Vector3(pEgo[0], pEgo[1], pEgo[2]);
  const t = new THREE.Vector3(
    sensor.translation[0],
    sensor.translation[1],
    sensor.translation[2],
  );
  const xyzw = quatNuToThree(sensor.rotation);
  const qInv = new THREE.Quaternion(xyzw[0], xyzw[1], xyzw[2], xyzw[3]).invert();
  p.sub(t).applyQuaternion(qInv);
  return [p.x, p.y, p.z];
}

/**
 * 카메라 좌표계의 점 → 내부 파라미터 행렬로 픽셀을 구한다:
 *   [u_h, v_h, w_h]ᵀ = K · p_cam,   pixel = (u_h / w_h, v_h / w_h).
 * `inFront`는 광학 좌표계의 깊이(z)로 정한다. 그래서 K와 상관없이 카메라 뒤의
 * 점은 표시가 되고, 호출하는 쪽이 그것을 보고 걸러 낸다(그때 u/v는 의미가 없다).
 */
export function cameraToPixel(pCam: Vec3, K: Intrinsic): PixelProjection {
  const [x, y, z] = pCam;
  const uh = K[0][0] * x + K[0][1] * y + K[0][2] * z;
  const vh = K[1][0] * x + K[1][1] * y + K[1][2] * z;
  const wh = K[2][0] * x + K[2][1] * y + K[2][2] * z;
  return { u: uh / wh, v: vh / wh, depth: z, inFront: z > 0 };
}

/**
 * 박스의 꼭짓점 8개. EGO 좌표계의 중심, 로컬 축 기준 크기
 * [l, w, h](`nuSizeToLocal` 참고), EGO 방향 쿼터니언 [x, y, z, w]로 구한다.
 *
 * 꼭짓점의 순서도 약속의 일부다(F4가 이 순서로 박스의 모서리를
 * 그린다). 꼭짓점 인덱스 = 4·ix + 2·iy + iz이고, 각 i는 그 로컬
 * 축의 − 쪽이면 0, + 쪽이면 1이다(x = 길이 / 진행 방향, y = 너비,
 * z = 높이). 그래서 꼭짓점 4–7이 +x 면, 곧 박스의 앞면이다. 아래의
 * `BOX_EDGES`와 `BOX_FRONT_FACE`는 이 순서를 전제로 쓰였다.
 */
export function boxCornersEgo(
  center: Vec3,
  localSize: Vec3,
  quat: QuatXYZW,
): Vec3[] {
  const [l, w, h] = localSize;
  const q = new THREE.Quaternion(quat[0], quat[1], quat[2], quat[3]);
  const c = new THREE.Vector3(center[0], center[1], center[2]);
  const corners: Vec3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = new THREE.Vector3((sx * l) / 2, (sy * w) / 2, (sz * h) / 2)
          .applyQuaternion(q)
          .add(c);
        corners.push([p.x, p.y, p.z]);
      }
    }
  }
  return corners;
}

/**
 * 박스의 모서리 12개를 꼭짓점 인덱스 쌍으로 나타낸 것(`boxCornersEgo`의
 * 순서). 세 축의 비트 중 정확히 하나만 다른 두 꼭짓점이 모서리 하나를 이룬다.
 */
export const BOX_EDGES: ReadonlyArray<readonly [number, number]> = [
  // z 방향(높이)
  [0, 1], [2, 3], [4, 5], [6, 7],
  // y 방향(너비)
  [0, 2], [1, 3], [4, 6], [5, 7],
  // x 방향(길이)
  [0, 4], [1, 5], [2, 6], [3, 7],
];

/**
 * 앞면(+x, 진행 방향 쪽)을 닫힌 고리 모양의 꼭짓점 인덱스로 나타낸 것.
 * 이 면을 다른 모서리와 다르게 그리면 박스가 어느 쪽을 향하는지 보인다.
 */
export const BOX_FRONT_FACE: readonly [number, number, number, number] = [4, 5, 7, 6];

/**
 * (F4) EGO 좌표계의 박스 꼭짓점을 픽셀 좌표로 투영한다. 꼭짓점
 * 순서를 지키므로, 호출하는 쪽이 감싸는 사각형만이 아니라
 * 투영된 3D 박스 자체(모서리 12개)를 사진 위에 그릴 수 있다.
 *
 * 꼭짓점이 하나라도 카메라 평면 위나 뒤에 있으면 `null`을
 * 돌려준다. 그런 꼭짓점으로 선을 그으면 엉뚱한 자리에 그려지기
 * 때문이다. 픽셀은 이미지 안으로 자르지 않는다. 이미지 가장자리에
 * 걸린 박스도 원래 모양을 지키고, 자르는 일은 뷰어가 한다.
 */
export function projectBoxCorners(
  corners: Vec3[],
  sensor: Pose,
  K: Intrinsic,
): [number, number][] | null {
  const pixels: [number, number][] = [];
  for (const corner of corners) {
    const pixel = cameraToPixel(egoToCamera(corner, sensor), K);
    if (!pixel.inFront) return null;
    pixels.push([pixel.u, pixel.v]);
  }
  return pixels;
}

/**
 * EGO 좌표계의 박스 꼭짓점을 카메라 이미지에 투영하고, 감싸는 사각형(AABB)을
 * `Detection2D['bbox']`로 돌려준다. 쓸 수 있는 2D 박스가 없으면 `null`이다.
 *   - 꼭짓점이 하나라도 카메라 뒤에 있으면(depth ≤ 0) → null (3D 박스는 그대로 그린다).
 *   - 이미지 범위로 자른 AABB가 비어 있으면(완전히 화면 밖) → null.
 * 이렇게 자르면 이미지 가장자리에 걸친 박스는
 * 남고, 완전히 이미지 밖에 있는 박스는 버려진다.
 */
export function projectCornersToBbox(
  corners: Vec3[],
  sensor: Pose,
  K: Intrinsic,
  imageWidth: number,
  imageHeight: number,
): Detection2D['bbox'] | null {
  let minU = Infinity;
  let minV = Infinity;
  let maxU = -Infinity;
  let maxV = -Infinity;

  for (const corner of corners) {
    const pixel = cameraToPixel(egoToCamera(corner, sensor), K);
    if (!pixel.inFront) return null;
    minU = Math.min(minU, pixel.u);
    maxU = Math.max(maxU, pixel.u);
    minV = Math.min(minV, pixel.v);
    maxV = Math.max(maxV, pixel.v);
  }

  const x0 = Math.max(0, minU);
  const y0 = Math.max(0, minV);
  const x1 = Math.min(imageWidth, maxU);
  const y1 = Math.min(imageHeight, maxV);
  if (x1 <= x0 || y1 <= y0) return null; // 완전히 화면 밖이거나 넓이가 없는 경우

  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
