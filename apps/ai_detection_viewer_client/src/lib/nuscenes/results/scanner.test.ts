import { describe, expect, it } from 'vitest';
import { createResultScanner, parseLenientJson, replaceNonFinite, type ScanOutput } from './scanner';

const encoder = new TextEncoder();

/** Scan `text`, cut into chunks of `chunkSize` bytes (default: one chunk). */
function scan(text: string, wanted: string[], chunkSize = Infinity): ScanOutput {
  const bytes = encoder.encode(text);
  const scanner = createResultScanner(new Set(wanted));
  if (!Number.isFinite(chunkSize)) scanner.push(bytes);
  else for (let i = 0; i < bytes.length; i += chunkSize) scanner.push(bytes.subarray(i, i + chunkSize));
  return scanner.end();
}

const box = (token: string, name = 'car', score = 0.5) => ({
  sample_token: token,
  translation: [601.25, 1647.5, 1.125],
  size: [1.9, 4.6, 1.7],
  rotation: [0.9238795, 0, 0, 0.3826834],
  velocity: [1.5, -0.25],
  detection_name: name,
  detection_score: score,
  attribute_name: 'vehicle.moving',
});

const FILE = {
  meta: { use_camera: false, use_lidar: true, use_radar: false, use_map: false, use_external: false },
  results: {
    aaa: [box('aaa'), box('aaa', 'pedestrian', 0.25)],
    bbb: [box('bbb', 'bus', 0.75)],
    ccc: [],
    ddd: [box('ddd'), box('ddd'), box('ddd')],
  },
};
const TEXT = JSON.stringify(FILE);

describe('createResultScanner', () => {
  it('keeps the lists of the wanted frames exactly as JSON.parse reads them', () => {
    const out = scan(TEXT, ['aaa', 'ccc', 'ddd']);
    expect(out.root).toBe('object');
    expect(out.complete).toBe(true);
    expect(out.results).toBe('object');
    expect([...out.frames.keys()]).toEqual(['aaa', 'ccc', 'ddd']);
    expect(out.frames.get('aaa')).toEqual(FILE.results.aaa);
    expect(out.frames.get('ccc')).toEqual([]);
    expect(out.frames.get('ddd')).toEqual(FILE.results.ddd);
    expect(out.unreadableFrames).toEqual([]);
  });

  it('counts every frame and every box of the file, wanted or not', () => {
    const out = scan(TEXT, ['aaa']);
    expect(out.framesInFile).toBe(4);
    expect(out.boxesInFile).toBe(6);
    expect(out.maxBoxesInFrame).toBe(3);
    expect(out.frames.size).toBe(1);
    expect(out.bytes).toBe(encoder.encode(TEXT).length);
  });

  it('reads the small meta object', () => {
    expect(scan(TEXT, []).meta).toEqual(FILE.meta);
  });

  it('(step C) counts the frames over a box limit it is given — every frame of the file, wanted or not, in any chunking', () => {
    const over = (limit: number | undefined, chunk = Infinity) => {
      const bytes = encoder.encode(TEXT);
      const scanner = createResultScanner(new Set(['aaa']), limit === undefined ? {} : { boxLimit: limit });
      if (!Number.isFinite(chunk)) scanner.push(bytes);
      else for (let i = 0; i < bytes.length; i += chunk) scanner.push(bytes.subarray(i, i + chunk));
      return scanner.end().framesOverBoxLimit;
    };
    expect(over(undefined)).toBe(0); // no limit given: nothing is counted
    expect(over(3)).toBe(0); // three boxes are AT the limit, not over it
    expect(over(2)).toBe(1); // ddd
    expect(over(1)).toBe(2); // aaa and ddd
    expect(over(0)).toBe(3); // the empty list of ccc is not over 0
    expect(over(1, 7)).toBe(2);
  });

  it('gives the same result when the file arrives one byte at a time', () => {
    const whole = scan(TEXT, ['aaa', 'bbb', 'ccc', 'ddd']);
    for (const size of [1, 2, 3, 7, 64]) {
      const pieces = scan(TEXT, ['aaa', 'bbb', 'ccc', 'ddd'], size);
      expect([...pieces.frames]).toEqual([...whole.frames]);
      expect(pieces.meta).toEqual(whole.meta);
      expect(pieces.framesInFile).toBe(whole.framesInFile);
      expect(pieces.boxesInFile).toBe(whole.boxesInFile);
      expect(pieces.complete).toBe(true);
    }
  });

  it('does not depend on the order of the top-level keys or on white space', () => {
    const reversed = JSON.stringify({ results: FILE.results, meta: FILE.meta }, null, 2);
    const out = scan(reversed, ['bbb'], 5);
    expect(out.frames.get('bbb')).toEqual(FILE.results.bbb);
    expect(out.meta).toEqual(FILE.meta);
    expect(out.topKeys).toEqual(['results', 'meta']);
  });

  it('is not fooled by brackets, quotes and colons inside strings', () => {
    const tricky = {
      meta: { note: 'a "quoted" } ] { [ : , \\ note', use_lidar: true },
      results: {
        aaa: [{ ...box('aaa'), attribute_name: '}]{[":,\\' }],
        bbb: [box('bbb')],
      },
    };
    const out = scan(JSON.stringify(tricky), ['aaa', 'bbb'], 3);
    expect(out.frames.get('aaa')).toEqual(tricky.results.aaa);
    expect(out.frames.get('bbb')).toEqual(tricky.results.bbb);
    expect(out.meta).toEqual(tricky.meta);
    expect(out.framesInFile).toBe(2);
    expect(out.boxesInFile).toBe(2);
    expect(out.complete).toBe(true);
  });

  it('matches a frame id that is written with an escape', () => {
    // "aaa" is the key "aaa"
    const text = `{"results":{"\\u0061aa":[{"detection_name":"car"}]}}`;
    const out = scan(text, ['aaa']);
    expect(out.frames.get('aaa')).toEqual([{ detection_name: 'car' }]);
  });

  it('keeps multi-byte characters intact across chunk boundaries', () => {
    const text = JSON.stringify({ meta: { note: '모델 결과 — ünïcode' }, results: { aaa: [{ attribute_name: '보행자' }] } });
    const out = scan(text, ['aaa'], 1);
    expect(out.meta).toEqual({ note: '모델 결과 — ünïcode' });
    expect(out.frames.get('aaa')).toEqual([{ attribute_name: '보행자' }]);
  });

  it('skips a byte-order mark at the start', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...encoder.encode(TEXT)]);
    const scanner = createResultScanner(new Set(['aaa']));
    scanner.push(bytes);
    const out = scanner.end();
    expect(out.root).toBe('object');
    expect(out.frames.get('aaa')).toEqual(FILE.results.aaa);
  });

  it('copies what it keeps: the caller may reuse the chunk buffer', () => {
    const bytes = encoder.encode(TEXT);
    const scanner = createResultScanner(new Set(['aaa', 'ddd']));
    const buffer = new Uint8Array(16);
    for (let i = 0; i < bytes.length; i += 16) {
      const piece = bytes.subarray(i, i + 16);
      buffer.set(piece);
      scanner.push(buffer.subarray(0, piece.length));
      buffer.fill(0);
    }
    const out = scanner.end();
    expect(out.frames.get('aaa')).toEqual(FILE.results.aaa);
    expect(out.frames.get('ddd')).toEqual(FILE.results.ddd);
  });

  describe('files that are not a complete result', () => {
    it('says a file is incomplete when it is cut off', () => {
      for (const cut of [10, Math.floor(TEXT.length / 2), TEXT.length - 1]) {
        const out = scan(TEXT.slice(0, cut), ['aaa', 'ddd']);
        expect(out.complete).toBe(false);
      }
    });

    it('still has the frames that were complete before the cut', () => {
      const cut = TEXT.indexOf('"ddd"') + 20;
      const out = scan(TEXT.slice(0, cut), ['aaa', 'ddd']);
      expect(out.complete).toBe(false);
      expect(out.frames.get('aaa')).toEqual(FILE.results.aaa);
      expect(out.frames.has('ddd')).toBe(false);
    });

    it('reports an empty file and a file of white space as empty', () => {
      expect(scan('', ['aaa']).root).toBe('empty');
      expect(scan('  \n\t ', ['aaa']).root).toBe('empty');
      expect(scan('', ['aaa']).complete).toBe(false);
    });

    it('reports what the file starts with when it is not an object', () => {
      expect(scan('[1, 2, 3]', []).root).toBe('array');
      expect(scan('sample_token,x,y,z\nabc,1,2,3\n', []).root).toBe('other');
      expect(scan('"just a string"', []).root).toBe('other');
      expect(scan('42', []).root).toBe('other');
      expect(scan('<html><body>{"results":{}}</body></html>', []).root).toBe('other');
    });

    it('reports a missing results member, with the keys it did find', () => {
      const out = scan(JSON.stringify({ format: 'ai-detection-viewer/review@3', scope: 'nuscenes', scenes: [{ a: 1 }] }), ['aaa']);
      expect(out.results).toBe('missing');
      expect(out.topKeys).toEqual(['format', 'scope', 'scenes']);
      expect(out.topStrings).toEqual({ format: 'ai-detection-viewer/review@3', scope: 'nuscenes' });
      expect(out.framesInFile).toBe(0);
    });

    it('reports results that is a list (or a scalar) as not the format', () => {
      expect(scan(JSON.stringify({ results: [box('aaa')] }), ['aaa']).results).toBe('other');
      expect(scan('{"results": null}', ['aaa']).results).toBe('other');
      expect(scan('{"results": 3}', ['aaa']).results).toBe('other');
      expect(scan(JSON.stringify({ results: [box('aaa')] }), ['aaa']).framesInFile).toBe(0);
    });

    it('does not take a results member that is nested deeper for the real one', () => {
      const out = scan(JSON.stringify({ data: { results: { aaa: [box('aaa')] } } }), ['aaa']);
      expect(out.results).toBe('missing');
      expect(out.frames.size).toBe(0);
    });

    it('lists a wanted frame whose value is not readable, and keeps the others', () => {
      const text = '{"results":{"aaa":null,"bbb":[{"detection_name":"car"}],"ccc":[{"x":tru}]}}';
      const out = scan(text, ['aaa', 'bbb', 'ccc']);
      expect(out.framesInFile).toBe(3);
      expect(out.frames.get('bbb')).toEqual([{ detection_name: 'car' }]);
      expect(out.unreadableFrames.sort()).toEqual(['aaa', 'ccc']);
    });

    it('hands over a frame whose value is an object as it is (the reader decides)', () => {
      const out = scan('{"results":{"aaa":{"detection_name":"car"}}}', ['aaa']);
      expect(out.frames.get('aaa')).toEqual({ detection_name: 'car' });
      expect(out.boxesInFile).toBe(0);
    });

    it('reports a stray closing bracket as incomplete', () => {
      expect(scan('{"results":{}}}', []).complete).toBe(false);
    });

    it('cuts an absurdly long top-level string instead of keeping it', () => {
      const out = scan(JSON.stringify({ format: 'x'.repeat(5000), results: {} }), []);
      expect(out.topStrings.format.length).toBe(512);
      expect(out.results).toBe('object');
    });
  });

  describe('NaN and Infinity as Python writes them', () => {
    it('reads a list that holds NaN: the NaN becomes null, the rest is kept', () => {
      const text = '{"results":{"aaa":[{"velocity":[NaN,NaN],"detection_score":0.5,"detection_name":"car"},{"translation":[1,-Infinity,Infinity]}]}}';
      const out = scan(text, ['aaa'], 4);
      expect(out.frames.get('aaa')).toEqual([
        { velocity: [null, null], detection_score: 0.5, detection_name: 'car' },
        { translation: [1, null, null] },
      ]);
      expect(out.unreadableFrames).toEqual([]);
    });

    it('leaves the words alone inside strings', () => {
      expect(replaceNonFinite('{"a":"NaN and Infinity","b":NaN}')).toBe('{"a":"NaN and Infinity","b":null}');
      expect(replaceNonFinite('["\\"NaN",-Infinity]')).toBe('["\\"NaN",null]');
      expect(replaceNonFinite('[1,2]')).toBe('[1,2]');
    });

    it('parseLenientJson parses plain JSON unchanged and gives up on what is not JSON', () => {
      expect(parseLenientJson('{"a":[1,2]}')).toEqual({ ok: true, value: { a: [1, 2] } });
      expect(parseLenientJson('[NaN]')).toEqual({ ok: true, value: [null] });
      expect(parseLenientJson('[1,')).toEqual({ ok: false });
    });
  });
});
