// Imported by file, not through the folder's index: the index also exports the
// drawing helpers, which pull three.js in — the Worker only reads.
import { readResultStream } from '@/lib/nuscenes/results/read-file';
import type { ReadMessage, ReadRequest } from './messages';

/**
 * (F10) Reads an uploaded result file OFF the main thread.
 *
 * Why a Worker: the read itself is fast (a 214 MB file in under a second) but
 * it does not give the page a turn while it runs. On the main thread the 3D
 * view stood still for 0.9 s — with chunks of only 16 ms each (measured
 * 2026-11-30). Here the page keeps drawing and only receives progress and the
 * result.
 *
 * The Worker holds no logic of its own: it feeds the file's stream to the pure
 * `readResultStream` and posts what comes back (Immutable Rule #3 — the
 * reading and the verdict are tested functions in `lib/`).
 */

/** The two things of the Worker's global scope that are used (the project's TS lib is the DOM's). */
type WorkerScope = {
  onmessage: ((event: MessageEvent<ReadRequest>) => void) | null;
  postMessage: (message: ReadMessage) => void;
};
const scope = self as unknown as WorkerScope;

/** Progress is posted at most this often; the page does not need every chunk. */
const PROGRESS_EVERY_MS = 80;

scope.onmessage = (event) => {
  void read(event.data);
};

async function read({ file, frames }: ReadRequest): Promise<void> {
  const started = performance.now();
  let lastPosted = 0;
  try {
    const outcome = await readResultStream(file.stream(), new Map(frames), {
      bytesTotal: file.size,
      onProgress: ({ bytesRead }) => {
        const now = performance.now();
        if (now - lastPosted < PROGRESS_EVERY_MS) return;
        lastPosted = now;
        scope.postMessage({ type: 'progress', bytesRead, bytesTotal: file.size });
      },
    });
    scope.postMessage({ type: 'done', outcome, ms: performance.now() - started });
  } catch (error) {
    // Reading the stream itself failed (the file was moved or changed on disk).
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
}
