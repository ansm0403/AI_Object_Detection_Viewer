'use client';

import { useLang, useTr } from '@/components/language';
import type { ReactNode } from 'react';
import {
  NOT_EVALUATED_COLOR,
  OUTCOME_COLOR,
  OUTCOME_LABEL,
  describeResult,
  type EvalResult,
  type EvaluationRules,
} from '@/lib/evaluation';
import { classLabel } from '@/lib/ui/class-label';
import { OutcomeIcon } from './icons';

/** A selected 3D box that takes no part in the evaluation, and why. */
export type NotEvaluatedBox = {
  class: string;
  /** Measured distance from the ego vehicle in metres. */
  distance: number;
  /**
   * - `outside-camera`: not in the photo on screen (another camera has it);
   * - `no-camera`: no camera sees it at all;
   * - `class-not-evaluated`: in the photo, but of a class the model cannot name;
   * - `group-region`: a bicycle rack — a label for a group, not an object to find.
   */
  reason: 'outside-camera' | 'no-camera' | 'class-not-evaluated' | 'group-region';
  /** `outside-camera`: where it is instead, e.g. "FR found" or "seen by B". */
  where?: string;
  /** `group-region`: model boxes inside it that were left out of the score. */
  ignoredCount?: number;
};

type Props = {
  /** The selected result, when the selection is one. */
  result: EvalResult | undefined;
  /** nuScenes visibility of the selected label as text ("60–80%"), if known. */
  visibility?: string | null;
  /** Set when the selection is a 3D box outside the evaluation. */
  notEvaluated?: NotEvaluatedBox | null;
  rules: EvaluationRules;
  /** Name of the camera whose photo is on screen, e.g. "CAM_FRONT". */
  camera?: string;
  /** (F6) What the other cameras made of the same object (`describeOtherViews`). */
  otherViews?: string | null;
};

/**
 * The selected result, pinned at the top of the Evaluation panel (F5): what it
 * is, and the one fact that explains it (`describeResult`).
 *
 * Fixed height — one headline and two lines of text — so the panel below does
 * not jump as the selection moves.
 */
export function SelectedResult({
  result,
  visibility,
  notEvaluated,
  rules,
  camera,
  otherViews,
}: Props) {
  const lang = useLang();
  const t = useTr();
  let icon: ReactNode = null;
  let headline: ReactNode;
  let detail: string;
  // What another photo made of the same object (or where the box is), shown
  // after the reason in its own colour.
  let aside: string | null = null;

  if (result) {
    icon = <OutcomeIcon kind={result.kind} />;
    const name = (
      <span className="font-semibold" style={{ color: OUTCOME_COLOR[result.kind] }}>
        {OUTCOME_LABEL[result.kind]}
      </span>
    );
    headline =
      result.kind === 'false-alarm' ? (
        <>
          {name}
          <span className="text-zinc-200">
            {t('model box:', '모델 박스:')} {result.class} · {t('score', '점수')} {result.score.toFixed(2)}
          </span>
          {/* A model box is a 2D rectangle. It has no depth, so it is not
              placed in the 3D view (Immutable Rule #6). */}
          <span className="text-zinc-500" title={t('A model box is a 2D rectangle with no depth, so it is not drawn in the 3D view', '모델 박스는 깊이가 없는 2D 사각형이라 3D 화면에 그리지 않습니다')}>
            2D only
          </span>
        </>
      ) : (
        <>
          {name}
          <span className="text-zinc-200">
            {classLabel(result.class)} · {Math.round(result.distance)} m
            {visibility ? t(` · visible ${visibility}`, ` · 보이는 정도 ${visibility}`) : ''}
          </span>
        </>
      );
    detail = describeResult(result, rules, lang);
    aside = otherViews ?? null;
  } else if (notEvaluated) {
    headline = (
      <>
        <span className="font-semibold" style={{ color: NOT_EVALUATED_COLOR }}>
          Not evaluated
        </span>
        <span className="text-zinc-200">
          {classLabel(notEvaluated.class)} · {Math.round(notEvaluated.distance)} m
        </span>
      </>
    );
    switch (notEvaluated.reason) {
      case 'outside-camera':
        detail = t(`not in the ${camera ?? 'this photo'} photo`, camera ? `${camera} 사진에 없습니다` : '이 사진에 없습니다');
        aside = notEvaluated.where ?? null;
        break;
      case 'no-camera':
        detail = t(
          'no camera sees it — the model never saw it, so there is nothing to compare',
          '어느 카메라에도 보이지 않습니다. 모델이 볼 수 없었으므로 비교하지 않습니다',
        );
        break;
      case 'group-region': {
        const n = notEvaluated.ignoredCount ?? 0;
        detail = t(
          'a rack is one label for all the bikes in it, which have no labels of their own' +
            (n > 0 ? ` · ${n} model box${n === 1 ? '' : 'es'} on it, not counted` : ''),
          '거치대 전체가 라벨 하나이고, 안의 자전거에는 따로 라벨이 없습니다' +
            (n > 0 ? ` · 위에 놓인 모델 박스 ${n}개는 세지 않습니다` : ''),
        );
        break;
      }
      default:
        detail = t(
          'the model has no class for this kind of object, so there is nothing to compare',
          '모델이 모르는 종류의 물체라 비교하지 않습니다',
        );
    }
  } else {
    headline = <span className="text-zinc-500">{t('No result selected', '고른 결과가 없습니다')}</span>;
    detail = t(
      'Select a row, or a box in the photo or the 3D view, to see why it was scored that way.',
      '목록, 사진, 3D 화면에서 하나를 고르면 왜 그렇게 채점됐는지 나옵니다.',
    );
  }

  return (
    <div className="shrink-0 px-3 py-1.5 border-b border-zinc-800 bg-zinc-950/40">
      <div className="flex items-center gap-1.5 h-4 text-xs leading-4 tabular-nums whitespace-nowrap overflow-hidden">
        {icon}
        {headline}
      </div>
      <p
        className="mt-0.5 h-8 overflow-hidden text-[11px] leading-4 text-zinc-400 tabular-nums"
        title={aside ? `${detail} — ${aside}` : detail}
      >
        {detail}
        {/* What ANOTHER photo made of the same object, set apart by colour: it
            is not part of the reason before it (usage finding #34). Same line,
            so the panel is no taller. */}
        {aside && (
          <span data-part="other-views" className="text-amber-300">
            {' '}
            — {aside}
          </span>
        )}
      </p>
    </div>
  );
}
