import { tr, type Lang } from '@/lib/i18n';
import type { ShareEstimate } from './estimate';
import type { SampleSummary, SampleVerdict } from './sample-check';

/**
 * (F7.5) The words the sample check is reported in.
 *
 * One place decides the wording, because the wording is the point: a sample
 * result must never read as a count of the whole set. Every sentence built
 * here carries the sample size ("41 of 100") and, when it speaks about the
 * population, a RANGE and the word "about" (Immutable Rule #6).
 */

const number = (n: number) => n.toLocaleString('en-US');
const percent = (share: number) => `${Math.round(share * 100)}%`;

/** Short names — button captions (three buttons share a 360 px panel). */
export const SAMPLE_VERDICT_LABEL: Record<SampleVerdict, string> = {
  'real-object': 'Real object',
  'model-wrong': 'Model wrong',
  unclear: 'Unclear',
};

/** Full names — tooltips, status lines, anywhere there is room. */
export const SAMPLE_VERDICT_NAME: Record<SampleVerdict, string> = {
  'real-object': 'Real object, label missing',
  'model-wrong': 'Model is wrong',
  unclear: 'Unclear',
};

/** (F12) The full names in Korean. */
export const SAMPLE_VERDICT_NAME_KO: Record<SampleVerdict, string> = {
  'real-object': '진짜 물체(라벨 없음)',
  'model-wrong': '모델이 틀림',
  unclear: '판단 불가',
};

/** What each verdict asserts — shown as the buttons' tooltips. */
export const SAMPLE_VERDICT_HINT: Record<SampleVerdict, string> = {
  'real-object':
    'A real vehicle or person is in the box and the dataset has no label for it. (Not a statement that the model named its exact class.)',
  'model-wrong': 'No such object is there: background, a reflection, a picture of a person, something else.',
  unclear: 'The photo cannot settle it: too small, too dark, mostly hidden.',
};

/** (F12) The same in Korean. */
export const SAMPLE_VERDICT_HINT_KO: Record<SampleVerdict, string> = {
  'real-object':
    '박스 안에 진짜 차나 사람이 있는데 라벨이 없습니다. (모델이 클래스까지 맞혔다는 뜻은 아닙니다.)',
  'model-wrong': '그 자리에 물체가 없습니다. 배경, 반사된 모습, 사람 그림 등을 잘못 본 것입니다.',
  unclear: '사진만으로는 판단할 수 없습니다. 너무 작거나, 어둡거나, 거의 가려진 경우입니다.',
};

/** "32–50%" — the interval of an estimate, in whole percent. */
export function formatShareRange(estimate: ShareEstimate): string {
  return `${Math.round(estimate.low * 100)}–${percent(estimate.high)}`;
}

/** "41 of 100 (41%)" — what was seen in the sample. `null` → "—". */
export function describeSampleCount(estimate: ShareEstimate | null): string {
  if (!estimate) return '—';
  return `${estimate.count} of ${estimate.judged} (${percent(estimate.share)})`;
}

/**
 * What the sample says about the whole population, for one verdict:
 * "41 of 100 sampled boxes → about 32–50% of all 1,452".
 */
export function describeEstimate(
  estimate: ShareEstimate | null,
  population: number,
  lang: Lang = 'en',
): string {
  if (!estimate) return tr(lang, 'Nothing judged yet — no estimate.', '아직 판정한 것이 없어 추정할 수 없습니다.');
  return tr(
    lang,
    `${estimate.count} of ${estimate.judged} sampled boxes → about ${formatShareRange(estimate)} of all ${number(population)}`,
    `표본 ${estimate.judged}개 중 ${estimate.count}개. 전체 ${number(population)}개로 보면 약 ${formatShareRange(estimate)}로 추정`,
  );
}

/**
 * "12 of 100 judged — not final" / "100 of 100 judged" / "100 of 200 judged ·
 * first 100 done" (a smaller offered sample is finished: the larger one is not
 * half-done work, it is that sample plus boxes nobody was asked to judge yet).
 */
export function describeProgress(summary: SampleSummary, lang: Lang = 'en'): string {
  const base = tr(
    lang,
    `${summary.judged} of ${summary.size} judged`,
    `${summary.size}개 중 ${summary.judged}개 판정`,
  );
  if (summary.complete || summary.judged === 0) return base;
  return summary.completeFirst
    ? `${base} · ${tr(lang, `first ${summary.completeFirst} done`, `처음 ${summary.completeFirst}개는 끝`)}`
    : `${base} — ${tr(lang, 'not final', '아직 끝나지 않음')}`;
}
