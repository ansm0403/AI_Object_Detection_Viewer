import { tr, type Lang } from '@/lib/i18n';

/**
 * (F7.5) Whether the sample can be drawn yet.
 *
 * The sample is "the first N of the WHOLE population, shuffled". Drawn from
 * only the scenes that happen to be loaded, it would be a different list — and
 * verdicts given to it would silently stop matching once the rest arrives. So
 * the sample exists only when every scene of the catalog is in memory with its
 * predictions; until then the UI says what it is waiting for, and if a scene
 * cannot be had at all it says that instead of sampling what is left.
 */
export type SceneSampleState =
  /** Boxes and predictions are in memory. */
  | 'loaded'
  /** Loaded, but the scene has no usable predictions file. */
  | 'no-predictions'
  /** The scene's data could not be loaded. */
  | 'failed'
  /** Not requested yet, or still on its way. */
  | 'pending';

export type SampleAvailability =
  | { status: 'ready' }
  | { status: 'loading'; loaded: number; total: number }
  | { status: 'unavailable'; reason: string };

export function sampleAvailability(
  scenes: readonly { name: string; state: SceneSampleState }[],
  lang: Lang = 'en',
): SampleAvailability {
  if (scenes.length === 0) {
    return {
      status: 'unavailable',
      reason: tr(lang, 'There are no scenes to sample from.', '표본을 뽑을 장면이 없습니다.'),
    };
  }
  const names = (state: SceneSampleState) =>
    scenes.filter((scene) => scene.state === state).map((scene) => scene.name);

  // What can never complete comes first: waiting would not help.
  const failed = names('failed');
  if (failed.length > 0) {
    return {
      status: 'unavailable',
      reason: tr(
        lang,
        `${failed.join(', ')} could not be loaded. The sample is drawn from all ${scenes.length} scenes, so it is not drawn from the rest.`,
        `불러오지 못한 장면: ${failed.join(', ')}. 표본은 장면 ${scenes.length}개 전체에서 뽑아야 하므로 지금은 뽑을 수 없습니다.`,
      ),
    };
  }
  const withoutPredictions = names('no-predictions');
  if (withoutPredictions.length > 0) {
    return {
      status: 'unavailable',
      reason: tr(
        lang,
        `${withoutPredictions.join(', ')} ${withoutPredictions.length === 1 ? 'has' : 'have'} no model predictions, so the false alarms of all ${scenes.length} scenes cannot be listed.`,
        `모델 예측이 없는 장면: ${withoutPredictions.join(', ')}. 장면 ${scenes.length}개 전체의 헛짚음이 있어야 표본을 뽑을 수 있습니다.`,
      ),
    };
  }
  const loaded = names('loaded').length;
  if (loaded < scenes.length) return { status: 'loading', loaded, total: scenes.length };
  return { status: 'ready' };
}
