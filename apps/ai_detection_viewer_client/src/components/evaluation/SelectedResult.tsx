'use client';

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
            model box: {result.class} · score {result.score.toFixed(2)}
          </span>
          {/* A model box is a 2D rectangle. It has no depth, so it is not
              placed in the 3D view (Immutable Rule #6). */}
          <span className="text-zinc-500" title="A model box is a 2D rectangle with no depth, so it is not drawn in the 3D view">
            2D only
          </span>
        </>
      ) : (
        <>
          {name}
          <span className="text-zinc-200">
            {classLabel(result.class)} · {Math.round(result.distance)} m
            {visibility ? ` · visible ${visibility}` : ''}
          </span>
        </>
      );
    detail = describeResult(result, rules);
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
    const photo = camera ?? 'this photo';
    switch (notEvaluated.reason) {
      case 'outside-camera':
        detail = `not in the ${photo} photo`;
        aside = notEvaluated.where ?? null;
        break;
      case 'no-camera':
        detail = 'no camera sees it — the model never saw it, so there is nothing to compare';
        break;
      case 'group-region': {
        const n = notEvaluated.ignoredCount ?? 0;
        detail =
          'a rack is one label for all the bikes in it, which have no labels of their own' +
          (n > 0 ? ` · ${n} model box${n === 1 ? '' : 'es'} on it, not counted` : '');
        break;
      }
      default:
        detail = 'the model has no class for this kind of object, so there is nothing to compare';
    }
  } else {
    headline = <span className="text-zinc-500">No result selected</span>;
    detail = 'Select a row, or a box in the photo or the 3D view, to see why it was scored that way.';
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
