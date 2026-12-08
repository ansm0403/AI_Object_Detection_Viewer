// Imported from the files, not from a folder index, and nothing here reaches three.js: the
// worker's bundle stays small (the protobuf runtime + our own code).
import type { SocketLike } from '@/lib/replay/connection';
import type { FromWorker, ToWorker } from '@/lib/replay/messages';
import { StreamReceiver } from '@/lib/replay/receiver';

/**
 * (F14) The receiving side of the stream, off the screen's thread.
 *
 * Why a worker: measured on real LiDAR sweeps, doing this work the way the
 * keyframe view does it would take about 342 ms of every second on the screen's
 * thread (docs/plan-feature/assets/F14/2026-12-08_step0/result.md). Here the
 * WebSocket, the Protobuf decoding, the point math and the photo decoding all
 * happen in this thread; the screen receives finished buffers and draws.
 *
 * The worker has no logic of its own. It wires the browser's WebSocket, timers,
 * `createImageBitmap` and `postMessage` into `StreamReceiver`, which is plain,
 * tested code in `lib/replay` (Immutable Rule #3).
 */

/** The parts of the worker's global scope used here (this project's TS lib is the DOM one). */
type WorkerScope = {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage: (message: FromWorker<ImageBitmap>, transfer?: Transferable[]) => void;
};
const scope = self as unknown as WorkerScope;

const receiver = new StreamReceiver<ImageBitmap>({
  createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  post: (message, transfer) => {
    // A photo is an ImageBitmap: transferring it hands the decoded pixels over without a copy.
    const moved: Transferable[] = transfer ? [...transfer] : [];
    if (message.type === 'photo') moved.push(message.photo);
    scope.postMessage(message, moved);
  },
  // The bytes are copied into the Blob once; the decoding itself happens off this thread too.
  decodePhoto: (data, format) =>
    createImageBitmap(new Blob([data.slice()], { type: `image/${format}` })),
  discardPhoto: (photo) => photo.close(),
  now: () => performance.now(),
});

scope.onmessage = (event) => receiver.handle(event.data);
