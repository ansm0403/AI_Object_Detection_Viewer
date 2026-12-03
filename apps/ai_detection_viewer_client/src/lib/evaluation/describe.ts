import { tr, type Lang } from '@/lib/i18n';
import { cameraShortName } from '@/lib/cameras';
import type { BoxAnnotationInfo } from '@/lib/types';
import type { ObjectOutcome } from './evaluate';
import type { EvalResult, EvaluationRules } from './types';

/**
 * The one-line explanation shown for a selected result (F5).
 *
 * Every sentence restates a FACT of the comparison — which box overlaps which,
 * by how much, with what score — so the reader can see why the result came out
 * as it did. None of it is a diagnosis of the model: a "false alarm" may be a
 * real object the label set lacks, and the labels' 2D boxes are approximate.
 */

const VISIBILITY_TEXT: Record<NonNullable<BoxAnnotationInfo['visibility']>, string> = {
  'v0-40': '0–40%',
  'v40-60': '40–60%',
  'v60-80': '60–80%',
  'v80-100': '80–100%',
};

/** nuScenes visibility bin as text, e.g. "60–80%". */
export function visibilityText(visibility: BoxAnnotationInfo['visibility']): string | null {
  return visibility ? VISIBILITY_TEXT[visibility] : null;
}

const score = (value: number): string => value.toFixed(2);
const overlap = (value: number): string => `IoU ${value.toFixed(2)}`;

const VIEW_WORD = { found: 'found', missed: 'missed', 'not-scored': 'not scored' } as const;
const VIEW_WORD_KO = { found: '찾음', missed: '놓침', 'not-scored': '채점 제외' } as const;

/**
 * (F6) What the OTHER cameras made of the same object, e.g. "same object in F:
 * missed" — or `null` when no other camera has a result for it.
 *
 * An object in the overlap of two cameras is scored once per photo, and the
 * two results often differ (it is usually cut off by the image edge in one of
 * them). Saying so next to the selected result keeps a "missed" from being
 * read as "the car never saw it".
 */
export function describeOtherViews(
  outcome: ObjectOutcome | undefined,
  camera: string | null,
  lang: Lang = 'en',
): string | null {
  const others = (outcome?.views ?? []).filter((view) => view.camera !== camera);
  if (others.length === 0) return null;
  const list = others
    .map((view) => `${cameraShortName(view.camera)}: ${(lang === 'ko' ? VIEW_WORD_KO : VIEW_WORD)[view.kind]}`)
    .join(', ');
  // "same object in …": the words say WHAT is being compared. It used to read
  // "other camera: BR found", grey, at the end of the reason — easy to take for
  // part of the reason itself (usage finding #34).
  return tr(lang, `same object in ${list}`, `다른 사진에서 같은 물체는 ${list}`);
}

/**
 * What the two headline numbers of the panel cover, as far as the class chips
 * are concerned (usage finding #7): Precision and Recall are over every
 * evaluated class, whatever the chips show — the chips only narrow the list and
 * the photo. `warn` is set while a class filter is on, when the numbers and the
 * list visibly disagree.
 */
export function describeScoreScope(
  classFilterOn: boolean,
  lang: Lang = 'en',
): { text: string; warn: string | null } {
  return {
    text: tr(lang, 'all classes', '모든 클래스'),
    warn: classFilterOn ? tr(lang, 'not filtered', '클래스 필터와 무관') : null,
  };
}

/**
 * The note under the 3D legend in evaluate mode when the scene on screen has
 * box edits: the evaluation — and the boxes drawn — are the dataset's labels as
 * shipped, so an edited box is shown where it was BEFORE the edit (usage
 * finding #27). `null` when there is nothing to say.
 */
export function describeUnappliedEdits(editedBoxes: number, lang: Lang = 'en'): string | null {
  if (!(editedBoxes > 0)) return null;
  return tr(
    lang,
    editedBoxes === 1
      ? 'original labels · your 1 box edit is not applied here'
      : `original labels · your ${editedBoxes} box edits are not applied here`,
    `원래 라벨 기준 · 고친 박스 ${editedBoxes}개는 반영되지 않습니다`,
  );
}

/**
 * The pointer in the report's "Measured with" row (usage finding #38). The
 * report has no control of its own for the two thresholds: the filter bar above
 * it stays live while the report is open and the report follows it. That was
 * not written anywhere — the finding itself said "close the report, change,
 * reopen", which was never necessary.
 *
 * `short` is for a report narrower than 1280 px's; `title` is the tooltip.
 */
export const REPORT_RULES_HINT = {
  full: '↑ score and IoU: set in the bar above',
  short: '↑ set above',
  title:
    'Min score and the IoU choice are set in the filter bar above. It stays usable while the report is open, and the report follows it.',
} as const;

/** (F12) The same pointer in Korean. */
export const REPORT_RULES_HINT_KO = {
  full: '↑ 점수와 IoU는 위의 줄에서 바꿉니다',
  short: '↑ 위에서 바꿈',
  title:
    'Min score와 IoU는 위의 필터 줄에서 바꿉니다. 보고서를 연 채로 바꾸면 보고서도 바로 바뀝니다.',
} as const;

/**
 * Tooltip of one outcome chip above the result list (usage finding #30). The
 * chips look like count badges but are a filter, and the first click does not
 * hide the chip clicked — it shows ONLY that outcome.
 */
export function outcomeChipTitle(
  label: string,
  state: { allShown: boolean; active: boolean },
  lang: Lang = 'en',
): string {
  if (state.allShown) {
    return tr(
      lang,
      `Click: show only "${label}". Click another to add it.`,
      `누르면 "${label}"만 보입니다. 다른 것을 누르면 함께 보입니다.`,
    );
  }
  return state.active
    ? tr(lang, `"${label}" is shown. Click: hide it.`, `"${label}": 보이는 중입니다. 누르면 숨깁니다.`)
    : tr(lang, `"${label}" is hidden. Click: show it too.`, `"${label}": 숨겨져 있습니다. 누르면 함께 보입니다.`);
}

/** Why the result is what it is, as one line. */
export function describeResult(result: EvalResult, rules: EvaluationRules, lang: Lang = 'en'): string {
  switch (result.kind) {
    case 'found':
      return tr(
        lang,
        `matched model box: score ${score(result.score)} · ${overlap(result.iou)}`,
        `짝지어진 모델 박스: 점수 ${score(result.score)} · ${overlap(result.iou)}`,
      );

    case 'missed': {
      const nearest = result.nearest;
      if (!nearest) {
        return tr(lang, 'no model box overlaps this label, at any score', '이 라벨과 겹치는 모델 박스가 하나도 없습니다(점수가 낮은 것까지 포함)');
      }
      const what = tr(
        lang,
        `closest model box: ${nearest.class} ${score(nearest.score)} · ${overlap(nearest.iou)}`,
        `가장 가까운 모델 박스: ${nearest.class} ${score(nearest.score)} · ${overlap(nearest.iou)}`,
      );
      switch (nearest.reason) {
        case 'wrong-class':
          return `${what} — ${tr(lang, 'a different class', '클래스가 다릅니다')}`;
        case 'below-min-score':
          return `${what} — ${tr(lang, `below the min score ${score(rules.minScore)}`, `점수가 Min score ${score(rules.minScore)}보다 낮습니다`)}`;
        case 'low-overlap':
          return `${what} — ${tr(lang, `under the IoU ${rules.iouThreshold} needed`, `겹친 정도가 기준(IoU ${rules.iouThreshold})보다 작습니다`)}`;
        case 'matched-elsewhere':
          return `${what} — ${tr(lang, 'already matched to another label', '이미 다른 라벨과 짝지어졌습니다')}`;
      }
      // Unreachable while `MissReason` is exhaustive; keeps the function total.
      return what;
    }

    case 'false-alarm': {
      const nearest = result.nearest;
      if (!nearest) return tr(lang, 'no label overlaps this model box', '이 모델 박스와 겹치는 라벨이 없습니다');
      const what = tr(
        lang,
        `closest label: ${nearest.class} · ${overlap(nearest.iou)}`,
        `가장 가까운 라벨: ${nearest.class} · ${overlap(nearest.iou)}`,
      );
      switch (nearest.relation) {
        case 'other-class':
          return `${what} — ${tr(lang, 'a different class', '클래스가 다릅니다')}`;
        case 'matched-elsewhere':
          return `${what} — ${tr(lang, 'already found by a higher-scoring box', '점수가 더 높은 박스가 이미 찾았습니다')}`;
        case 'low-overlap':
          return `${what} — ${tr(lang, `under the IoU ${rules.iouThreshold} needed`, `겹친 정도가 기준(IoU ${rules.iouThreshold})보다 작습니다`)}`;
      }
      return what;
    }

    case 'not-scored': {
      const n = result.predictionIds.length;
      const base = tr(
        lang,
        'less than 40% visible — left out of the score',
        '40%보다 적게 보여서 채점하지 않습니다',
      );
      if (n === 0) return base;
      return `${base} · ${tr(lang, `${n} model box${n === 1 ? '' : 'es'} on it, not counted`, `위에 놓인 모델 박스 ${n}개도 세지 않습니다`)}`;
    }
  }
}
