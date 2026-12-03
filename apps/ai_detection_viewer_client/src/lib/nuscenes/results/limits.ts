/**
 * (F10 step C) nuScenes 탐지 결과 형식의 한계값 두 가지. 파일을 따로
 * 둔 이유: 읽기 코드는 Web Worker에서 돌아가는데, 규칙표(와 그것을
 * 통해 채점기)까지 Worker의 청크로 끌어오면 안 되기 때문이다.
 */

/**
 * 결과 파일에서 한 프레임이 담을 수 있는 박스의 최대 개수. nuscenes-devkit의
 * `detection_cvpr_2019.json`에 있는 `max_boxes_per_sample`이다. devkit은 이
 * 수를 넘는 파일을 거부한다(`load_prediction`이 assert로 막는다). 이 앱은 그런
 * 파일도 읽고, 모든 숫자 옆에 그 사실을 적는다(사용자의 결정, 2026-11-30).
 */
export const NUSCENES_MAX_BOXES_PER_FRAME = 500;

/**
 * 형식 문서가 `detection_score`에 정한 범위. devkit의
 * 로더는 이것을 검사하지 않는다. 범위를 벗어난 파일도
 * 그대로 읽고, 박스 몇 개가 범위 밖인지 화면에 알린다.
 */
export const NUSCENES_SCORE_RANGE: readonly [number, number] = [0, 1];
