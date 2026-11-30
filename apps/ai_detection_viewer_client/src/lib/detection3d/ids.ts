/**
 * (F10) Ids of 3D model boxes.
 *
 * A model box is selected through the same `selectedObjectId` as everything
 * else (Immutable Rule #2), so its id must never collide with
 *  - a label's id (a nuScenes instance token: 32 hex characters), or
 *  - a 2D prediction's id (`pred:<frame>:<camera>:<index>`, `lib/evaluation/parse`).
 * The prefix guarantees both.
 *
 * The id names the frame and the box's POSITION in the file's list for that
 * frame. A result file has no ids of its own; the position is the one thing
 * that identifies a box and is the same every time the same file is read.
 * A model box does not continue into the next frame: nothing links the 17th
 * box of one frame to any box of another.
 */
const MODEL_BOX_ID_PREFIX = 'det3d:';

export function modelBoxId(frameId: string, index: number): string {
  return `${MODEL_BOX_ID_PREFIX}${frameId}:${index}`;
}

export function isModelBoxId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(MODEL_BOX_ID_PREFIX);
}

/** The frame a model box id belongs to, or `null` when `id` is not one. */
export function frameOfModelBoxId(id: string | null | undefined): string | null {
  if (typeof id !== 'string' || !id.startsWith(MODEL_BOX_ID_PREFIX)) return null;
  const rest = id.slice(MODEL_BOX_ID_PREFIX.length);
  const cut = rest.lastIndexOf(':');
  return cut > 0 ? rest.slice(0, cut) : null;
}
