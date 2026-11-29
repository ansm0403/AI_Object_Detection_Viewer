import { describe, expect, it } from 'vitest';
import { egoToThree, globalToEgo, type Vec3 } from '@/lib/geometry/transforms';
import { parseNuScenes, parseSceneCatalog } from '@/lib/nuscenes';
import type { NuScenesPrepped } from '@/lib/nuscenes';
import { readPublicJson } from '@/lib/nuscenes/test-helpers';
import type { Frame } from '@/lib/types';
import { globalToRender, pathOf, trackOf } from './track';

/**
 * The paths of the SHIPPED data (F9).
 *
 * The expected positions are computed here from the files' own values (the
 * boxes as nuScenes writes them, in the global frame) — not from the parsed
 * frames the tracks are built from. So this fails if the track's way back to
 * the map (render → ego → global) ever drifts from the parser's way in.
 */
const catalog = parseSceneCatalog(readPublicJson('/sample-data/nuscenes/scenes.json'));
if (!catalog) throw new Error('scenes.json did not parse');

type Loaded = { name: string; raw: NuScenesPrepped; frames: Frame[] };
const scenes: Loaded[] = catalog.scenes.map((scene) => {
  const raw = readPublicJson(scene.framesUrl) as NuScenesPrepped;
  return { name: scene.name, raw, frames: parseNuScenes(raw) };
});

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const objectIds = (frames: Frame[]) => new Set(frames.flatMap((frame) => frame.detections3D.map((d) => d.id)));

describe('tracks of the shipped scenes', () => {
  it('place every box where the file says it is: bottom centre = the centre, half the height lower', () => {
    let boxes = 0;
    let worst = 0;
    for (const { raw, frames } of scenes) {
      const fromFile = new Map<string, Vec3>();
      raw.frames.forEach((frame) => {
        for (const a of frame.annotations) {
          fromFile.set(`${frame.token}/${a.instanceToken}`, [a.translation[0], a.translation[1], a.translation[2] - a.size[2] / 2]);
        }
      });
      for (const id of objectIds(frames)) {
        for (const point of trackOf(frames, id).points) {
          const expected = fromFile.get(`${point.frameId}/${id}`);
          if (!expected) throw new Error(`no annotation for ${point.frameId}/${id}`);
          worst = Math.max(worst, distance(point.global, expected));
          boxes += 1;
        }
      }
    }
    expect(boxes).toBe(18538);
    expect(worst).toBeLessThan(1e-6);
  });

  it('give a path that passes through the box of the frame on screen, in every frame of every object', () => {
    let worst = 0;
    for (const { raw, frames } of scenes) {
      const fileFrames = new Map(raw.frames.map((frame) => [frame.token, frame]));
      for (const id of objectIds(frames)) {
        for (const point of trackOf(frames, id).points) {
          // the track's point, shown in ITS OWN frame …
          const egoPose = frames[point.frameIndex].egoPose;
          const fileFrame = fileFrames.get(point.frameId);
          const annotation = fileFrame?.annotations.find((a) => a.instanceToken === id);
          if (!egoPose || !fileFrame || !annotation) throw new Error(`missing data for ${point.frameId}/${id}`);
          const shown = globalToRender(point.global, egoPose);
          // … against the file's box taken into that frame with the file's own pose
          const bottom: Vec3 = [annotation.translation[0], annotation.translation[1], annotation.translation[2] - annotation.size[2] / 2];
          worst = Math.max(worst, distance(shown, egoToThree(globalToEgo(bottom, fileFrame.egoPose))));
        }
      }
    }
    expect(worst).toBeLessThan(1e-6);
  });

  it('have no object that leaves and comes back: every track is one unbroken run of frames', () => {
    let objects = 0;
    let oneFrameOnly = 0;
    for (const { frames } of scenes) {
      for (const id of objectIds(frames)) {
        const points = trackOf(frames, id).points;
        objects += 1;
        if (points.length === 1) oneFrameOnly += 1;
        for (let i = 1; i < points.length; i += 1) {
          expect(points[i].frameIndex).toBe(points[i - 1].frameIndex + 1);
        }
      }
    }
    expect(objects).toBe(911);
    expect(oneFrameOnly).toBe(30);
  });
});

describe('the bus 8a26f7 of scene-0916 (the example of the design doc)', () => {
  const scene = scenes.find((s) => s.name === 'scene-0916');
  if (!scene) throw new Error('scene-0916 is not shipped');
  const id = [...objectIds(scene.frames)].find((objectId) => objectId.startsWith('8a26f7'));
  if (!id) throw new Error('the bus is not in scene-0916');
  const track = trackOf(scene.frames, id);

  it('is in all 41 frames and its boxes are 46.5 m apart in total, measured along the ground', () => {
    expect(track.points).toHaveLength(41);
    let along = 0;
    for (let i = 1; i < track.points.length; i += 1) {
      const a = track.points[i - 1].global;
      const b = track.points[i].global;
      along += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    expect(along).toBeGreaterThan(46.45);
    expect(along).toBeLessThan(46.55);
  });

  it('in frame 12: eleven frames behind it, twenty-nine ahead, forty joined steps', () => {
    const egoPose = scene.frames[11].egoPose;
    if (!egoPose) throw new Error('frame 12 has no car pose');
    const path = pathOf(track, egoPose, 11);
    expect(path.points.filter((p) => p.time === 'past')).toHaveLength(11);
    expect(path.points.filter((p) => p.time === 'current')).toHaveLength(1);
    expect(path.points.filter((p) => p.time === 'future')).toHaveLength(29);
    expect(path.segments.filter((s) => s.time === 'past')).toHaveLength(11);
    expect(path.segments.filter((s) => s.time === 'future')).toHaveLength(29);
  });

  it('would be drawn tens of metres off without the conversion (the car drives 93.5 m in this scene)', () => {
    // frame 1's own coordinates of the bus, used as they are in frame 41 …
    const first = scene.frames[0].detections3D.find((d) => d.id === id);
    const egoPose = scene.frames[40].egoPose;
    if (!first || !egoPose) throw new Error('missing data');
    const converted = pathOf(track, egoPose, 40).points[0].position;
    // … are far from where that position really is, seen from frame 41
    expect(Math.hypot(first.bbox3D.center[0] - converted[0], first.bbox3D.center[2] - converted[2])).toBeGreaterThan(20);
  });
});
