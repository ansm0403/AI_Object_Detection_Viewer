/**
 * (F10 step C) The practice result file that ships with the app — what
 * "Download sample results" hands out.
 *
 * It is made FROM THE LABELS by `scripts/make_sample_results.py` (moved,
 * dropped and invented boxes, fixed seed); it is not a model's output, its
 * `meta.synthetic` is `true`, and the app tags it `SYNTHETIC` wherever it is
 * shown. It exists so that a visitor has a file to upload: public result files
 * of real models carry no terms that allow shipping them.
 *
 * `bytes` is the size of the file in the repository; a test compares it with
 * the file on disk, so the size the menu shows cannot go stale silently.
 */
export const SAMPLE_RESULT_FILE = {
  /** Public path (under `public/`). */
  path: '/sample-data/nuscenes/sample-results/synthetic_3d_results.json',
  name: 'synthetic_3d_results.json',
  bytes: 1_305_779,
} as const;
