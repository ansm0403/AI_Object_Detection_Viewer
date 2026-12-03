import { useTr } from '@/components/language';
import { OUTCOME_COLOR } from '@/lib/evaluation';

const swatch = (color: string, dashed: boolean) => (
  <span
    className={`inline-block h-2.5 w-2.5 rounded-[2px] border ${dashed ? 'border-dashed' : ''}`}
    style={{ borderColor: color }}
  />
);

/**
 * (F10) Legend of the 3D view while uploaded 3D results are on screen.
 *
 * Two things are told apart by two different means, so neither can be read as
 * the other:
 *  - WHOSE box it is, by the line: solid = a label of the dataset, dashed = a
 *    box the model reported (Immutable Rule #6: a model's box must never look
 *    like a measurement);
 *  - WHAT BECAME OF IT, by the colour — the same four colours as the list.
 * A matched model box is drawn next to the label it matched: the gap between
 * the two is the error.
 */
export function ModelBoxLegend() {
  const t = useTr();
  const item = (dashed: boolean, color: string, text: string) => (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {swatch(color, dashed)}
      {text}
    </span>
  );
  return (
    <span data-part="scored-legend" className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
      {item(false, OUTCOME_COLOR.found, t('label found', '라벨: 찾음'))}
      {item(false, OUTCOME_COLOR.missed, t('missed', '놓침'))}
      {item(false, OUTCOME_COLOR['not-scored'], t('not scored', '채점 제외'))}
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span className="text-zinc-500">{t('model:', '모델:')}</span>
        {item(true, OUTCOME_COLOR.found, t('matched', '짝지음'))}
        {item(true, OUTCOME_COLOR['false-alarm'], t('false alarm', '헛짚음'))}
      </span>
    </span>
  );
}
