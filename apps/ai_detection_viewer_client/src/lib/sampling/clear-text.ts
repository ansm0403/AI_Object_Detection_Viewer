import { tr, type Lang } from '@/lib/i18n';
import type { ResetWording } from '@/lib/review';

/**
 * What the "clear every verdict" item of the sample check's menu says — the
 * same three-line shape as the label review's delete item
 * (`resetWording`, lib/review), so the two menus read alike.
 *
 * It clears the verdicts of the sample check and nothing else: the label
 * reviews (real and practice) and the box edits are different record sets.
 */
export function clearWording(count: number, lang: Lang = 'en'): ResetWording {
  return {
    label: 'Clear all verdicts…',
    reach: tr(lang, 'this sample check', '표본 검수만'),
    armed: {
      action: tr(
        lang,
        count === 1 ? 'Click again to clear 1 verdict' : `Click again to clear all ${count} verdicts`,
        `한 번 더 누르면 판정 ${count}개를 지웁니다`,
      ),
      what: tr(lang, 'sample-check verdicts · no undo', '표본 검수 판정 · 되돌릴 수 없습니다'),
      kept: tr(
        lang,
        'kept: your reviews · practice reviews · box edits',
        '남는 것: 실제 검수 기록 · 연습 검수 기록 · 고친 박스',
      ),
    },
  };
}
