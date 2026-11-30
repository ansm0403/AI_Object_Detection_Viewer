import type { KnownFrames } from './read-file';

/**
 * (F10) Every frame the app holds, by scene — what an uploaded result file is
 * read against. A real file covers thousands of frames; only the ones listed
 * here are kept.
 *
 * Returns `null` until EVERY scene of the catalog has settled (arrived or
 * failed). The scenes load in the background a couple at a time; a file read
 * against half of them would report the other half's frames as "frames this
 * app does not hold" — a wrong statement about the file, shown with numbers.
 * A scene that failed contributes no frame (its frames are then honestly
 * "not of this app" for this session).
 *
 * @param scenes  The catalog's scenes, in catalog order (the order of the
 *                per-scene coverage the reader reports).
 * @param states  Load state per scene name; a scene without one was not requested yet.
 * @param loaded  The scenes whose frames are in memory.
 */
export function knownFramesOf(
  scenes: readonly { name: string }[] | null | undefined,
  states: ReadonlyMap<string, string>,
  loaded: ReadonlyMap<string, { frames: readonly { id: string }[] }>,
): KnownFrames | null {
  if (!scenes || scenes.length === 0) return null;
  const settled = scenes.every((scene) => {
    const state = states.get(scene.name);
    return state === 'ready' || state === 'failed';
  });
  if (!settled) return null;
  const known = new Map<string, string>();
  for (const scene of scenes) {
    for (const frame of loaded.get(scene.name)?.frames ?? []) known.set(frame.id, scene.name);
  }
  return known;
}
