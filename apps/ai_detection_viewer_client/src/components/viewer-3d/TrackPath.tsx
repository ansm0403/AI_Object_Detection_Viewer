'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Path } from '@/lib/tracks';

type Props = {
  /** The selected object's path in the render frame of the frame on screen (`lib/tracks`). */
  path: Path;
};

// Behind the box: as bright as the selected box itself (white = "the selected
// object", the same in the 3D box, the photo and the top view). Ahead of it:
// dim. The brightness is a per-vertex colour, not a second material, so the
// whole line stays ONE draw call and the dots another (two materials would be
// one more call each, measured 2026-11-30).
const BEHIND: readonly [number, number, number] = [1, 1, 1];
const AHEAD: readonly [number, number, number] = [0.36, 0.36, 0.38];

/** Side of a dot on screen, in CSS pixels (it does not shrink with distance). */
const DOT_PX = 5;

/** Names the check scripts find the two objects by. */
const TRACK_PATH_LINE = 'track-path-line';
const TRACK_PATH_DOTS = 'track-path-dots';

/**
 * (F9) The path of the selected object: a dot where its box is in every other
 * frame, and straight lines between neighbouring frames.
 *
 * The dots are box positions; the lines only join them (Immutable Rule #6 —
 * the legend in `Viewer3D` says so). The frame on screen gets no dot: the box
 * itself is there.
 *
 * Two objects, two draw calls, whatever the length of the path. Mounted only
 * while the switch is on and there is something to draw, so with the switch off
 * the scene is exactly what it was before F9. Neither object has a pointer
 * handler: clicks pass through to the boxes, and a click on empty space still
 * deselects.
 */
export function TrackPath({ path }: Props) {
  const lineGeometry = useMemo(() => {
    const positions = new Float32Array(path.segments.length * 6);
    const colors = new Float32Array(path.segments.length * 6);
    path.segments.forEach((segment, i) => {
      const color = segment.time === 'past' ? BEHIND : AHEAD;
      positions.set(path.points[segment.from].position, i * 6);
      positions.set(path.points[segment.to].position, i * 6 + 3);
      colors.set(color, i * 6);
      colors.set(color, i * 6 + 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  }, [path]);

  const dotGeometry = useMemo(() => {
    const dots = path.points.filter((point) => point.time !== 'current');
    const positions = new Float32Array(dots.length * 3);
    const colors = new Float32Array(dots.length * 3);
    dots.forEach((point, i) => {
      positions.set(point.position, i * 3);
      colors.set(point.time === 'past' ? BEHIND : AHEAD, i * 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  }, [path]);

  // Geometries made by hand are not disposed by R3F (see PointCloud).
  useEffect(() => () => lineGeometry.dispose(), [lineGeometry]);
  useEffect(() => () => dotGeometry.dispose(), [dotGeometry]);

  if (path.segments.length === 0) return null;

  return (
    <>
      {/* `depthTest={false}` + a late `renderOrder`: the path is drawn over the
          LiDAR points and the boxes instead of being hidden piece by piece
          behind whatever is nearer. It is a thin overlay, not a solid object. */}
      <lineSegments name={TRACK_PATH_LINE} geometry={lineGeometry} renderOrder={10}>
        <lineBasicMaterial vertexColors depthTest={false} toneMapped={false} />
      </lineSegments>
      <points name={TRACK_PATH_DOTS} geometry={dotGeometry} renderOrder={11}>
        <pointsMaterial
          vertexColors
          size={DOT_PX}
          sizeAttenuation={false}
          depthTest={false}
          toneMapped={false}
        />
      </points>
    </>
  );
}
