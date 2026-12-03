import type { Lang } from '@/lib/i18n';
import type { ResultFileOutcome } from '@/lib/nuscenes/results/read-file';

/** What the page sends to the Worker: the file, and the frames this app holds. */
export type ReadRequest = {
  file: File;
  /** [frame id, scene name] of every frame of the app. */
  frames: [string, string][];
  /** (F12) The language of the sentence a refused file is answered with. */
  lang: Lang;
};

/** What the Worker sends back. */
export type ReadMessage =
  | { type: 'progress'; bytesRead: number; bytesTotal: number }
  | { type: 'done'; outcome: ResultFileOutcome; ms: number }
  | { type: 'error'; message: string };
