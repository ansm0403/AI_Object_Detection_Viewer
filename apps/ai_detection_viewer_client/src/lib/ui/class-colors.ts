const CLASS_COLORS: Record<string, string> = {
  // COCO palette (person / bicycle / car).
  person: '#86efac',
  bicycle: '#fde047',
  car: '#fca5a5',
  // nuScenes driving classes mapped in lib/nuscenes/parser CATEGORY_MAP. Hues
  // chosen distinct from the three above and from each other; unmapped nuScenes
  // categories still fall back to DEFAULT_COLOR.
  truck: '#fdba74', // orange
  bus: '#c4b5fd', // violet
  motorcycle: '#f9a8d4', // pink
  // (F10) The detection task's own names, as an uploaded 3D result writes them.
  // `pedestrian` is the same objects as the labels' `person`, so it is the same
  // colour. The four classes the palette never had stay on DEFAULT_COLOR, like
  // their labels (`vehicle.trailer`, …) do.
  pedestrian: '#86efac',
};

export const DEFAULT_COLOR = '#38bdf8';
export const SELECTED_COLOR = '#ffffff';

export function getClassColor(className: string): string {
  return CLASS_COLORS[className] ?? DEFAULT_COLOR;
}
