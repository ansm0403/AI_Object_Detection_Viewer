// Shared distance-filter constants (UI layer — no React/Zustand/Three.js).
//
// The distance filter only applies to measured (nuScenes) frames, where
// `|bbox3D.center|` is a real distance in metres from the ego vehicle. The
// sample scene's farthest box is ~80.8 m, so a 90 m ceiling keeps every box
// visible at the slider's max (the filter is "off" there) while giving a
// useful sweep down through the ~10–40 m band where most boxes sit.
export const DISTANCE_MAX = 90; // metres; slider max == "show all"
export const DISTANCE_STEP = 5; // metres per slider tick

/**
 * A box's distance as the object list prints it: one decimal, rounded UP.
 *
 * The list used to print whole metres (`Math.round`), so a box at 30.4 m read
 * "30 m" and was then hidden by a "≤ 30 m" filter — the row and the filter
 * disagreed (usage finding #17). The filter keeps a box when
 * `distance <= max` and its steps are whole metres, so rounding the printed
 * value UP to 0.1 m makes the two agree for every box: a row that reads
 * "30.0 m" or less is always inside a 30 m filter, and one that reads "30.1 m"
 * never is. The printed value overstates the distance by less than 0.1 m.
 */
export function formatListDistance(metres: number): string {
  if (!Number.isFinite(metres)) return '— m';
  // The epsilon keeps a value that IS a tenth (22.5, stored as 22.499999…9 or
  // 22.500000…1) from being pushed to the next one by floating-point noise.
  const tenths = Math.ceil(metres * 10 - 1e-9);
  return `${(Math.max(tenths, 0) / 10).toFixed(1)} m`;
}
