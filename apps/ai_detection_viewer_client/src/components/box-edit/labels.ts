import { tr, type Lang } from '@/lib/i18n';
import type { ReviewBlock } from '@/lib/review';

/**
 * (F8) Why the box cannot be edited right now, in words. The conditions are the
 * ones that block a verdict (`getReviewBlock`): what cannot be judged cannot be
 * edited either.
 */
export const EDIT_BLOCK_MESSAGES: Record<ReviewBlock, { en: string; ko: string }> = {
  playing: { en: 'Pause playback to edit the box', ko: '재생을 멈추면 박스를 고칠 수 있습니다' },
  'no-selection': {
    en: 'No box is selected. Click a box in the 3D view or in the photo to edit it.',
    ko: '고른 박스가 없습니다. 3D 화면이나 사진에서 고칠 박스를 누르세요.',
  },
  'not-in-frame': {
    en: 'The selected object has no box in this frame.',
    ko: '고른 물체의 박스가 이 프레임에 없습니다.',
  },
  hidden: {
    en: 'This box is hidden by the filters. Close the editor and reset the filters to edit it.',
    ko: '이 박스는 필터에 가려져 있습니다. 편집 화면을 닫고 필터를 풀면 고칠 수 있습니다.',
  },
};

/**
 * (F8) What the box an edit starts from is called on screen. On the practice
 * set that box is NOT the nuScenes label — it may be one of the deliberately
 * wrong ones — so the editor must not call it that (the spirit of Rule #6).
 */
export const labelNameOf = (practice: boolean, lang: Lang): string =>
  practice ? tr(lang, 'practice label', '연습용 라벨') : tr(lang, 'nuScenes label', 'nuScenes 라벨');
