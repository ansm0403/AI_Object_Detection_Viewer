import type { CameraView, Detection2D, Detection3D, Frame } from '@/lib/types';
import { boxInCamera, boxInFrame, type ProjectionCamera } from '@/lib/nuscenes/box-views';
import { boxValuesOf, toGlobalGeometry, type BoxValues } from './box';
import { getEdit, valuesOfEdit, type EditMap } from './records';

/**
 * 프레임 위에 수정본을 덮는다(F8).
 *
 * 원본 데이터는 절대 바꾸지 않는다. 이 함수들은 고친 박스를 새
 * 값으로 다시 만든 새 프레임을 돌려준다. 3D 박스와 모든 카메라
 * 사진의 사각형을 파서가 원본을 만들 때 쓴 것과 같은 두 함수로
 * 만든다(`lib/nuscenes/box-views`). id는 그대로이므로 3D 박스와
 * 그 2D 박스들은 여전히 같은 id를 쓴다(Immutable Rule #1).
 * 수정하지 않은 박스는 전과 똑같은 객체다.
 *
 * 순수 함수(Immutable Rule #3): React도 스토어도 쓰지 않는다.
 */

/**
 * 이 프레임의 박스를 고칠 수 있는지. 박스를 데이터셋의 값으로
 * 되돌리고 다시 투영하는 데 필요한 정보가 프레임에 있어야 한다.
 * nuScenes 프레임은 true다. COCO는 false이고(3D가 추정값이라 고칠
 * 측정된 박스가 없다, Rule #6), 캘리브레이션이 없는 데이터도 false다.
 */
export function canEditFrame(frame: Frame): boolean {
  return (
    frame.egoPose !== undefined &&
    frame.cameras !== undefined &&
    frame.cameras.length > 0 &&
    frame.cameras.every((view) => view.calibration !== undefined)
  );
}

/** 이 프레임에 있는 박스의 데이터셋 값. 고칠 수 없거나 프레임에 없으면 `null`. */
export function labelValuesOf(frame: Frame, objectId: string): BoxValues | null {
  if (!frame.egoPose) return null;
  const box = frame.detections3D.find((d) => d.id === objectId);
  return box ? boxValuesOf(box.bbox3D, frame.egoPose) : null;
}

function cameraOf(view: CameraView): ProjectionCamera | null {
  if (!view.calibration) return null;
  return {
    egoPose: view.calibration.egoPose,
    sensor: view.calibration.sensor,
    intrinsic: view.calibration.intrinsic,
    imageWidth: view.imageWidth,
    imageHeight: view.imageHeight,
  };
}

/**
 * 주어진 박스들을 바꾼 프레임. `changes`는 객체 id → 새 값의 Map이다. 목록의
 * 객체가 이 프레임에 하나도 없거나 고칠 수 없는 프레임이면 같은 프레임
 * 객체를 돌려줘서, 호출하는 쪽이 메모이제이션한 결과를 계속 쓸 수 있다.
 *
 * 사진마다 박스의 순서는 프레임의 3D 박스 순서를 따른다(파서가
 * 만드는 순서와 같다). 수정 때문에 전에 없던 사진에 박스가
 * 나타나거나 있던 사진에서 빠질 때도 마찬가지다.
 */
export function replaceBoxes(frame: Frame, changes: ReadonlyMap<string, BoxValues>): Frame {
  if (changes.size === 0 || !canEditFrame(frame) || !frame.egoPose || !frame.cameras) return frame;
  if (!frame.detections3D.some((d) => changes.has(d.id))) return frame;
  const egoPose = frame.egoPose;

  const detections3D: Detection3D[] = frame.detections3D.map((detection) => {
    const values = changes.get(detection.id);
    return values
      ? { ...detection, bbox3D: boxInFrame(toGlobalGeometry(values), egoPose) }
      : detection;
  });

  const cameras: CameraView[] = frame.cameras.map((view) => {
    const camera = cameraOf(view);
    if (!camera) return view;
    const existing = new Map(view.detections2D.map((d) => [d.id, d]));
    const detections2D: Detection2D[] = [];
    for (const detection of frame.detections3D) {
      const values = changes.get(detection.id);
      if (!values) {
        const kept = existing.get(detection.id);
        if (kept) detections2D.push(kept);
        continue;
      }
      const projected = boxInCamera(toGlobalGeometry(values), camera);
      if (projected) {
        detections2D.push({
          id: detection.id,
          class: detection.class,
          confidence: detection.confidence,
          ...projected,
        });
      }
    }
    return { ...view, detections2D };
  });

  // 최상위의 이미지 필드는 기본 카메라의 화면이고,
  // 같은 배열을 쓴다(`Frame.cameras`의 불변 조건).
  return { ...frame, detections3D, detections2D: cameras[0].detections2D, cameras };
}

/** 이 프레임의 박스 중 수정 기록이 있는 것의 id. */
export function editedIdsOf(frame: Frame, edits: EditMap): Set<string> {
  const ids = new Set<string>();
  for (const detection of frame.detections3D) {
    if (getEdit(edits, frame.id, detection.id)) ids.add(detection.id);
  }
  return ids;
}

/**
 * 저장된 수정을 모두 덮은 프레임. 해당하는 수정이 없으면 같은 프레임
 * 객체를 돌려준다. 박스가 이 프레임에 없는 수정은 무시한다(스토어에는
 * 그대로 남아 있고, 화면에 있는 것과 관련이 없을 뿐이다).
 */
export function applyEdits(frame: Frame, edits: EditMap): Frame {
  let changes: Map<string, BoxValues> | null = null;
  for (const detection of frame.detections3D) {
    const edit = getEdit(edits, frame.id, detection.id);
    if (!edit) continue;
    changes ??= new Map();
    changes.set(detection.id, valuesOfEdit(edit));
  }
  return changes ? replaceBoxes(frame, changes) : frame;
}

/**
 * 이 프레임들의 박스 중 수정 기록이 있는 것의 개수.
 *
 * 모든 박스를 훑지 않고 몇 개 안 되는 기록을 기준으로 센다. 프레임이나
 * 박스가 `frames`에 없는 기록은 세지 않는다. 오래된 기록(데이터가
 * 바뀌었거나 저장소를 손으로 고친 경우)은 어디에도 덮이지 않고
 * 내보내기에도 들어가지 않으므로 개수에도 들어가면 안 된다.
 */
export function countEdited(frames: Iterable<Frame>, edits: EditMap): number {
  const records = Object.values(edits);
  if (records.length === 0) return 0;
  const byId = new Map<string, Frame>();
  for (const frame of frames) byId.set(frame.id, frame);
  let count = 0;
  for (const record of records) {
    const frame = byId.get(record.frameId);
    if (frame?.detections3D.some((detection) => detection.id === record.objectId)) count += 1;
  }
  return count;
}
