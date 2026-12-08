// (F13) Takes the usage guide's pictures and checks every fact its text relies on.
//
// usage (repo root, a production build on :3100 — see scripts/guide/README.md):
//   node scripts/guide/capture.js "$(pwd)" [YYYY-MM-DD]
// The last line is "확인 n, 다름 m". 다름 > 0 = the app no longer does what a sentence says:
// fix that section's text (and its `made` date), then rebuild so the page reads the new shots.json.
const path = require('path');
const { setup } = require('./lib');

const repo = path.resolve(process.argv[2] || '.');
const date = process.argv[3] || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // KST
const SECTIONS = ['s00_about', 's01_cells', 's02_units', 's03_box', 's04_path', 's05_review', 's06_practice', 's07_edit', 's08_results', 's09_numbers', 's10_trust', 's11_upload3d', 's12_explore', 's13_export', 's14_keys', 's15_stream'];
// While writing a section: GUIDE_ONLY=s03_box,s04_path runs those only (facts.txt is left alone).
const ONLY = process.env.GUIDE_ONLY ? process.env.GUIDE_ONLY.split(',') : null;

(async () => {
  const g = setup(repo, date, { partial: !!ONLY });
  await g.start();
  for (const name of ONLY || SECTIONS) {
    g.section(name);
    await require(`./sections/${name}`)(g);
  }
  const diff = await g.finish();
  process.exit(diff ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
