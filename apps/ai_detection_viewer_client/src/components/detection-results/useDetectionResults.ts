'use client';

import { tr } from '@/lib/i18n';
import { useLang } from '@/components/language';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DetectionResults } from '@/lib/detection3d';
import type { KnownFrames, ResultFileSummary } from '@/lib/nuscenes/results';
import type { ReadMessage, ReadRequest } from './messages';

/** A result file that was read and accepted. Lives in this tab's memory only. */
export type LoadedResults = {
  fileName: string;
  fileSize: number;
  /** How long reading took, in milliseconds (in the Worker, start to verdict). */
  readMs: number;
  results: DetectionResults;
  summary: ResultFileSummary;
};

/** What is happening with the file that was chosen last. */
export type UploadState =
  | { status: 'idle' }
  /** Being read (or waiting for the app's scenes, which say which frames to keep). */
  | { status: 'reading'; fileName: string; fileSize: number; progress: number }
  /** Read, and not usable: `message` says why. The results in use (if any) are untouched. */
  | { status: 'rejected'; fileName: string; fileSize: number; message: string };

export type DetectionResultsState = {
  /** The uploaded results IN USE, or `null`. */
  loaded: LoadedResults | null;
  /**
   * (step C) A file that was read and CAN be used, waiting for the user's
   * answer ("Use these results?"). Nothing on screen changes until `confirm`;
   * `cancel` forgets it and the results in use (if any) stay.
   */
  candidate: LoadedResults | null;
  /** Use the candidate: it replaces the loaded results and becomes the model on screen. */
  confirm: () => void;
  /** Forget the candidate. */
  cancel: () => void;
  /**
   * Whether the uploaded results are what Evaluate scores and draws — a VIEW
   * setting, like the mode: which model is looked at, not which box is
   * selected (Immutable Rule #2 is about the selection).
   */
  active: boolean;
  setActive: (active: boolean) => void;
  upload: UploadState;
  /** Read this file. A usable one becomes the `candidate`; an unusable one is `upload: rejected`. */
  openFile: (file: File) => void;
  /** Forget the uploaded results. */
  remove: () => void;
  /** Dismiss the message about a rejected file. */
  dismiss: () => void;
};

/**
 * (F10) The 3D detection results a user uploaded, next to — never instead of —
 * the shipped 2D predictions (`predictions` in the page is not touched).
 *
 * @param known  Every frame of the app (frame id → scene), or `null` while the
 *               scenes are still arriving. Reading waits for it: which frames
 *               to keep out of a 6,019-frame file is decided by this list.
 * @param onAccepted  Called when the user chose to use a file that was read —
 *               it is then the model on screen — so the page can put its
 *               filters where they belong for it.
 *
 * (step C) A file is never used the moment it is read: reading ends in a
 * `candidate`, and only `confirm` (the dialog's "Use these results") puts it on
 * screen. An upload can REPLACE results that are being looked at, so — like an
 * import of records — the user first sees what the file holds.
 */
export function useDetectionResults(
  known: KnownFrames | null,
  onAccepted?: () => void,
): DetectionResultsState {
  const [loaded, setLoaded] = useState<LoadedResults | null>(null);
  const [candidate, setCandidate] = useState<LoadedResults | null>(null);
  const [active, setActive] = useState(false);
  const [upload, setUpload] = useState<UploadState>({ status: 'idle' });
  // The file waiting to be read / being read. One at a time: choosing another
  // file replaces it (the effect below stops the read in progress).
  const [pending, setPending] = useState<File | null>(null);

  // Read when a message is worded, never a reason to start the read again.
  const lang = useLang();
  const langRef = useRef(lang);
  const knownRef = useRef(known);
  const onAcceptedRef = useRef(onAccepted);
  useEffect(() => {
    langRef.current = lang;
    knownRef.current = known;
    onAcceptedRef.current = onAccepted;
  }, [lang, known, onAccepted]);
  const scenesReady = known !== null;

  useEffect(() => {
    const frames = knownRef.current;
    if (!pending || !scenesReady || !frames) return;
    const file = pending;
    const fail = (message: string) => {
      setUpload({ status: 'rejected', fileName: file.name, fileSize: file.size, message });
      setPending(null);
    };
    let worker: Worker;
    try {
      // `new URL(…, import.meta.url)` is what lets the bundler find the Worker's
      // file and build it as its own chunk.
      worker = new Worker(new URL('./result-file.worker.ts', import.meta.url));
    } catch (error) {
      // No Worker to be had (a locked-down browser or page): say so in the
      // place a rejected file is shown, instead of taking the page down.
      queueMicrotask(() =>
        fail(
          `${tr(langRef.current, 'This browser could not start the file reader:', '이 브라우저에서 파일 읽기를 시작하지 못했습니다:')} ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
      return;
    }
    worker.onmessage = (event: MessageEvent<ReadMessage>) => {
      const message = event.data;
      if (message.type === 'progress') {
        setUpload({
          status: 'reading',
          fileName: file.name,
          fileSize: file.size,
          progress: message.bytesTotal > 0 ? message.bytesRead / message.bytesTotal : 0,
        });
        return;
      }
      if (message.type === 'error') {
        fail(`${tr(langRef.current, 'The file could not be read:', '파일을 읽지 못했습니다:')} ${message.message}`);
        return;
      }
      if (message.outcome.status === 'rejected') {
        fail(message.outcome.message);
        return;
      }
      // Read, and usable: NOT used yet — the dialog asks first.
      setCandidate({
        fileName: file.name,
        fileSize: file.size,
        readMs: message.ms,
        results: message.outcome.results,
        summary: message.outcome.summary,
      });
      setUpload({ status: 'idle' });
      setPending(null);
    };
    worker.onerror = (event) =>
      fail(
        `${tr(langRef.current, 'The file could not be read:', '파일을 읽지 못했습니다:')} ${event.message || tr(langRef.current, 'the reader stopped', '읽기가 멈췄습니다')}`,
      );
    const request: ReadRequest = { file, frames: [...frames], lang: langRef.current };
    worker.postMessage(request);
    // Another file was chosen, or the page is going away: stop this read.
    return () => worker.terminate();
  }, [pending, scenesReady]);

  const openFile = useCallback((file: File) => {
    // A file chosen while another waits for its answer takes its place.
    setCandidate(null);
    setUpload({ status: 'reading', fileName: file.name, fileSize: file.size, progress: 0 });
    setPending(file);
  }, []);
  const confirm = useCallback(() => {
    if (!candidate) return;
    setLoaded(candidate);
    setActive(true);
    setCandidate(null);
    onAcceptedRef.current?.();
  }, [candidate]);
  const cancel = useCallback(() => setCandidate(null), []);
  const remove = useCallback(() => {
    setLoaded(null);
    setActive(false);
  }, []);
  const dismiss = useCallback(() => {
    setUpload((current) => (current.status === 'rejected' ? { status: 'idle' } : current));
  }, []);

  return useMemo(
    () => ({
      loaded,
      candidate,
      confirm,
      cancel,
      active: active && loaded !== null,
      setActive,
      upload,
      openFile,
      remove,
      dismiss,
    }),
    [loaded, candidate, confirm, cancel, active, upload, openFile, remove, dismiss],
  );
}
