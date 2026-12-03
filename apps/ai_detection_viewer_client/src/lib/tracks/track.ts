import * as THREE from 'three';
import type { Detection3D, Frame } from '@/lib/types';
import {
  egoToGlobal,
  egoToThree,
  globalToEgo,
  threeToEgo,
  type Pose,
  type Vec3,
} from '@/lib/geometry/transforms';

/**
 * 한 물체가 장면에서 지나간 경로(F9).
 *
 * TRACK은 같은 물체의 박스를 프레임 순서대로 이은 것이다. nuScenes에서는
 * 물체의 id(`Detection3D.id`, 즉 `instance` 토큰)가 모든 프레임에서
 * 같아서 가능하다. PATH는 그 track을 한 프레임 안에 그린 것이다. 각
 * 프레임에서 박스가 있던 자리를 지금 차가 있는 곳에서 본 위치로 나타낸다.
 *
 * 변환이 필요한 이유: 프레임마다 박스 좌표는 그 순간의 차를 기준으로
 * 저장돼 있다(`lib/nuscenes/box-views`). 차는 움직인다. 배포한
 * 장면에서는 최대 250 m를 간다. 그래서 다른 프레임의 위치를 그대로
 * 가져오면 차가 움직인 만큼 어긋난다(기본 장면에서 중앙값 25 m, 최대
 * 96 m, 2026-11-30 측정). 그래서 각 위치를 그 프레임의 차 pose로 GLOBAL
 * 좌표계(지도에 고정된 좌표계)로 꺼낸 다음, 화면에 있는 프레임의 차
 * pose로 다시 들여온다. 이 네 단계는 `lib/geometry/transforms`에 이미
 * 있는 함수들이고, 여기서 새로 유도한 식은 없다.
 *
 * 경로가 말해 주는 것과 말해 주지 않는 것(Immutable Rule #6): 각
 * 점은 데이터에 있는 박스 위치다(또는 검수자가 고친 위치). 두 점
 * 사이의 선은 그 사이를 모르기 때문에 직선으로 그린 것이다.
 * 키프레임의 간격은 약 0.5초다. 물체가 실제로 지나간 길이 아니다.
 *
 * 순수 함수(Immutable Rule #3): React도 스토어도 쓰지 않는다.
 */

/** track에 속한 박스 하나의 위치. */
export type TrackPoint = {
  /** 장면의 프레임 목록에서 이 프레임의 순서(0부터). */
  frameIndex: number;
  frameId: string;
  /** 박스 바닥면의 중심. GLOBAL 좌표계, 미터. */
  global: Vec3;
};

/** 한 장면에서 한 물체의 박스들. 프레임 순서. */
export type Track = {
  objectId: string;
  points: TrackPoint[];
};

/** 화면에 있는 프레임을 기준으로 과거, 현재, 미래. */
export type PathTime = 'past' | 'current' | 'future';

export type PathPoint = {
  frameIndex: number;
  frameId: string;
  /** 화면에 있는 프레임의 렌더 좌표계에서 본 위치. */
  position: Vec3;
  time: PathTime;
};

/** 물체가 있는 이웃한 두 프레임을 이은 선분. 값은 `Path.points`의 인덱스다. */
export type PathSegment = {
  from: number;
  to: number;
  /** 화면에 있는 프레임까지는 `past`, 그 뒤는 `future`. */
  time: Exclude<PathTime, 'current'>;
};

/** 한 프레임에서 본 track. */
export type Path = {
  objectId: string;
  points: PathPoint[];
  segments: PathSegment[];
};

const IDENTITY: readonly [number, number, number, number] = [0, 0, 0, 1];
const scratchUp = new THREE.Vector3();
const scratchQuat = new THREE.Quaternion();

/**
 * 박스 바닥면의 중심. 박스가 놓인 렌더 좌표계 기준이다.
 *
 * 박스의 중심을 박스 자신의 세로축을 따라 높이의 절반만큼 내린
 * 점이다(세로축은 로컬 z축이다. `nuSizeToLocal`이 길이, 너비, 높이를
 * 로컬 x, y, z에 놓는다). 그 축이 좌표계에서 어느 쪽을 향하는지는
 * 가정하지 않는다. 차가 항상 수평인 것은 아니고, 수정한 박스도 다른
 * 박스와 똑같이 다룬다. 경로를 이 점들로 그리면 박스 한가운데를 뚫고
 * 지나가지 않고, 박스가 서 있는 바닥을 따라 박스 아래에 놓인다.
 */
export function bottomCentreOf(bbox3D: Detection3D['bbox3D']): Vec3 {
  const [cx, cy, cz] = bbox3D.center;
  const half = bbox3D.size[2] / 2;
  const r = bbox3D.rotation ?? IDENTITY;
  scratchUp.set(0, 0, 1).applyQuaternion(scratchQuat.set(r[0], r[1], r[2], r[3]));
  return [cx - scratchUp.x * half, cy - scratchUp.y * half, cz - scratchUp.z * half];
}

/**
 * 한 물체의 track. 그 물체가 있는 모든 프레임의 박스를 프레임 순서로 담는다.
 *
 * 차 pose가 없는 프레임(COCO, 알 수 없는 형식)은 박스를 지도 위에
 * 놓을 수 없어서 아무 점도 내지 않는다. 그런 데이터에서는 모든
 * track이 비어 있다. 물체가 없는 프레임은 그냥 건너뛴다. 그러면
 * `frameIndex`가 건너뛰고, `pathOf`는 그 사이를 잇지 않는다.
 */
export function trackOf(frames: readonly Frame[], objectId: string): Track {
  const points: TrackPoint[] = [];
  frames.forEach((frame, frameIndex) => {
    if (!frame.egoPose) return;
    const box = frame.detections3D.find((detection) => detection.id === objectId);
    if (!box) return;
    points.push({
      frameIndex,
      frameId: frame.id,
      global: egoToGlobal(threeToEgo(bottomCentreOf(box.bbox3D)), frame.egoPose),
    });
  });
  return { objectId, points };
}

/**
 * 어떤 프레임과 시간상 가장 가까운 track의 점. 그 프레임에 물체의
 * 박스가 있으면 그 박스이고, 없으면 물체가 있는 가장 가까운 프레임의
 * 박스다(거리가 같으면 앞 프레임). track이 비어 있으면 `null`.
 */
export function nearestPoint(track: Track, frameIndex: number): TrackPoint | null {
  let best: TrackPoint | null = null;
  for (const point of track.points) {
    if (best === null || Math.abs(point.frameIndex - frameIndex) < Math.abs(best.frameIndex - frameIndex)) {
      best = point;
    }
  }
  return best;
}

/** GLOBAL 좌표의 점을, 차 pose가 `egoPose`인 프레임의 렌더 좌표로 바꾼다. */
export function globalToRender(global: Vec3, egoPose: Pose): Vec3 {
  return egoToThree(globalToEgo(global, egoPose));
}

/**
 * 화면에 있는 프레임에서 본 track.
 *
 * @param egoPose       화면에 있는 프레임의 차 pose.
 * @param currentIndex  장면의 프레임 목록에서 그
 *                      프레임의 순서. 경로를 지나온 쪽(`past`)과 앞으로 갈
 *                      쪽(`future`)으로 나눈다. 물체가 그 프레임에 없어도
 *                      된다. 그때는 경로 전체가 과거이거나 미래일 수 있다.
 *
 * 이웃한 프레임끼리만 잇는다. 중간 프레임에 물체가
 * 없으면 경로도 거기서 끊긴다. 그 사이를 선으로 이으면
 * 위치가 없는 프레임에 위치가 있다고 말하는 셈이 된다.
 */
export function pathOf(track: Track, egoPose: Pose, currentIndex: number): Path {
  const points: PathPoint[] = track.points.map((point) => ({
    frameIndex: point.frameIndex,
    frameId: point.frameId,
    position: globalToRender(point.global, egoPose),
    time:
      point.frameIndex < currentIndex ? 'past' : point.frameIndex > currentIndex ? 'future' : 'current',
  }));
  const segments: PathSegment[] = [];
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].frameIndex !== points[i - 1].frameIndex + 1) continue;
    segments.push({ from: i - 1, to: i, time: points[i].frameIndex <= currentIndex ? 'past' : 'future' });
  }
  return { objectId: track.objectId, points, segments };
}
