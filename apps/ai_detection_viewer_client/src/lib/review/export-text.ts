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
export function exportReach(options: {
  practice: boolean;
  /** Scenes the file will cover. */
  scenesCovered: number;
  /** Scenes in the catalog; 0 / unknown → no number. */
  scenesTotal: number;
}): string {
  const { practice, scenesCovered, scenesTotal } = options;
  if (practice) return 'this scene only';
  if (scenesTotal <= 0) return 'all scenes';
  if (scenesCovered < scenesTotal) return `${scenesCovered} of ${scenesTotal} scenes`;
  return scenesTotal === 1 ? '1 scene' : `all ${scenesTotal} scenes`;
}
