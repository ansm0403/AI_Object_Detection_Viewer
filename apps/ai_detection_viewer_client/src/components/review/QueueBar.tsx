'use client';

import { QUEUE_ORDERS, queueRemainingText, type QueueOrder } from '@/lib/review';
import { useLang } from '@/components/language';

const ORDER_LABELS: Record<QueueOrder, string> = {
  scene: 'Scene order',
  evidence: 'Fewest LiDAR pts',
  // (F6) Was "In camera first": with six cameras every box is in some camera,
  // so the useful grouping is BY camera (the photo changes once per group).
  camera: 'By camera',
  unsure: 'Unsure first',
};

type Props = {
  order: QueueOrder;
  onChangeOrder: (order: QueueOrder) => void;
  /** Unreviewed boxes left in the queue (the filtered, ordered list). */
  remaining: number;
  /**
   * Unreviewed boxes of the frame that the filters hide. With any, the count
   * says so: "0 to review" alone read as "this frame is done" (finding #21).
   */
  hiddenInFrame?: number;
};

/**
 * The thin bar under the object-list title (F4): how the list — and with it
 * the review queue walked by J / K — is ordered, and how many boxes are left.
 */
export function QueueBar({ order, onChangeOrder, remaining, hiddenInFrame = 0 }: Props) {
  const wording = queueRemainingText({ remaining, hiddenInFrame }, useLang());
  return (
    <div className="shrink-0 flex items-center justify-between gap-2 h-7 px-3 border-b border-zinc-800 text-[11px] text-zinc-500">
      <label className="flex items-center gap-1.5 min-w-0">
        {/* Below 1400px the list column is 240px: with the "N hidden" part the
            count is twice as long, and the word gives its 36px to the dropdown
            (measured: the dropdown fell to 55px and read "Scene"). The options
            name themselves ("Scene order", "By camera"). */}
        <span className={wording.hidden ? 'hidden min-[1400px]:inline' : undefined}>Order</span>
        <select
          aria-label="Order"
          value={order}
          onChange={(e) => {
            onChangeOrder(e.target.value as QueueOrder);
            // A focused <select> swallows letter keys (type-ahead), which would
            // silence the J / K / A shortcuts until the user clicks elsewhere.
            e.currentTarget.blur();
          }}
          className="h-5 min-w-0 rounded bg-zinc-800 pl-1.5 pr-1 text-[11px] text-zinc-300 ring-1 ring-inset ring-zinc-700 focus:outline-none focus:ring-sky-400/60"
        >
          {QUEUE_ORDERS.map((value) => (
            <option key={value} value={value}>
              {ORDER_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
      <span className="shrink-0 tabular-nums" title={wording.title}>
        {wording.text}
        {wording.hidden && (
          <span data-part="queue-hidden" className="text-amber-300/90">
            {' '}
            · {wording.hidden}
          </span>
        )}
      </span>
    </div>
  );
}
