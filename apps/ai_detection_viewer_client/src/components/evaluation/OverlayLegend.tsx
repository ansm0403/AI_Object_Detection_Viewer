import { useTr } from '@/components/language';

/**
 * Legend of the camera image in evaluate mode (F5): which line is the model's
 * and which is the dataset's.
 *
 * "approx." is always there (Immutable Rule #6): a label's 2D rectangle is a
 * 3D box projected into the photo — looser than the object, and not a
 * hand-drawn 2D annotation. Reading an IoU without knowing that misleads.
 */
export function OverlayLegend() {
  const t = useTr();
  return (
    <>
      <span className="inline-flex items-center gap-1">
        <span className="w-3.5 border-t-2 border-zinc-300" />
        {t('model', '모델')}
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="w-3.5 border-t-2 border-dashed border-zinc-300" />
        {t('label · approx. (projected 3D box)', '라벨 · 대략적(3D 박스 투영)')}
      </span>
    </>
  );
}
