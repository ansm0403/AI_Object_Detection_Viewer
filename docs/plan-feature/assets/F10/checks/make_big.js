// F10, design phase: make a result file of about N copies of a real one, to test files larger than
// one JavaScript string may be (the real 1.1 GB train file was not downloaded for this).
// Copy 0 keeps the real sample tokens; the other copies get tokens no dataset has.
//   usage: node make_big.js <megvii_val.json> <out.json> [copies=5]
const fs = require('fs');
const [src, out, copiesArg] = process.argv.slice(2);
const copies = Number(copiesArg || 5);
const data = JSON.parse(fs.readFileSync(src, 'utf-8'));
const fd = fs.openSync(out, 'w');
fs.writeSync(fd, `{"meta":${JSON.stringify(data.meta)},"results":{`);
let first = true;
for (let k = 0; k < copies; k += 1) {
  // the real tokens go in the MIDDLE copy, so a reader cannot stop early
  const real = k === Math.floor(copies / 2);
  let buffer = '';
  for (const [token, boxes] of Object.entries(data.results)) {
    const key = real ? token : `copy${k}-${token.slice(6)}`;
    buffer += `${first ? '' : ','}${JSON.stringify(key)}:${JSON.stringify(real ? boxes : boxes.map((b) => ({ ...b, sample_token: key })))}`;
    first = false;
    if (buffer.length > 8 * 1024 * 1024) { fs.writeSync(fd, buffer); buffer = ''; }
  }
  fs.writeSync(fd, buffer);
}
fs.writeSync(fd, '}}');
fs.closeSync(fd);
console.log(`${out}: ${(fs.statSync(out).size / 1024 / 1024).toFixed(0)} MB, ${copies} copies of ${Object.keys(data.results).length} samples`);
