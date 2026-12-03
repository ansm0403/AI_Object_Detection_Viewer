import { tr, type Lang } from '@/lib/i18n';

/**
 * How far a download of the Export menu reaches, in a few words (usage finding
 * #47).
 *
 * The same "Download JSON" writes every scene on the real annotations and only
 * the scene on screen on the practice set — the practice set of another scene
 * is not loaded, so its records cannot be checked against its boxes. The menu's
 * first line counts the records of the whole scope either way, so the item
 * itself says what the FILE covers.
 */
export function exportReach(
  options: {
    practice: boolean;
    /** Scenes the file will cover. */
    scenesCovered: number;
    /** Scenes in the catalog; 0 / unknown → no number. */
    scenesTotal: number;
  },
  lang: Lang = 'en',
): string {
  const { practice, scenesCovered, scenesTotal } = options;
  if (practice) return tr(lang, 'this scene only', '이 장면만');
  if (scenesTotal <= 0) return tr(lang, 'all scenes', '모든 장면');
  if (scenesCovered < scenesTotal) {
    return tr(lang, `${scenesCovered} of ${scenesTotal} scenes`, `장면 ${scenesTotal}개 중 ${scenesCovered}개`);
  }
  return tr(
    lang,
    scenesTotal === 1 ? '1 scene' : `all ${scenesTotal} scenes`,
    scenesTotal === 1 ? '장면 1개' : `장면 ${scenesTotal}개 전부`,
  );
}
