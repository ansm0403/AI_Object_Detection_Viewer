/**
 * (F10) Read a nuScenes detection result file as a STREAM of bytes.
 *
 * The file is `{"meta": {…}, "results": {<frame id>: [box, …], …}}` — keys in
 * any order. A real one covers a whole split of the dataset: the public Megvii
 * validation file is 214 MB (6,019 frames) and the training file 1.1 GB, while
 * this app holds a few hundred frames. Reading it whole with `JSON.parse` froze
 * the page for half a second at 214 MB, took 450 MB of memory, and FAILED at
 * 1 GB — a JavaScript string cannot be that long (measured 2026-11-30).
 *
 * So the file is never held as text. The scanner walks the bytes once, as they
 * arrive, and keeps track of only two things: how deep it is in brackets, and
 * whether it is inside a string. With that it knows where each frame's list
 * starts and ends, and it keeps the bytes of
 *   (a) the lists of the frames it was asked for, and
 *   (b) the small `meta` object.
 * Everything else is counted and dropped. Memory stays at the size of what is
 * kept (about 20 MB for the 214 MB file), and a chunk boundary may fall
 * anywhere — in the middle of a number, a key or a multi-byte character.
 *
 * Pure: no React, no store, no DOM. `TextDecoder` exists in browsers, Web
 * Workers and Node alike, so the same function runs in the Worker and in tests.
 */

const QUOTE = 34;
const BACKSLASH = 92;
const LBRACE = 123;
const RBRACE = 125;
const LBRACKET = 91;
const RBRACKET = 93;
const COLON = 58;
const COMMA = 44;
const SPACE = 32;
const TAB = 9;
const LF = 10;
const CR = 13;

/** Keys and top-level strings longer than this are cut (they are only ever compared or shown). */
const MAX_KEPT_STRING_BYTES = 512;
/** How many top-level keys are remembered (to say what kind of file this is). */
const MAX_TOP_KEYS = 32;

export type ScanOutput = {
  /**
   * What the file starts with: a JSON object (`{`), a JSON array (`[`),
   * something else (not the result format, probably not JSON), or nothing.
   */
  root: 'object' | 'array' | 'other' | 'empty';
  /**
   * Every bracket that was opened was closed and no string was left open — the
   * file ends where a JSON document ends. `false` for a download that was cut
   * off, and for most things that are not JSON.
   */
  complete: boolean;
  /** The top-level keys in file order (the first few). */
  topKeys: string[];
  /** Top-level members whose value is a string, e.g. `format` of this app's own exports. */
  topStrings: Record<string, string>;
  /** The `results` member: absent, an object (the format), or anything else. */
  results: 'missing' | 'object' | 'other';
  /** Entries of `results` — frames the file has a value for (whatever the value). */
  framesInFile: number;
  /** Objects directly inside the frames' lists — the boxes of the WHOLE file. */
  boxesInFile: number;
  /** The most boxes any one frame of the file has. */
  maxBoxesInFrame: number;
  /**
   * Frames of the WHOLE file whose list holds more boxes than `boxLimit` (0
   * when the scanner was given no limit). Counted over every frame, used or
   * not, because the benchmark's own loader checks every frame.
   */
  framesOverBoxLimit: number;
  /** The parsed value of each wanted frame that the file has and that could be parsed. */
  frames: Map<string, unknown>;
  /** Wanted frames the file has an entry for whose value could NOT be parsed. */
  unreadableFrames: string[];
  /** The parsed `meta` member, or `undefined` (absent or unreadable). */
  meta: unknown;
  /** Bytes seen. */
  bytes: number;
};

export type ResultScanner = {
  /** Feed the next piece of the file. The chunk is not kept (its bytes are copied where needed). */
  push(chunk: Uint8Array): void;
  /** The file has ended: what was found. */
  end(): ScanOutput;
};

type Capture = { kind: 'frame' | 'meta'; token: string; depth: number; parts: Uint8Array[] };

/**
 * @param wanted  The frame ids whose boxes are kept. The file's other frames
 *                are only counted.
 * @param options.boxLimit  How many boxes a frame may hold before it is counted
 *                in `framesOverBoxLimit`. The scanner knows no format's limit
 *                of its own; without one nothing is counted.
 */
export function createResultScanner(
  wanted: ReadonlySet<string>,
  options: { boxLimit?: number } = {},
): ResultScanner {
  const boxLimit = options.boxLimit ?? Number.POSITIVE_INFINITY;
  const decoder = new TextDecoder('utf-8');
  let depth = 0; // bracket depth OUTSIDE strings
  let inString = false;
  let escaped = false;
  // The string being read, kept only at depth 1 and 2 (keys and top-level values).
  let stringBytes: number[] = [];
  let stringHasEscape = false;
  let lastString: string | null = null;
  let topKey: string | null = null; // key of the top-level member being read
  let topValuePending = false; // at depth 1, after a colon and before the value
  let token: string | null = null; // key inside "results" being read
  let capture: Capture | null = null;
  let captureStart = -1; // index in the CURRENT chunk where the capture (re)starts
  let frameBoxes = 0; // boxes of the frame list being read
  let frameIsList = false; // inside a frame's value that is a list (the format)

  let root: ScanOutput['root'] = 'empty';
  let broken = false; // a closing bracket without an opening one
  let sawResultsKey = false;
  let resultsKind: 'object' | 'other' | null = null;
  const topKeys: string[] = [];
  const topStrings: Record<string, string> = {};
  const frames = new Map<string, unknown>();
  const seenWanted = new Set<string>();
  let meta: unknown;
  let framesInFile = 0;
  let boxesInFile = 0;
  let maxBoxesInFrame = 0;
  let framesOverBoxLimit = 0;
  let bytes = 0;

  const finishString = () => {
    let text = decoder.decode(new Uint8Array(stringBytes));
    if (stringHasEscape) {
      // The bytes are what stands between the quotes, escapes included
      // ("A" is the key "A"). Let JSON undo them.
      try {
        text = JSON.parse(`"${text}"`) as string;
      } catch {
        // an invalid escape: keep the raw text — it will simply match nothing
      }
    }
    stringBytes = [];
    stringHasEscape = false;
    lastString = text;
    if (depth === 1 && topValuePending && topKey !== null) {
      topStrings[topKey] = text;
      topValuePending = false;
    }
  };

  const finishCapture = (chunk: Uint8Array, endExclusive: number) => {
    const done = capture as Capture;
    done.parts.push(chunk.subarray(captureStart, endExclusive));
    let total = 0;
    for (const part of done.parts) total += part.length;
    const all = new Uint8Array(total);
    let offset = 0;
    for (const part of done.parts) {
      all.set(part, offset);
      offset += part.length;
    }
    const value = parseLenientJson(decoder.decode(all));
    if (done.kind === 'meta') {
      meta = value.ok ? value.value : undefined;
    } else if (value.ok) {
      frames.set(done.token, value.value);
    }
    capture = null;
    captureStart = -1;
  };

  function push(chunk: Uint8Array): void {
    let start = 0;
    // A byte-order mark at the very start of the file is not part of the JSON.
    if (bytes === 0 && chunk.length >= 3 && chunk[0] === 0xef && chunk[1] === 0xbb && chunk[2] === 0xbf) {
      start = 3;
    }
    bytes += chunk.length;
    if (capture) captureStart = 0;

    for (let i = start; i < chunk.length; i += 1) {
      const c = chunk[i];

      if (inString) {
        const keep = depth <= 2 && stringBytes.length < MAX_KEPT_STRING_BYTES;
        if (escaped) {
          escaped = false;
          if (keep) stringBytes.push(c);
        } else if (c === BACKSLASH) {
          escaped = true;
          stringHasEscape = true;
          if (keep) stringBytes.push(c);
        } else if (c === QUOTE) {
          inString = false;
          if (depth <= 2) finishString();
        } else if (keep) {
          stringBytes.push(c);
        }
        continue;
      }

      if (c === QUOTE) {
        if (root === 'empty') root = 'other'; // a bare string is not the format
        inString = true;
        continue;
      }
      // Most bytes of a result file are the digits of its numbers ("-", ".",
      // "0"–"9" are 45 … 57): nothing to do, so they leave first.
      if (c >= 45 && c <= 57) {
        if (root === 'empty') root = 'other';
        continue;
      }
      if (c === SPACE || c === LF || c === CR || c === TAB) continue;

      if (root === 'empty') {
        root = c === LBRACE ? 'object' : c === LBRACKET ? 'array' : 'other';
      }

      if (c === COLON) {
        if (depth === 1) {
          topKey = lastString;
          topValuePending = true;
          if (topKey !== null && topKeys.length < MAX_TOP_KEYS) topKeys.push(topKey);
          if (topKey === 'results') sawResultsKey = true;
        } else if (depth === 2 && topKey === 'results' && resultsKind === 'object') {
          token = lastString;
          framesInFile += 1;
          if (token !== null && wanted.has(token)) seenWanted.add(token);
        }
        continue;
      }

      if (c === COMMA) {
        if (depth === 1) topValuePending = false;
        continue;
      }

      if (c === LBRACE || c === LBRACKET) {
        depth += 1;
        if (depth === 2) {
          topValuePending = false;
          if (topKey === 'results') resultsKind = c === LBRACE ? 'object' : 'other';
          else if (topKey === 'meta' && c === LBRACE && root === 'object') {
            capture = { kind: 'meta', token: '', depth: 2, parts: [] };
            captureStart = i;
          }
        } else if (depth === 3 && topKey === 'results' && resultsKind === 'object') {
          frameBoxes = 0;
          frameIsList = c === LBRACKET;
          if (token !== null && wanted.has(token)) {
            capture = { kind: 'frame', token, depth: 3, parts: [] };
            captureStart = i;
          }
        } else if (depth === 4 && frameIsList && c === LBRACE) {
          boxesInFile += 1;
          frameBoxes += 1;
        }
        continue;
      }

      if (c === RBRACE || c === RBRACKET) {
        if (capture && depth === capture.depth) finishCapture(chunk, i + 1);
        if (depth === 3 && frameIsList) {
          if (frameBoxes > maxBoxesInFrame) maxBoxesInFrame = frameBoxes;
          if (frameBoxes > boxLimit) framesOverBoxLimit += 1;
          frameBoxes = 0;
          frameIsList = false;
        }
        depth -= 1;
        if (depth < 0) {
          broken = true;
          depth = 0;
        }
        continue;
      }
      // anything else (digits, letters of true / false / null, signs): no effect
    }

    // Copy: the caller may reuse the chunk's buffer for the next read.
    if (capture) capture.parts.push(chunk.slice(captureStart));
  }

  function end(): ScanOutput {
    const unreadableFrames = [...seenWanted].filter((id) => !frames.has(id));
    return {
      root,
      complete: root !== 'empty' && !broken && depth === 0 && !inString,
      topKeys,
      topStrings,
      results: !sawResultsKey ? 'missing' : (resultsKind ?? 'other'),
      framesInFile,
      boxesInFile,
      maxBoxesInFrame,
      framesOverBoxLimit,
      frames,
      unreadableFrames,
      meta,
      bytes,
    };
  }

  return { push, end };
}

/**
 * `JSON.parse`, but a file written by Python may hold `NaN` and `Infinity`:
 * Python's `json` writes a not-a-number as the bare word `NaN`, which is not
 * JSON, and detectors do produce NaN velocities. Such words become `null`, so
 * one NaN costs the box that has it (or nothing, where a null is allowed)
 * instead of the whole frame.
 */
export function parseLenientJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    try {
      return { ok: true, value: JSON.parse(replaceNonFinite(text)) };
    } catch {
      return { ok: false };
    }
  }
}

/** Replace the bare words NaN, Infinity and -Infinity (outside strings) by null. */
export function replaceNonFinite(text: string): string {
  let out = '';
  let from = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === BACKSLASH) escaped = true;
      else if (ch === QUOTE) inString = false;
      continue;
    }
    if (ch === QUOTE) {
      inString = true;
    } else if (ch === 78 /* N */ && text.startsWith('NaN', i)) {
      out += `${text.slice(from, i)}null`;
      i += 2;
      from = i + 1;
    } else if (ch === 73 /* I */ && text.startsWith('Infinity', i)) {
      const start = i > from && text.charCodeAt(i - 1) === 45 /* - */ ? i - 1 : i;
      out += `${text.slice(from, start)}null`;
      i += 7;
      from = i + 1;
    }
  }
  return out + text.slice(from);
}
