import type { RejectReason, ReviewBlock, Verdict } from '@/lib/review';

// UI wording for the review data. The stored / exported values stay the stable
// codes (`wrong_size`); only what the reviewer reads lives here.

export const REJECT_REASON_LABELS: Record<RejectReason, string> = {
  wrong_class: 'Wrong class',
  wrong_size: 'Wrong size',
  wrong_position: 'Wrong position',
  wrong_heading: 'Wrong heading',
  not_an_object: 'Not an object',
  other: 'Other',
};

export const VERDICT_LABELS: Record<Verdict, string> = {
  approved: 'Approved',
  rejected: 'Rejected',
  unsure: 'Unsure',
};

/** Shown in place of the status line while a verdict cannot be given. */
export const REVIEW_BLOCK_MESSAGES: Record<ReviewBlock, { en: string; ko: string }> = {
  playing: { en: 'Pause playback to review', ko: '재생을 멈추면 검수할 수 있습니다' },
  'no-selection': { en: 'Select a box to review', ko: '검수할 박스를 고르세요' },
  'not-in-frame': { en: 'Selected object is not in this frame', ko: '고른 물체가 이 프레임에 없습니다' },
  hidden: {
    en: 'Hidden by filters · reset filters to review',
    ko: '필터에 가려졌습니다 · 필터를 풀면 검수할 수 있습니다',
  },
};
