/**
 * (F7.5) 표본에서 전체에 대한 추정치로.
 *
 * "표본 100개 중 41개가 실제 물체였다"는 센 결과다. 그것이 1,452개
 * 전체에 대해 말해 주는 것은 추정이다. 약 41 %이고 위아래로 오차가
 * 있다. 그 오차를 나타낸 것이 구간(INTERVAL)이다. 이 방법으로 만든
 * 구간은 표본 100번 중 약 95번꼴로 실제 비율을 담는다. 표본이 작으면
 * 구간이 넓고 크면 좁다. 구간과 표본 크기 없이 숫자만 적으면 전체를
 * 다 센 값처럼 읽히는데, 그런 값이 아니다(Immutable Rule #6).
 *
 * 방법: Wilson 점수 구간(교과서의 ± 공식과 달리 0–100 %를
 * 벗어나지 않고, 비율이 0이나 1에 가까워도 잘 동작한다)에
 * 유한 모집단 보정을 더했다. 크기를 아는 집합에서 비복원으로
 * 뽑은 표본이므로, 전체 중 많이 볼수록 남은 불확실성이
 * 줄어든다. 전체를 다 판정하면 구간은 센 값 그대로가 된다.
 *
 * 한계(화면에도 적어 둔다): 이 구간은 항목들이 서로 독립이라고 가정한다.
 * 박스는 완전히 독립이 아니다. 주차된 같은 차에 다음 프레임에서도 박스가 또
 * 생기는 일이 많다. 그래서 실제 불확실성은 보여 주는 구간보다 조금 더 크다.
 */

/** 95 %, 양측. */
export const Z_95 = 1.959964;

export type ShareEstimate = {
  /** 판정한 항목 중 그 성질을 가진 것의 개수. */
  count: number;
  /** 지금까지 판정한 항목 수(추정의 바탕이 되는 표본 크기). */
  judged: number;
  /** `count / judged`. */
  share: number;
  /** 전체 모집단에서의 비율에 대한 구간. 두 값 모두 0–1 안에 있다. */
  low: number;
  high: number;
};

/**
 * 항목이 `population`개인 모집단에서 어떤 성질의 비율. 무작위로
 * 뽑은 `judged`개 중 `count`개가 해당한 결과로 추정한다.
 *
 * 판정한 것이 없으면 `null`을 돌려준다. 그때는 추정치가 없고, "0 %"라고
 * 하면 근거 없는 주장이 된다. 범위를 벗어난 입력은 예외를 던지지 않고 범위
 * 안으로 맞춘다. `count`는 0…judged로 맞추고, `population`이 `judged`보다
 * 작으면 "적어도 판정한 만큼", 알 수 없으면(≤ 0) "아주 큼"으로 다룬다.
 */
export function estimateShare(
  count: number,
  judged: number,
  population: number,
  z: number = Z_95,
): ShareEstimate | null {
  const n = Math.floor(judged);
  if (!(n > 0)) return null;
  const k = Math.min(Math.max(0, Math.floor(count)), n);
  const share = k / n;

  // 유한 모집단 보정: 모집단이 아주
  // 크면 1, 모든 항목을 판정하면 0이다.
  let correction = 1;
  if (Number.isFinite(population) && population > 0) {
    const size = Math.max(Math.floor(population), n);
    correction = size > 1 ? (size - n) / (size - 1) : 0;
  }

  const z2 = z * z * correction;
  const denominator = 1 + z2 / n;
  const centre = (share + z2 / (2 * n)) / denominator;
  const half = Math.sqrt(z2 * ((share * (1 - share)) / n + z2 / (4 * n * n))) / denominator;
  return {
    count: k,
    judged: n,
    share,
    low: Math.max(0, centre - half),
    high: Math.min(1, centre + half),
  };
}
