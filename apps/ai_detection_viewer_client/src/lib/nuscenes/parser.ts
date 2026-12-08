import type {
  BoxAnnotationInfo,
  CameraView,
  Detection3D,
  Frame,
  Point3D,
} from '@/lib/types';
import { DEFAULT_CAMERA } from '@/lib/cameras/names';
import {
  egoToThree,
  globalToEgo,
  sensorToGlobal,
  type Pose,
  type Vec3,
} from '@/lib/geometry/transforms';
import {
  boxInCamera,
  boxInFrame,
  type GlobalBoxGeometry,
  type ProjectionCamera,
} from './box-views';
import type {
  NuScenesAnnotation,
  NuScenesCalibratedSensor,
  NuScenesCamera,
  NuScenesImage,
  NuScenesLidar,
  NuScenesLidarRef,
  NuScenesPointsFile,
  NuScenesPrepped,
  NuScenesPreppedFrame,
} from './types';

/**
 * 미리 오프라인에서 준비한 nuScenes 정적 JSON(`types.ts` 참고)을 앱 내부의
 * `Frame[]`으로 파싱한다. `parseCoco`처럼 방어적으로 동작한다. 잘못된
 * 입력은 경고를 남기고 건너뛰며, 예외를 던지지 않는다(Error Defaults).
 *
 * 주석(annotation)마다 측정된 3D 박스와 투영한 2D 박스를 함께 만들고, 둘은
 * `instance`에서 온 id를 같이 쓴다(Immutable Rule #1). 좌표 계산은 모두
 * `lib/geometry`에 맡긴다(Immutable Rule #3). confidence는 상수 1.0이다. 주석은
 * 사람이 만든 정답이고, 가짜 점수를 지어 넣은 것이 아니기
 * 때문이다(Immutable Rule #6). `pointCloud`에는 그 프레임의 실제 LiDAR_TOP 점을 솎아
 * 낸 것이 박스와 정렬된 채로 들어간다(F2-B). 없으면(예전에 준비한 JSON) 빈 배열이다.
 *
 * (F7) 같은 함수가 장면의 프레임 파일(형식 1.3)도 읽는다. 그 형식에서는 점이
 * 프레임마다 별도 파일에 있다. `pointCloud`는 비어 있고 `pointCloudSource`가
 * 어디서 받을지 알려 준다(`parseNuScenesPoints`가 그 파일을, 점이 파일 안에
 * 있을 때 이 함수가 만들었을 점과 똑같은 점으로 바꾼다).
 */
export function parseNuScenes(raw: unknown): Frame[] {
  if (!isPrepped(raw)) {
    console.warn(
      '[parseNuScenes] Invalid prepped root. Expected { version, frames: [] }.',
    );
    return [];
  }

  const frames: Frame[] = [];
  for (const preppedFrame of raw.frames) {
    const frame = buildFrame(preppedFrame);
    if (frame) frames.push(frame);
  }
  return frames;
}

function buildFrame(pf: unknown): Frame | null {
  if (!isPreppedFrame(pf)) {
    console.warn('[parseNuScenes] Skipping malformed frame.');
    return null;
  }

  // 프레임의 ego pose(기준 카메라의 것). 모든 3D 박스와 LiDAR 점을 나타내는
  // 좌표계다. F6에서도 바뀌지 않았다. 다른 카메라는 화면을 더할 뿐이다.
  const egoPose: Pose = pf.egoPose;
  // (F6) 카메라마다 2D 박스 목록 하나. 기본 카메라가 맨 앞이다.
  const sources = cameraSources(pf);
  const views: CameraView[] = sources.map((source) => ({
    name: source.name,
    imageUrl: source.image.path,
    imageWidth: source.image.width,
    imageHeight: source.image.height,
    detections2D: [],
    // (F8) 수정한 박스를 이 사진에 다시 투영할 수 있도록 보관한다.
    calibration: {
      egoPose: poseOf(source.egoPose),
      sensor: poseOf(source.sensor),
      intrinsic: source.K,
    },
  }));

  const detections3D: Detection3D[] = [];
  const seenIds = new Set<string>();

  for (const ann of pf.annotations) {
    if (!isAnnotation(ann)) {
      console.warn(
        `[parseNuScenes] Skipping malformed annotation in frame ${pf.token}.`,
      );
      continue;
    }
    if (seenIds.has(ann.instanceToken)) {
      console.warn(
        `[parseNuScenes] Duplicate instance "${ann.instanceToken}" in frame ${pf.token}. Skipping.`,
      );
      continue;
    }
    seenIds.add(ann.instanceToken);

    const className = mapCategory(ann.category);

    // 파일에 적힌 그대로의 박스(global 좌표계). 3D 박스와
    // 모든 사진의 2D 박스를 이 값으로 `box-views`가 만든다.
    // 박스를 수정했을 때 다시 만드는 것도 같은 두 함수다(F8).
    const geometry: GlobalBoxGeometry = {
      translation: ann.translation,
      size: ann.size,
      rotation: ann.rotation,
    };

    const annotation = readAnnotationInfo(ann);
    detections3D.push({
      id: ann.instanceToken,
      class: className,
      confidence: 1.0,
      bbox3D: boxInFrame(geometry, egoPose),
      ...(annotation ? { annotation } : {}),
    });

    // 2D 박스 = 3D 박스를 카메라 이미지에 투영한 AABB. 박스가 그
    // 카메라 뒤에 있거나 완전히 이미지 밖이면 2D 박스만 건너뛴다(3D
    // 박스는 남긴다). (F6) 카메라마다 한 번씩 한다. 같은 물체는 자신이
    // 보이는 모든 사진에서 2D 박스를 얻고, id는 항상 같다(Rule #1).
    // 사진마다 그 사진 자신의 ego pose로 투영한다(카메라마다 찍힌
    // 순간이 조금씩 다르다). 기준 카메라는 그 값이 프레임의 pose와
    // 같으므로 2D 박스가 F6 이전과 정확히 같다. (F4) 투영한 꼭짓점
    // 8개도 보관해서 카메라 화면이 3D 박스 자체를 그릴 수 있다.
    sources.forEach((source, index) => {
      const projected = boxInCamera(geometry, projectionCamera(source));
      if (!projected) return;
      views[index].detections2D.push({
        id: ann.instanceToken,
        class: className,
        confidence: 1.0,
        ...projected,
      });
    });
  }

  // 최상위의 이미지 필드는 기본 카메라의 화면(`views[0]`)이다. 같은
  // 배열을 쓰므로 둘이 서로 어긋날 수 없다(`Frame.cameras` 참고).
  const main = views[0];
  // (F7) 점이 별도 파일에 있으면 여기에는 점이 없고, 받을 위치만 있다.
  const lidarRef = isLidarRef(pf.lidar) ? pf.lidar : null;
  const thumb: unknown = pf.thumb;
  // (F10) LiDAR가 측정한 순간의 차 pose. 참조 안에 있거나(형식 1.4),
  // 파일 하나짜리 형식에서는 파일 안의 점 옆에 있다. pose가 없거나
  // 형식이 잘못됐으면 이 필드만 뺀다. 프레임은 그대로 유효하다.
  const lidarPose: unknown = (pf.lidar as { egoPose?: unknown } | undefined)?.egoPose;
  return {
    id: pf.token,
    imageUrl: main.imageUrl,
    imageWidth: main.imageWidth,
    imageHeight: main.imageHeight,
    detections2D: main.detections2D,
    detections3D,
    pointCloud: lidarRef ? [] : buildLidarPoints(pf.lidar, egoPose, pf.token),
    source: 'nuscenes-measured',
    cameras: views,
    // (F8) 위의 박스들을 나타낸 좌표계를 global 기준으로 적은 것.
    egoPose: poseOf(egoPose),
    ...(isPose(lidarPose) ? { lidarEgoPose: poseOf(lidarPose as Pose) } : {}),
    // (F10) timestamp의 타입이 잘못됐으면 이 필드만 뺀다(그때는 라벨의 속도가 없다).
    ...(Number.isFinite(pf.timestamp) ? { timestamp: pf.timestamp } : {}),
    ...(lidarRef ?{ pointCloudSource: { url: lidarRef.path, count: lidarRef.pointCount } } : {}),
    ...(typeof thumb === 'string' && thumb !== '' ? { thumbnailUrl: thumb } : {}),
  };
}

/**
 * (F7) 한 프레임의 점 파일(`NuScenesPointsFile`)을 렌더 좌표계의
 * 점으로 파싱한다. 점이 안에 들어 있는 파일 하나짜리 프레임에서
 * `parseNuScenes`가 만드는 것과 같은 점이고, 점마다 하는 계산도 같다.
 *
 * 점 파일이 아니면 `null`을 돌려준다(그러면 호출하는 쪽이 점을
 * 쓸 수 없다고 알린다. 박스는 그대로 그린다). 점이 0개인 유효한
 * 파일은 `[]`를 돌려준다. 예외는 던지지 않는다(Error Defaults).
 *
 * `expectedToken`: 이 점을 그릴 프레임. 다른 프레임의 이름이
 * 적힌 파일은 거부한다(`null`). 한 순간에 측정한 점을 다른
 * 순간의 박스 아래에 보여 주면 절대 안 된다(Rule #6: 화면에
 * 있는 것은 이 프레임에서 측정한 것이어야 한다).
 */
export function parseNuScenesPoints(raw: unknown, expectedToken?: string): Point3D[] | null {
  if (!isPointsFile(raw)) {
    console.warn('[parseNuScenesPoints] Not a points file. Expected { token, frameEgoPose, lidar }.');
    return null;
  }
  if (expectedToken !== undefined && raw.token !== expectedToken) {
    console.warn(
      `[parseNuScenesPoints] Points file is for frame ${raw.token}, not ${expectedToken}. Ignoring it.`,
    );
    return null;
  }
  return buildLidarPoints(raw.lidar, raw.frameEgoPose, raw.token);
}

/** 박스를 한 카메라의 사진에 투영하는 데 파서가 필요로 하는 것. */
type CameraSource = {
  name: string;
  image: NuScenesImage;
  /** 이 사진이 찍힌 순간의 차 pose. */
  egoPose: Pose;
  /** 차에 달린 카메라의 pose. */
  sensor: Pose;
  K: NuScenesCalibratedSensor['cameraIntrinsic'];
};

/** 다른 값도 들어 있을 수 있는 원본 객체에서 pose만 꺼낸다(보정된 센서에는 내부 파라미터도 있다). */
function poseOf(pose: Pose): Pose {
  return { translation: pose.translation, rotation: pose.rotation };
}

function projectionCamera(source: CameraSource): ProjectionCamera {
  return {
    egoPose: source.egoPose,
    sensor: source.sensor,
    intrinsic: source.K,
    imageWidth: source.image.width,
    imageHeight: source.image.height,
  };
}

/**
 * (F6) 준비된 프레임의 카메라들. 기본 카메라가 맨 앞이다.
 *
 * 형식 1.2는 카메라를 `cameras`에 나열한다. F6 이전에 준비한 파일에는
 * 최상위의 이미지와 캘리브레이션만 있고, 그때는 그것이 유일한 카메라다(그런
 * 파일은 항상 CAM_FRONT였다). 형식이 잘못된 항목이나 중복된 채널은 경고를
 * 남기고 건너뛴다. 쓸 수 있는 것이 하나도 남지 않으면 최상위의 카메라를
 * 쓰므로, 프레임에는 항상 화면이 하나 이상 있다(Error Defaults: 예외를
 * 던지지 않고, 카메라 하나가 잘못됐다고 프레임을 버리지 않는다).
 */
function cameraSources(pf: NuScenesPreppedFrame): CameraSource[] {
  const base: CameraSource = {
    name: DEFAULT_CAMERA,
    image: pf.image,
    egoPose: pf.egoPose,
    sensor: pf.calibratedSensor,
    K: pf.calibratedSensor.cameraIntrinsic,
  };
  const listed: unknown = pf.cameras;
  if (listed === undefined) return [base];
  if (!Array.isArray(listed)) {
    console.warn(`[parseNuScenes] Ignoring malformed cameras in frame ${pf.token}.`);
    return [base];
  }

  const sources: CameraSource[] = [];
  const seen = new Set<string>();
  for (const camera of listed) {
    if (!isCamera(camera) || seen.has(camera.channel)) {
      console.warn(`[parseNuScenes] Skipping malformed or repeated camera in frame ${pf.token}.`);
      continue;
    }
    seen.add(camera.channel);
    sources.push({
      name: camera.channel,
      image: camera.image,
      egoPose: camera.egoPose,
      sensor: camera.calibratedSensor,
      K: camera.calibratedSensor.cameraIntrinsic,
    });
  }
  return sources.length > 0 ? sources : [base];
}

/**
 * 솎아 낸 LiDAR 스윕 → 렌더 좌표계의 `Point3D[]`. 박스와 정렬돼 있다.
 *
 * 점마다: LiDAR 센서 좌표계 → GLOBAL(`sensorToGlobal`, LiDAR 자신의
 * 캘리브레이션 + ego_pose) → 박스의 ego 좌표계(`globalToEgo`,
 * CAM_FRONT의 `egoPose`) → 렌더(`egoToThree`). GLOBAL을 거치면
 * LiDAR와 카메라가 측정한 시각의 작은 차이가 흡수돼서 점이 박스
 * 위에 놓인다. 점에는 `detectionId`가 없다. 측정된 주변 환경의 점은
 * 어느 한 탐지에도 속하지 않으므로, 박스 필터와 상관없이 항상
 * 보인다(`selectVisiblePoints`). lidar가 없거나 형식이 잘못됐으면
 * 점도 없다(방어적 처리, 예외를 던지지 않는다 — Error Defaults).
 */
function buildLidarPoints(
  lidar: unknown,
  camEgoPose: Pose,
  frameToken: string,
): Point3D[] {
  if (lidar === undefined) return [];
  if (!isLidar(lidar)) {
    console.warn(`[parseNuScenes] Skipping malformed lidar in frame ${frameToken}.`);
    return [];
  }
  const flat = lidar.points;
  const lidarCalib: Pose = lidar.calibratedSensor;
  const lidarEgo: Pose = lidar.egoPose;

  const points: Point3D[] = [];
  for (let i = 0; i + 2 < flat.length; i += 3) {
    const pSensor: Vec3 = [flat[i], flat[i + 1], flat[i + 2]];
    const pEgo = globalToEgo(sensorToGlobal(pSensor, lidarCalib, lidarEgo), camEgoPose);
    const [x, y, z] = egoToThree(pEgo);
    points.push({ x, y, z }); // detectionId 없음 — 주변 환경의 점
  }
  return points;
}

/**
 * nuScenes 카테고리 이름(예: "vehicle.car") → 이 프로젝트의 색상표가 이미
 * 키로 쓰는 클래스 이름(`person` / `bicycle` / `car`). 그래서 nuScenes
 * 프레임도 COCO의 스타일을 다시 쓴다. 표에 없는 카테고리도 유효한
 * 데이터이므로(nuScenes에는 많다) 오류로 다루지 않고 이름을 그대로 둔다.
 */
const CATEGORY_MAP: Record<string, string> = {
  'vehicle.car': 'car',
  'vehicle.bicycle': 'bicycle',
  'human.pedestrian.adult': 'person',
  'human.pedestrian.child': 'person',
  'human.pedestrian.construction_worker': 'person',
  'human.pedestrian.police_officer': 'person',
  // COCO의 person/bicycle/car 말고 nuScenes에 더 있는 흔한 주행
  // 클래스. 라벨이 "vehicle.truck"이 아니라 "truck"으로 읽히고,
  // 색상표가 각각 다른 색을 줄 수 있도록 짧고 깔끔한 이름으로 바꾼다.
  // 더 드문 카테고리(예: static_object.bicycle_rack)는 색상표를
  // 끝없이 늘리지 않으려고 일부러 원래 이름 + DEFAULT_COLOR로 둔다.
  'vehicle.truck': 'truck',
  'vehicle.bus.rigid': 'bus',
  'vehicle.bus.bendy': 'bus',
  'vehicle.motorcycle': 'motorcycle',
};

/** (F14: exported — the stream's boxes carry the raw category too.) */
export function mapCategory(category: string): string {
  return CATEGORY_MAP[category] ?? category;
}

const VISIBILITY_LEVELS: readonly string[] = ['v0-40', 'v40-60', 'v60-80', 'v80-100'];

/**
 * (F4) 주석 하나의 검수용 정보: 주석 자신의 토큰, LiDAR 점 개수,
 * 가시성 단계. 셋 다 선택 항목이다. F4 이전에 준비한 샘플 파일에는
 * 없고, 타입이 잘못된 값은 그 필드만 뺀다(박스 자체는 유효하므로
 * 그대로 그린다. Error Defaults). 쓸 수 있는 것이 하나도 없으면
 * `undefined`를 돌려주고, 그런 박스에는 `annotation` 키가 없다.
 */
function readAnnotationInfo(ann: NuScenesAnnotation): BoxAnnotationInfo | undefined {
  const raw = ann as Record<string, unknown>;
  const info: BoxAnnotationInfo = {};

  if (typeof raw.annotationToken === 'string' && raw.annotationToken !== '') {
    info.token = raw.annotationToken;
  }
  const pts = raw.numLidarPts;
  if (typeof pts === 'number' && Number.isInteger(pts) && pts >= 0) {
    info.lidarPoints = pts;
  }
  if (typeof raw.visibility === 'string' && VISIBILITY_LEVELS.includes(raw.visibility)) {
    info.visibility = raw.visibility as BoxAnnotationInfo['visibility'];
  }
  // (F10) 위의 셋과 같은 규칙이다. 선택
  // 항목이고, 타입이 잘못된 값은 그 필드만 뺀다.
  const radar = raw.numRadarPts;
  if (typeof radar === 'number' && Number.isInteger(radar) && radar >= 0) {
    info.radarPoints = radar;
  }
  if (typeof raw.attribute === 'string' && raw.attribute !== '') {
    info.attribute = raw.attribute;
  }

  return Object.keys(info).length > 0 ? info : undefined;
}

// --- 검증 -------------------------------------------------------------------

function isFiniteVec(value: unknown, length: number): boolean {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every((n) => Number.isFinite(n))
  );
}

function isPrepped(raw: unknown): raw is NuScenesPrepped {
  return (
    raw !== null &&
    typeof raw === 'object' &&
    Array.isArray((raw as Record<string, unknown>).frames)
  );
}

function isPreppedFrame(pf: unknown): pf is NuScenesPreppedFrame {
  if (pf === null || typeof pf !== 'object') return false;
  const f = pf as Record<string, unknown>;
  return (
    typeof f.token === 'string' &&
    isImage(f.image) &&
    isPose(f.egoPose) &&
    isCalibratedSensor(f.calibratedSensor) &&
    Array.isArray(f.annotations)
  );
}

function isImage(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  const img = value as Record<string, unknown>;
  return (
    typeof img.path === 'string' &&
    Number.isFinite(img.width) &&
    Number.isFinite(img.height)
  );
}

function isPose(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return isFiniteVec(p.translation, 3) && isFiniteVec(p.rotation, 4);
}

function isCalibratedSensor(value: unknown): boolean {
  if (!isPose(value)) return false;
  const s = value as Record<string, unknown>;
  return (
    Array.isArray(s.cameraIntrinsic) &&
    s.cameraIntrinsic.length === 3 &&
    s.cameraIntrinsic.every((row) => isFiniteVec(row, 3))
  );
}

function isCamera(value: unknown): value is NuScenesCamera {
  if (value === null || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.channel === 'string' &&
    c.channel !== '' &&
    isImage(c.image) &&
    isPose(c.egoPose) &&
    isCalibratedSensor(c.calibratedSensor)
  );
}

function isLidar(value: unknown): value is NuScenesLidar {
  if (value === null || typeof value !== 'object') return false;
  const l = value as Record<string, unknown>;
  return (
    Array.isArray(l.points) &&
    l.points.length % 3 === 0 &&
    l.points.every((n) => Number.isFinite(n)) &&
    isPose(l.egoPose) &&
    isPose(l.calibratedSensor) // LiDAR 캘리브레이션에는 translation + rotation만 있고 내부 파라미터는 없다
  );
}

/** (F7) 파일 안에 든 점 대신, 점 파일을 가리키는 참조. */
function isLidarRef(value: unknown): value is NuScenesLidarRef {
  if (value === null || typeof value !== 'object') return false;
  const l = value as Record<string, unknown>;
  return (
    typeof l.path === 'string' &&
    l.path !== '' &&
    !('points' in l) &&
    typeof l.pointCount === 'number' &&
    Number.isInteger(l.pointCount) &&
    l.pointCount >= 0
  );
}

function isPointsFile(value: unknown): value is NuScenesPointsFile {
  if (value === null || typeof value !== 'object') return false;
  const f = value as Record<string, unknown>;
  return typeof f.token === 'string' && isPose(f.frameEgoPose) && isLidar(f.lidar);
}

function isAnnotation(value: unknown): value is NuScenesAnnotation {
  if (value === null || typeof value !== 'object') return false;
  const a = value as Record<string, unknown>;
  return (
    typeof a.instanceToken === 'string' &&
    typeof a.category === 'string' &&
    isFiniteVec(a.translation, 3) &&
    isFiniteVec(a.size, 3) &&
    isFiniteVec(a.rotation, 4)
  );
}

export const __testing = {
  CATEGORY_MAP,
  mapCategory,
};
