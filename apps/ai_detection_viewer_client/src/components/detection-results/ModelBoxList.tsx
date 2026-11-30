'use client';

import { getClassColor } from '@/lib/ui/class-colors';
import { PANEL_CLASS, PanelHeader, useScrollSelectedIntoView } from '@/components/workspace';
import type { FrameModelBox } from './useFrameModelBoxes';

type Props = {
  /** The frame's model boxes that pass the filters, highest score first. */
  boxes: readonly FrameModelBox[];
  /** Boxes the file has for this frame at any score; `null` = no entry for this frame. */
  inFile: number | null;
  minScore: number;
  /** `selectedObjectId` when it is one of `boxes`, else null. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** e.g. "J / K to step". */
  stepHint?: string;
};

/** The position of a box in the file's list for its frame — the last part of its id. */
const positionOf = (id: string) => id.slice(id.lastIndexOf(':') + 1);

/**
 * (F10) The list while uploaded 3D results are on screen: the model's boxes
 * for THIS FRAME, highest score first. A click selects through the single
 * `selectedObjectId`, like every other list.
 *
 * The rows are the model's own statements (class, score) and where each box is.
 * Nothing here says whether a box is right — the boxes are not compared with
 * the labels in this list.
 */
export function ModelBoxList({ boxes, inFile, minScore, selectedId, onSelect, stepHint }: Props) {
  const selectedIndex = boxes.findIndex((box) => box.id === selectedId);
  const selectedRef = useScrollSelectedIntoView(selectedId, String(selectedIndex));

  const empty =
    inFile === null
      ? 'The result file has no entry for this frame.'
      : inFile === 0
        ? 'The file lists no box for this frame.'
        : boxes.length === 0
          ? 'No model box passes the score and class filters.'
          : null;

  return (
    <div className={`flex flex-col h-full ${PANEL_CLASS}`} onClick={() => onSelect(null)}>
      <div onClick={(event) => event.stopPropagation()}>
        <PanelHeader title="Model boxes" count={inFile === null ? undefined : boxes.length}>
          {/* Only the scope tag: with "distance · score" next to it the title
              wrapped onto a second line in the 272px column (seen in the first
              capture). The two columns are named in each cell's tooltip. */}
          <span
            className="shrink-0 whitespace-nowrap rounded px-1 py-px text-[11px] font-semibold text-zinc-300 ring-1 ring-inset ring-zinc-700"
            title="The model's 3D boxes for the frame on screen — not one photo's. Columns: distance from the car, the model's score, position in the file."
          >
            frame · 3D
          </span>
        </PanelHeader>
      </div>

      {empty ? (
        <div className="flex-1 flex items-center justify-center px-4 text-center">
          <p className="text-sm text-zinc-500">{empty}</p>
        </div>
      ) : (
        <ul className="flex-1 overflow-y-auto divide-y divide-zinc-800/70">
          {boxes.map((box) => {
            const isSelected = box.id === selectedId;
            return (
              <li
                key={box.id}
                ref={isSelected ? selectedRef : undefined}
                data-selected={isSelected ? 'true' : undefined}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(box.id);
                }}
                className={[
                  'flex items-center gap-1.5 min-[1400px]:gap-2 px-3 h-8 cursor-pointer select-none',
                  'transition-colors duration-100',
                  isSelected ? 'bg-sky-400/10 ring-1 ring-inset ring-sky-400/60' : 'hover:bg-zinc-800/60',
                ].join(' ')}
              >
                {/* A dashed square: the mark of a model box in the 3D view too. */}
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-dashed border-sky-300"
                />
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: getClassColor(box.class) }}
                />
                <span title={`Model box: ${box.class}`} className="flex-1 min-w-0 text-sm text-zinc-100 truncate">
                  {box.class}
                </span>
                <span
                  title="Distance of the box centre from the ego vehicle"
                  className="text-[11px] text-zinc-500 tabular-nums w-9 text-right shrink-0"
                >
                  {Math.round(box.distance)} m
                </span>
                <span
                  title="The model's score for this box"
                  className="text-[11px] text-zinc-300 tabular-nums w-7 text-right shrink-0"
                >
                  {box.score.toFixed(2)}
                </span>
                <span
                  title={box.id}
                  className="hidden min-[1400px]:inline shrink-0 w-12 text-right font-mono text-[11px] text-zinc-500"
                >
                  #{positionOf(box.id)}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {inFile !== null && (
        <p
          className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-t border-zinc-800 text-[11px] text-zinc-500"
          onClick={(event) => event.stopPropagation()}
        >
          <span
            className="min-w-0 truncate tabular-nums"
            title={`How many of the boxes the file has for this frame are listed. The others score below the minimum score (${minScore.toFixed(2)}) or are of a class that is switched off.`}
          >
            {boxes.length} of {inFile} in the file
          </span>
          {stepHint && boxes.length > 0 && (
            <span data-part="step-hint" className="shrink-0 whitespace-nowrap">
              {stepHint}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
