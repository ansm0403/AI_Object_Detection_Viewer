import type { Frame } from '@/lib/types';
import type { FrameCamerasEvaluation } from './evaluate';
import type { Box2D, EvalResult, FalseAlarmResult, PredictionSet } from './types';

/**
 * (F7.5) 근처에 라벨이 없는 헛짚음.
 *
 * 헛짚음(false alarm)은 어떤 라벨과도 짝지어지지 않은 모델 박스다. 대부분은 어떤
 * 라벨 위나 옆에 있다(다른 클래스이거나, 겹침이 너무 적거나, 한 물체에 두 번째로
 * 그린 박스). 나머지는 어떤 클래스의 라벨과도 겹치지 않는다(`nearest === null`,
 * 즉 사진의 모든 라벨과 IoU < 0.1). 이 평가에서 답이 정해지지 않은 부분이 바로
 * 이것이다. 하나하나가 모델의 실수이거나, 아니면 데이터셋이 라벨을 달지 않은
 * 실제 물체다. 뒤쪽이라면 그 "헛짚음"은 데이터셋의 누락이고 정밀도(precision)가
 * 실제보다 낮게 나온 것이다. 사진을 직접 봐야만 알 수 있다.
 *
 * 이 모듈은 그것들을 고정된 순서로 나열한다. 그래야 그
 * 목록에서 재현 가능한 표본을 뽑을 수 있다(`lib/sampling`).
 */

/** 결과가 근처에 어떤 클래스의 라벨도 없는 헛짚음인지. */
export function isUnlabelledFalseAlarm(result: EvalResult): result is FalseAlarmResult {
  return result.kind === 'false-alarm' && result.nearest === null;
}

/** 그런 모델 박스 하나. 찾아가고 보여 주는 데 필요한 정보를 함께 담는다. */
export type UnlabelledFalseAlarm = {
  scene: string;
  frameId: string;
  /** 장면 안에서 프레임의 순서(0부터). */
  frameIndex: number;
  camera: string;
  /** 예측의 id(`pred:<frameId>:<camera>:<index>`). 모든 장면을 통틀어 겹치지 않는다. */
  predictionId: string;
  /** 모델이 보고한 클래스(앱의 클래스 이름). */
  class: string;
  score: number;
  /** 원본 사진의 픽셀 기준. 예측 데이터에 그 id가 없을 때만 `null`. */
  bbox: Box2D | null;
};

/** 장면 하나와 그 평가 결과(프레임별, `evaluateFrames(...).byFrame`과 같은 형태). */
export type UnlabelledSceneInput = {
  name: string;
  frames: readonly Frame[];
  predictions: PredictionSet | null;
  evaluation: ReadonlyMap<string, FrameCamerasEvaluation> | null;
};

/**
 * 근처에 라벨이 없는 모든 헛짚음을 고정된 순서로 나열한다.
 * 장면은 주어진 순서, 프레임은 장면 안의 순서, 카메라는 프레임의
 * 카메라 순서, 결과는 결과 순서다(헛짚음은 점수가 높은 것부터).
 *
 * 순서가 중요한 이유: 표본은 "이 목록을 시드로 섞은 뒤의
 * 첫 N개"다. 그래서 장면과 평가가 같으면 목록도 항상 같고,
 * 표본도 같다. 호출하는 쪽은 기본 규칙으로 한 평가를
 * 넘긴다. 평가가 없는 장면은 아무것도 더하지 않는다.
 */
export function listUnlabelledFalseAlarms(
  scenes: readonly UnlabelledSceneInput[],
): UnlabelledFalseAlarm[] {
  const list: UnlabelledFalseAlarm[] = [];
  for (const scene of scenes) {
    if (!scene.evaluation) continue;
    scene.frames.forEach((frame, frameIndex) => {
      const evaluation = scene.evaluation?.get(frame.id);
      if (!evaluation) return;
      for (const [camera, photo] of evaluation.byCamera) {
        const predictions = scene.predictions?.byFrame.get(frame.id)?.get(camera);
        for (const result of photo.results) {
          if (!isUnlabelledFalseAlarm(result)) continue;
          const prediction = predictions?.find((p) => p.id === result.predictionId);
          list.push({
            scene: scene.name,
            frameId: frame.id,
            frameIndex,
            camera,
            predictionId: result.predictionId,
            class: result.class,
            score: result.score,
            bbox: prediction ? prediction.bbox : null,
          });
        }
      }
    });
  }
  return list;
}
