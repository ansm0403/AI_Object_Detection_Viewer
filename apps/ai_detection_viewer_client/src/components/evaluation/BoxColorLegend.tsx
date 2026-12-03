import { tr, type Lang } from '@/lib/i18n';
import { useLang } from '@/components/language';
import { NOT_EVALUATED_COLOR, OUTCOME_COLOR } from '@/lib/evaluation';

type Item = { label: string; color: string };

// (F6) With several cameras a box is green when ANY camera's photo found it,
// and red only when every photo that scored it missed it.
const items = (anyCamera: boolean, explain: boolean, lang: Lang): Item[] => [
  {
    label: anyCamera ? tr(lang, 'found by a camera', '어느 카메라든 찾음') : tr(lang, 'found', '찾음'),
    color: OUTCOME_COLOR.found,
  },
  {
    label: anyCamera ? tr(lang, 'missed by all', '모두 놓침') : tr(lang, 'missed', '놓침'),
    color: OUTCOME_COLOR.missed,
  },
  // Grey covers both "not scored" and "outside the camera": neither says
  // anything about the model. One colour, several reasons — the panel names
  // the reason of the box that is selected, and the legend says so where a
  // selection has that panel (usage finding #32). No tooltip: the legend lets
  // clicks through to the scene, so it could never be hovered.
  {
    label: explain
      ? tr(lang, 'not scored · select a box for why', '채점 제외 · 박스를 고르면 이유가 나옵니다')
      : tr(lang, 'not scored', '채점 제외'),
    color: NOT_EVALUATED_COLOR,
  },
];

/**
 * Legend of the 3D view in evaluate mode (F5): what the box colours mean
 * (`boxOutcomeColors`). There is no entry for false alarms on purpose — a model
 * box is 2D only and is not drawn in the 3D view.
 */
export function BoxColorLegend({
  anyCamera = false,
  explain = false,
}: {
  anyCamera?: boolean;
  /** Evaluate mode: selecting a grey box says why it is grey. */
  explain?: boolean;
}) {
  const lang = useLang();
  return (
    <>
      {items(anyCamera, explain, lang).map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1">
          <span
            className="w-2.5 h-2.5 rounded-[2px] border"
            style={{ borderColor: item.color }}
          />
          {item.label}
        </span>
      ))}
    </>
  );
}
