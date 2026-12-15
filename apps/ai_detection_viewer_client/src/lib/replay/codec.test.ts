import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import { decodeServerMessage, encodeCommand } from './codec';
import { ClientMessageSchema, ErrorCode, ServerMessageSchema } from './gen/replay/v1/replay_pb';

const T = 1_538_984_233_597_010; // a real nuScenes timestamp (µs)
const wirePose = { translation: { x: 1.5, y: -2, z: 0.25 }, rotation: { w: 0.5, x: 0.5, y: -0.5, z: 0.5 } };

function wire(init: Parameters<typeof create<typeof ServerMessageSchema>>[1]): Uint8Array {
  return toBinary(ServerMessageSchema, create(ServerMessageSchema, init));
}

describe('decodeServerMessage', () => {
  it('decodes a LiDAR sweep: time as a plain number, the pose in nuScenes order, the points untouched', () => {
    const points = new Uint8Array([1, 0, 2, 0, 3, 0, 255, 255, 0, 128, 255, 127]);
    const got = decodeServerMessage(
      wire({
        epoch: 7,
        payload: { case: 'lidar', value: { timeUs: BigInt(T), egoPose: wirePose, pointCount: 2, points, isKeyFrame: true } },
      }),
    );
    expect(got).toEqual({
      kind: 'lidar',
      epoch: 7,
      timeUs: T,
      egoPose: { translation: [1.5, -2, 0.25], rotation: [0.5, 0.5, -0.5, 0.5] },
      pointCount: 2,
      points,
      isKeyFrame: true,
    });
  });

  it('keeps microsecond timestamps exact (they are above 2^50)', () => {
    const got = decodeServerMessage(wire({ payload: { case: 'clock', value: { timeUs: BigInt(T + 1) } } }));
    expect(got?.kind === 'clock' && got.timeUs).toBe(T + 1);
    expect(Number.isSafeInteger(T + 1)).toBe(true);
  });

  it('decodes boxes with the instance token as the id and nuScenes field order', () => {
    const got = decodeServerMessage(
      wire({
        epoch: 2,
        payload: {
          case: 'boxes',
          value: {
            timeUs: BigInt(T),
            sampleToken: 's',
            boxes: [
              {
                instanceToken: 'abc',
                category: 'vehicle.car',
                center: { x: 10, y: 20, z: 1 },
                size: { x: 2, y: 4.5, z: 1.6 },
                rotation: { w: 0.7, x: 0, y: 0, z: 0.7 },
              },
            ],
          },
        },
      }),
    );
    expect(got).toEqual({
      kind: 'boxes',
      epoch: 2,
      timeUs: T,
      sampleToken: 's',
      boxes: [{ id: 'abc', category: 'vehicle.car', translation: [10, 20, 1], size: [2, 4.5, 1.6], rotation: [0.7, 0, 0, 0.7] }],
    });
  });

  it('decodes scene info, clock, end and error', () => {
    const scene = decodeServerMessage(
      wire({
        epoch: 1,
        payload: {
          case: 'sceneInfo',
          value: {
            name: 'scene-0916',
            description: 'd',
            startTimeUs: BigInt(T),
            endTimeUs: BigInt(T + 19_900_000),
            lidar: { channel: 'LIDAR_TOP', unitM: 0.01, calibratedSensor: wirePose, sweeps: 399 },
            camera: { channel: 'CAM_FRONT', format: 'webp', width: 960, height: 540, sourceWidth: 1600, sourceHeight: 900, calibratedSensor: wirePose, intrinsic: [1, 2, 3, 4, 5, 6, 7, 8, 9], photos: 240 },
            keyframeTimesUs: [BigInt(T), BigInt(T + 500_000)],
          },
        },
      }),
    );
    expect(scene?.kind).toBe('scene');
    if (scene?.kind !== 'scene') return;
    expect(scene.info.endTimeUs - scene.info.startTimeUs).toBe(19_900_000);
    expect(scene.info.lidar).toEqual({ channel: 'LIDAR_TOP', unitM: 0.01, calibratedSensor: { translation: [1.5, -2, 0.25], rotation: [0.5, 0.5, -0.5, 0.5] }, sweeps: 399 });
    expect(scene.info.camera.intrinsic).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(scene.info.keyframeTimesUs).toEqual([T, T + 500_000]);

    expect(
      decodeServerMessage(wire({ epoch: 3, payload: { case: 'clock', value: { timeUs: BigInt(T), playing: true, speed: 2, droppedLidar: 115n, droppedCamera: 68n } } })),
    ).toEqual({ kind: 'clock', epoch: 3, timeUs: T, playing: true, speed: 2, droppedLidar: 115, droppedCamera: 68 });
    expect(decodeServerMessage(wire({ epoch: 4, payload: { case: 'end', value: {} } }))).toEqual({ kind: 'end', epoch: 4 });
    expect(decodeServerMessage(wire({ epoch: 5, payload: { case: 'error', value: { message: 'No recording named "x".' } } }))).toEqual({
      kind: 'error',
      epoch: 5,
      message: 'No recording named "x".',
    });
  });

  it('turns the daily-limit code into a reason, and leaves an unknown code as a plain error', () => {
    expect(
      decodeServerMessage(wire({ epoch: 6, payload: { case: 'error', value: { message: 'used up', code: ErrorCode.DAILY_LIMIT } } })),
    ).toEqual({ kind: 'error', epoch: 6, message: 'used up', reason: 'daily-limit' });
    // A code from a newer server than this build: still an error, with its text.
    expect(decodeServerMessage(wire({ epoch: 7, payload: { case: 'error', value: { message: 'later', code: 99 } } }))).toEqual({
      kind: 'error',
      epoch: 7,
      message: 'later',
    });
  });

  it('a missing pose becomes the identity instead of crashing', () => {
    const got = decodeServerMessage(wire({ payload: { case: 'camera', value: { timeUs: BigInt(T), data: new Uint8Array([9]) } } }));
    expect(got?.kind === 'camera' && got.egoPose).toEqual({ translation: [0, 0, 0], rotation: [1, 0, 0, 0] });
  });

  it('bytes that are not one of our messages decode to null (nothing throws)', () => {
    expect(decodeServerMessage(new Uint8Array([0xff, 0xff, 0xff, 0x01]))).toBeNull();
    expect(decodeServerMessage(new Uint8Array(0))).toBeNull(); // a message with no payload
    expect(decodeServerMessage(wire({ epoch: 9 }))).toBeNull();
  });
});

describe('encodeCommand', () => {
  const sent = (bytes: Uint8Array) => fromBinary(ClientMessageSchema, bytes).command;

  it('encodes every command the server understands', () => {
    expect(sent(encodeCommand({ type: 'open', scene: 'scene-0916', epoch: 3 }))).toMatchObject({ case: 'open', value: { scene: 'scene-0916', epoch: 3 } });
    expect(sent(encodeCommand({ type: 'play' })).case).toBe('play');
    expect(sent(encodeCommand({ type: 'pause' })).case).toBe('pause');
    expect(sent(encodeCommand({ type: 'seek', timeUs: T, epoch: 4 }))).toMatchObject({ case: 'seek', value: { timeUs: BigInt(T), epoch: 4 } });
    expect(sent(encodeCommand({ type: 'speed', speed: 0.5 }))).toMatchObject({ case: 'setSpeed', value: { speed: 0.5 } });
  });

  it('rounds a fractional seek time to a whole microsecond', () => {
    expect(sent(encodeCommand({ type: 'seek', timeUs: T + 0.6, epoch: 1 }))).toMatchObject({ value: { timeUs: BigInt(T + 1) } });
  });
});
