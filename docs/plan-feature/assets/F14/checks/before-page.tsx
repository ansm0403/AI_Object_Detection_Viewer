'use client';

/**
 * F14 step D — the "BEFORE" side of the before / after measurement. NOT part of the app.
 *
 * It shows the same stream the Stream mode shows, but handles every LiDAR sweep the way the
 * keyframe view handles a frame today — all of it on the screen's thread:
 *
 *   1. the WebSocket and the Protobuf decoding run on this thread (no worker)
 *   2. the points become a plain number array in metres (what `response.json()` gives today;
 *      the JSON parsing itself is NOT included, which favours "before")
 *   3. `parseNuScenesPoints` — one {x, y, z} object per point, the app's own function
 *   4. the body of `PointCloud`'s useMemo — `selectVisiblePoints`, `depthRange`, two new
 *      Float32Arrays, `depthToColor` per point, a NEW THREE.BufferGeometry — and the old
 *      geometry is disposed
 *   5. three.js draws it (same point size as the Stream mode, same canvas size)
 *
 * No drop rule: every sweep that arrives is processed, like a frame today.
 *
 * To run: copy this file to apps/ai_detection_viewer_client/src/app/measure-f14/page.tsx, build,
 * run checks/d.js, then delete the copy. It must not be committed into the app.
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { depthRange, depthToColor } from '@/lib/geometry';
import { parseNuScenesPoints } from '@/lib/nuscenes/parser';
import { decodeServerMessage, encodeCommand } from '@/lib/replay/codec';
import type { SceneInfo } from '@/lib/replay/types';
import { selectVisiblePoints } from '@/lib/selectors/visible-detections';

type Report = { sweeps: number; workMs: number[]; frames: number; ended: boolean; points: number };

export default function BeforePage() {
  const host = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    const report: Report = { sweeps: 0, workMs: [], frames: 0, ended: false, points: 0 };
    (window as unknown as { __before: Report }).__before = report;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.setPixelRatio(1);
    renderer.setClearColor('#0a0a0a');
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, el.clientWidth / el.clientHeight, 0.1, 600);
    camera.position.set(-18, 24, 26);
    camera.lookAt(0, 0, -10);
    const material = new THREE.PointsMaterial({ size: 0.12, vertexColors: true, sizeAttenuation: true });
    const cloud = new THREE.Points(new THREE.BufferGeometry(), material);
    scene.add(cloud);

    let info: SceneInfo | null = null;
    let raf = 0;
    const draw = () => {
      report.frames += 1;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    const url = new URLSearchParams(window.location.search).get('url') ?? 'ws://localhost:9090/replay';
    const socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => {
      socket.send(encodeCommand({ type: 'open', scene: 'scene-0916', epoch: 1 }));
    };
    (window as unknown as { __play: () => void }).__play = () => socket.send(encodeCommand({ type: 'play' }));
    socket.onmessage = (event) => {
      const started = performance.now();
      const message = decodeServerMessage(new Uint8Array(event.data as ArrayBuffer));
      if (!message) return;
      if (message.kind === 'scene') info = message.info;
      if (message.kind === 'end') report.ended = true;
      if (message.kind !== 'lidar' || !info) return;

      // 2. what today's points file holds: metres, as plain numbers
      const ints = new Int16Array(message.points.slice().buffer, 0, message.pointCount * 3);
      const flat = new Array<number>(ints.length);
      for (let i = 0; i < ints.length; i += 1) flat[i] = ints[i] * info.lidar.unitM;
      // 3. the app's parser: an object per point, sensor → global → ego → render frame
      const points = parseNuScenesPoints(
        { token: 't', frameEgoPose: message.egoPose, lidar: { points: flat, egoPose: message.egoPose, calibratedSensor: info.lidar.calibratedSensor } },
        't',
      );
      if (!points) return;
      // 4. PointCloud's useMemo body
      const visible = selectVisiblePoints(points, undefined);
      const [zMin, zMax] = depthRange(points);
      const geometry = new THREE.BufferGeometry();
      const positions = new Float32Array(visible.length * 3);
      const colors = new Float32Array(visible.length * 3);
      for (let i = 0; i < visible.length; i += 1) {
        positions[i * 3] = visible[i].x;
        positions[i * 3 + 1] = visible[i].y;
        positions[i * 3 + 2] = visible[i].z;
        const [r, g, b] = depthToColor(visible[i].z, zMin, zMax);
        colors[i * 3] = r;
        colors[i * 3 + 1] = g;
        colors[i * 3 + 2] = b;
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const old = cloud.geometry;
      cloud.geometry = geometry;
      old.dispose();

      report.sweeps += 1;
      report.points = visible.length;
      report.workMs.push(performance.now() - started);
    };

    return () => {
      cancelAnimationFrame(raf);
      socket.close();
      cloud.geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <main style={{ margin: 0, background: '#0a0a0a', color: '#e4e4e7', fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>
      <div style={{ padding: 8 }}>F14 measurement — BEFORE: every sweep handled on the screen&apos;s thread, the keyframe view&apos;s way. Not part of the app.</div>
      {/* The Stream mode's 3D cell is 832 x 508 at 1536 x 700. */}
      <div ref={host} style={{ width: 832, height: 508 }} />
    </main>
  );
}
