/**
 * F14 — bytes on the WebSocket <-> the plain types of `./types`.
 *
 * The only file that touches the generated Protobuf code (`./gen`, made from
 * `proto/replay/v1/replay.proto` by `npm run proto`). Parsing lives here, outside
 * React and the store (Immutable Rule #3), and it runs in the Web Worker.
 *
 * Error default: bytes that are not one of our messages decode to `null` — the
 * caller skips them; nothing throws.
 */
import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import {
  ClientMessageSchema,
  ErrorCode,
  ServerMessageSchema,
  type Pose as WirePose,
} from './gen/replay/v1/replay_pb';
import type { Command, Incoming, Pose, SceneInfo } from './types';

const IDENTITY: Pose = { translation: [0, 0, 0], rotation: [1, 0, 0, 0] };

function pose(p: WirePose | undefined): Pose {
  if (!p) return IDENTITY;
  const t = p.translation;
  const r = p.rotation;
  return {
    translation: [t?.x ?? 0, t?.y ?? 0, t?.z ?? 0],
    rotation: r ? [r.w, r.x, r.y, r.z] : [1, 0, 0, 0],
  };
}

/** Decodes one server message. `null` when the bytes are not a message we know. */
export function decodeServerMessage(bytes: Uint8Array): Incoming | null {
  let m;
  try {
    m = fromBinary(ServerMessageSchema, bytes);
  } catch {
    return null;
  }
  const epoch = m.epoch;
  const payload = m.payload;
  switch (payload.case) {
    case 'sceneInfo': {
      const v = payload.value;
      const info: SceneInfo = {
        name: v.name,
        description: v.description,
        startTimeUs: Number(v.startTimeUs),
        endTimeUs: Number(v.endTimeUs),
        lidar: {
          channel: v.lidar?.channel ?? '',
          unitM: v.lidar?.unitM ?? 0.01,
          calibratedSensor: pose(v.lidar?.calibratedSensor),
          sweeps: v.lidar?.sweeps ?? 0,
        },
        camera: {
          channel: v.camera?.channel ?? '',
          format: v.camera?.format ?? '',
          width: v.camera?.width ?? 0,
          height: v.camera?.height ?? 0,
          sourceWidth: v.camera?.sourceWidth ?? 0,
          sourceHeight: v.camera?.sourceHeight ?? 0,
          calibratedSensor: pose(v.camera?.calibratedSensor),
          intrinsic: v.camera ? [...v.camera.intrinsic] : [],
          photos: v.camera?.photos ?? 0,
        },
        keyframeTimesUs: v.keyframeTimesUs.map(Number),
      };
      return { kind: 'scene', epoch, info };
    }
    case 'lidar': {
      const v = payload.value;
      return {
        kind: 'lidar',
        epoch,
        timeUs: Number(v.timeUs),
        egoPose: pose(v.egoPose),
        pointCount: v.pointCount,
        points: v.points,
        isKeyFrame: v.isKeyFrame,
      };
    }
    case 'camera': {
      const v = payload.value;
      return {
        kind: 'camera',
        epoch,
        timeUs: Number(v.timeUs),
        egoPose: pose(v.egoPose),
        data: v.data,
        isKeyFrame: v.isKeyFrame,
      };
    }
    case 'boxes': {
      const v = payload.value;
      return {
        kind: 'boxes',
        epoch,
        timeUs: Number(v.timeUs),
        sampleToken: v.sampleToken,
        boxes: v.boxes.map((b) => ({
          id: b.instanceToken,
          category: b.category,
          translation: [b.center?.x ?? 0, b.center?.y ?? 0, b.center?.z ?? 0],
          size: [b.size?.x ?? 0, b.size?.y ?? 0, b.size?.z ?? 0],
          rotation: b.rotation ? [b.rotation.w, b.rotation.x, b.rotation.y, b.rotation.z] : [1, 0, 0, 0],
        })),
      };
    }
    case 'clock': {
      const v = payload.value;
      return {
        kind: 'clock',
        epoch,
        timeUs: Number(v.timeUs),
        playing: v.playing,
        speed: v.speed,
        droppedLidar: Number(v.droppedLidar),
        droppedCamera: Number(v.droppedCamera),
      };
    }
    case 'end':
      return { kind: 'end', epoch };
    case 'error':
      // A code this build does not know (a newer server) is just an error with a text.
      return payload.value.code === ErrorCode.DAILY_LIMIT
        ? { kind: 'error', epoch, message: payload.value.message, reason: 'daily-limit' }
        : { kind: 'error', epoch, message: payload.value.message };
    default:
      return null;
  }
}

/** Encodes one command for the server. */
export function encodeCommand(command: Command): Uint8Array {
  switch (command.type) {
    case 'open':
      return wrap({ case: 'open', value: { scene: command.scene, epoch: command.epoch } });
    case 'play':
      return wrap({ case: 'play', value: {} });
    case 'pause':
      return wrap({ case: 'pause', value: {} });
    case 'seek':
      return wrap({
        case: 'seek',
        value: { timeUs: BigInt(Math.round(command.timeUs)), epoch: command.epoch },
      });
    case 'speed':
      return wrap({ case: 'setSpeed', value: { speed: command.speed } });
  }
}

function wrap(command: MessageInitShape<typeof ClientMessageSchema>['command']): Uint8Array {
  return toBinary(ClientMessageSchema, create(ClientMessageSchema, { command }));
}
