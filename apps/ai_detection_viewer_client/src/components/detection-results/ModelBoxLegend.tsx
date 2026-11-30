/**
 * (F10) Legend of the 3D view while uploaded 3D results are on screen: which
 * boxes are the dataset's and which the model's.
 *
 * Solid = a label (in its class colour). Dashed = a box the model reported.
 * The line style, not the colour, carries the difference — so it survives when
 * the colours come to mean something else (Immutable Rule #6: a model's box
 * must never read as a measurement).
 */
export function ModelBoxLegend({ color }: { color: string }) {
  return (
    <>
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-zinc-300" />
        label
      </span>
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <span
          className="inline-block h-2.5 w-2.5 rounded-[2px] border border-dashed"
          style={{ borderColor: color }}
        />
        model box · not scored
      </span>
    </>
  );
}
