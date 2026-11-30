// F10, design phase (2026-11-30): a PROTOTYPE of reading a nuScenes result file as a stream.
// Not the app's code (that will be a tested TypeScript module): this exists to measure whether a
// 225 MB — or 1.1 GB — result file can be read without holding the whole text in memory.
//
// The file is {"results": {<sample_token>: [box, …], …}, "meta": {…}} (keys in any order).
// The scanner walks the BYTES once, keeps track of nesting depth and of being inside a string, and
// only keeps the bytes of (a) the arrays of the tokens it was asked for and (b) the small `meta`
// object. Everything else is counted and dropped.
//
// Works in Node and in a browser / Web Worker (no imports).
function createResultScanner(wanted /* Set<string> */) {
  const QUOTE = 34, BACKSLASH = 92, LBRACE = 123, RBRACE = 125, LBRACKET = 91, RBRACKET = 93, COLON = 58;
  const decoder = new TextDecoder('utf-8');
  let depth = 0;            // nesting depth OUTSIDE strings
  let inString = false;
  let escaped = false;
  let keyBytes = [];        // bytes of the string being read at depth 1 or 2 (a key candidate)
  let lastString = null;    // the last complete string at depth 1 / 2
  let topKey = null;        // key of the top-level member being read
  let token = null;         // key inside "results" being read
  let capture = null;       // { parts: Uint8Array[], kind: 'frame' | 'meta', token }
  let captureStart = -1;    // index in the current chunk where the capture (re)starts
  const frames = new Map(); // token → parsed array
  let meta;                 // parsed meta
  let samples = 0, boxes = 0, bytes = 0;
  let sawResults = false;
  let error = null;

  function finishCapture(chunk, endExclusive) {
    capture.parts.push(chunk.subarray(captureStart, endExclusive));
    let total = 0; for (const p of capture.parts) total += p.length;
    const all = new Uint8Array(total); let o = 0; for (const p of capture.parts) { all.set(p, o); o += p.length; }
    try {
      const value = JSON.parse(decoder.decode(all));
      if (capture.kind === 'meta') meta = value; else frames.set(capture.token, value);
    } catch (e) { error = error || `could not parse ${capture.kind === 'meta' ? 'meta' : 'the boxes of ' + capture.token}`; }
    capture = null; captureStart = -1;
  }

  function push(chunk /* Uint8Array */) {
    bytes += chunk.length;
    if (capture) captureStart = 0;
    for (let i = 0; i < chunk.length; i += 1) {
      const c = chunk[i];
      if (inString) {
        if (escaped) { escaped = false; if (depth <= 2) keyBytes.push(c); continue; }
        if (c === BACKSLASH) { escaped = true; if (depth <= 2) keyBytes.push(c); continue; }
        if (c === QUOTE) {
          inString = false;
          if (depth <= 2) { lastString = decoder.decode(new Uint8Array(keyBytes)); keyBytes = []; }
          continue;
        }
        if (depth <= 2) keyBytes.push(c);
        continue;
      }
      if (c === QUOTE) { inString = true; continue; }
      if (c === COLON) {
        if (depth === 1) topKey = lastString;
        else if (depth === 2 && topKey === 'results') token = lastString;
        continue;
      }
      if (c === LBRACE || c === LBRACKET) {
        depth += 1;
        if (depth === 2 && topKey === 'results' && c === LBRACE) sawResults = true;
        if (depth === 2 && topKey === 'meta' && c === LBRACE) { capture = { parts: [], kind: 'meta' }; captureStart = i; }
        if (depth === 3 && topKey === 'results' && c === LBRACKET) {
          samples += 1;
          if (wanted.has(token)) { capture = { parts: [], kind: 'frame', token }; captureStart = i; }
        }
        if (depth === 4 && topKey === 'results' && c === LBRACE) boxes += 1;
        continue;
      }
      if (c === RBRACE || c === RBRACKET) {
        if (capture && ((capture.kind === 'frame' && depth === 3) || (capture.kind === 'meta' && depth === 2))) finishCapture(chunk, i + 1);
        depth -= 1;
        continue;
      }
    }
    if (capture) capture.parts.push(chunk.slice(captureStart)); // copy: the chunk's buffer may be reused
  }
  function end() {
    return { frames, meta, samples, boxes, bytes, sawResults, complete: depth === 0 && !inString, error };
  }
  return { push, end };
}

if (typeof module !== 'undefined') module.exports = { createResultScanner };
