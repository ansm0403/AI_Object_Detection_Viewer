'use client';

import { describeNoPath, pathLegend, type PathStatus } from '@/lib/tracks';
import { useLang } from '@/components/language';

const CHIP =
  'inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] text-zinc-300 bg-zinc-950/70 ring-1 ring-zinc-700 whitespace-nowrap';

/**
 * (F9) What the 3D view says about the path while the switch is on.
 *
 * A path is drawn → its legend, in two chips that say two different things
 * (Immutable Rule #6): the dots are box positions, the line between them is not
 * measured. Two chips rather than one line so that they wrap onto a second row
 * in a narrow view (at 1024 px the 3D view is 392 px wide; the two together
 * are wider than that — measured on the mockup).
 *
 * No path → the reason, so that a switch that is on with nothing drawn does not
 * look broken.
 */
export function PathLegend({ status }: { status: PathStatus }) {
  const lang = useLang();
  const none = describeNoPath(status, lang);
  if (none !== null) {
    return (
      <span
        data-part="path-note"
        className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 bg-zinc-950/70 ring-1 ring-zinc-700"
      >
        {none}
      </span>
    );
  }
  const legend = pathLegend(lang);
  return (
    <span data-part="path-legend" className="flex flex-wrap gap-1">
      <span className={CHIP}>
        <span aria-hidden="true" className="inline-block h-[5px] w-[5px] bg-white" />
        {legend.point}
      </span>
      <span className={CHIP}>
        <span aria-hidden="true" className="inline-block h-px w-3.5 bg-white" />
        {legend.line}
      </span>
    </span>
  );
}
