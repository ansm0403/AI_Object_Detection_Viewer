'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { egoMarkerOutline } from '@/lib/geometry';

/** The name the check scripts find the object by. */
export const EGO_MARKER_NAME = 'ego-marker';

/** The marker's colour — also used by the sample in the 3D view's legend. */
export const EGO_MARKER_COLOR = '#e4e4e7';

/**
 * (usage finding #5) Our own car in the 3D view: a flat arrow on the ground at
 * the origin of the frame, its tip pointing forward. A marker — the legend in
 * `Viewer3D` says it is not the car's size (Immutable Rule #6).
 *
 * ONE object, one draw call: a closed line loop of four points
 * (`lib/geometry/ego-marker`). The geometry never changes — the car is the
 * origin of every frame — so it is built once and nothing is updated per
 * frame. No pointer handler: clicks pass through to the boxes, and a click on
 * empty space still deselects. `depthTest={false}` + a late `renderOrder`, like
 * the path: a thin overlay that is not hidden piece by piece by the points
 * around it.
 *
 * A line LOOP, not line segments, so it is not mistaken for a box by code that
 * walks the scene for box wires (`isLineSegments`).
 */
export function EgoMarker() {
  const geometry = useMemo(() => {
    const made = new THREE.BufferGeometry();
    made.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(egoMarkerOutline().flat(), 3),
    );
    return made;
  }, []);
  // Geometries made by hand are not disposed by R3F (see PointCloud).
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <lineLoop name={EGO_MARKER_NAME} geometry={geometry} renderOrder={9}>
      <lineBasicMaterial color={EGO_MARKER_COLOR} depthTest={false} toneMapped={false} />
    </lineLoop>
  );
}
