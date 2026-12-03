'use client';

import { useTr } from '@/components/language';
import type { ReactNode } from 'react';
import { formatPercent, type EvalSummary } from '@/lib/evaluation';

type Props = {
  /** `null` while there is nothing to show yet; `status` then says why. */
  summary: EvalSummary | null;
  status: 'ready' | 'loading' | 'failed';
  modelName?: string;
  /**
   * (F10) Shown in place of the model-name chip: the model menu (which model is
   * on screen, and the way in for an uploaded 3D result). It is shown in every
   * state — also while the shipped predictions are loading or unavailable, so
   * the way in never depends on them.
   */
  model?: ReactNode;
  /** Everything the two numbers depend on, for the tooltip. */
  basis?: string;
  /**
   * What the two numbers cover, in a word or two ("This scene"), shown before
   * them. The report and the panel show the all-scenes numbers on the same
   * screen (65.7% next to this bar's 77%), so the bar says which one it is
   * (usage finding #37).
   */
  scope?: string;
};

/**
 * Evaluate mode's content for the right of the top bar (F5): which model, and
 * its overall Precision / Recall. It takes the place of the review progress;
 * the breakdown and the conditions are in the Evaluation panel.
 */
export function EvaluationHeadline({ summary, status, modelName, model, basis, scope }: Props) {
  const t = useTr();
  if (status === 'loading') {
    return (
      <>
        {model}
        <span className="text-xs text-zinc-500">{t('Loading predictions…', '모델 예측을 불러오는 중…')}</span>
      </>
    );
  }
  if (status === 'failed' || !summary) {
    return (
      <>
      {model}
      <span
        role="status"
        className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-500/40"
      >
        {t('Predictions unavailable', '모델 예측을 쓸 수 없음')}
      </span>
      </>
    );
  }
  return (
    <div className="flex items-center gap-3 text-xs text-zinc-400 tabular-nums" title={basis}>
      {model ??
        (modelName && (
          <span className="rounded px-1.5 py-0.5 text-[11px] text-zinc-300 ring-1 ring-inset ring-zinc-700">
            {modelName}
          </span>
        ))}
      {scope && <span className="whitespace-nowrap text-zinc-300">{scope}</span>}
      <span>
        Precision{' '}
        <span className="font-semibold text-zinc-100">{formatPercent(summary.precision)}</span>
      </span>
      <span>
        Recall <span className="font-semibold text-zinc-100">{formatPercent(summary.recall)}</span>
      </span>
    </div>
  );
}
