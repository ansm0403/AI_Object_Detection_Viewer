import { NOT_EVALUATED_COLOR, OUTCOME_COLOR } from '@/lib/evaluation';

type Item = { label: string; color: string };

// (F6) With several cameras a box is green when ANY camera's photo found it,
// and red only when every photo that scored it missed it.
const items = (anyCamera: boolean, explain: boolean): Item[] => [
  { label: anyCamera ? 'found by a camera' : 'found', color: OUTCOME_COLOR.found },
  { label: anyCamera ? 'missed by all' : 'missed', color: OUTCOME_COLOR.missed },
  // Grey covers both "not scored" and "outside the camera": neither says
  // anything about the model. One colour, several reasons — the panel names
  // the reason of the box that is selected, and the legend says so where a
  // selection has that panel (usage finding #32). No tooltip: the legend lets
  // clicks through to the scene, so it could never be hovered.
  { label: explain ? 'not scored · select a box for why' : 'not scored', color: NOT_EVALUATED_COLOR },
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
  return (
    <>
      {items(anyCamera, explain).map((item) => (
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
