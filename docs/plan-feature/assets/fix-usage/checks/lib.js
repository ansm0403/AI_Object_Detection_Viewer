// Shared helpers of the "fix what the usage session found" checks (2026-11-29).
// Every script drives the real app (production build on :3100) in a FRESH browser
// context — its own empty storage — and prints PASS / FAIL.
//   usage: node <script>.js <repoRoot> <outDir>
const fs = require('fs');
const path = require('path');

const REPO = (process.argv[2] || process.cwd()).replace(/\\/g, '/');
const OUT = process.argv[3] || path.join(REPO, 'docs/plan-feature/assets/fix-usage/out');
const { chromium } = require(REPO + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });

const SEL = {
  list: 'section[aria-label="Objects"]',
  view3d: 'section[aria-label="3D view"]',
  camera: 'section[aria-label="Camera image"]',
  thumbs: 'section[aria-label="Camera thumbnails"]',
  details: 'section[aria-label="Details"]',
  frames: 'section[aria-label="Frames"]',
};
const REVIEW_KEY = 'ai-detection-viewer.review';
const EDIT_KEY = 'ai-detection-viewer.box-edits';
const PRACTICE_KEY = 'ai-detection-viewer.practice';

const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail !== '' ? `  — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
};
const note = (label, detail = '') => {
  results.push({ label, ok: null, detail });
  console.log(`NOTE  ${label}${detail !== '' ? `  — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
};
const finish = (name) => {
  const pass = results.filter((r) => r.ok === true).length;
  const fail = results.filter((r) => r.ok === false).length;
  const lines = results.map((r) => `${r.ok === null ? 'NOTE' : r.ok ? 'PASS' : 'FAIL'}  ${r.label}${r.detail !== '' ? `  — ${typeof r.detail === 'string' ? r.detail : JSON.stringify(r.detail)}` : ''}`);
  fs.writeFileSync(path.join(OUT, `${name}.txt`), `${name} · ${URL} · ${pass} passed, ${fail} failed\n\n${lines.join('\n')}\n`);
  console.log(`\n${name}: ${pass} passed, ${fail} failed → ${OUT}`);
  return fail;
};

const launch = () => chromium.launch({ args: ['--lang=en-US', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

/** A page in a new context (empty storage), with the helpers bound to it. */
async function open(browser, { width = 1536, height = 700, init, context: given, waitCanvas = true } = {}) {
  const context = given || (await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', acceptDownloads: true }));
  if (init && !given) await context.addInitScript(init);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const wait = (ms) => page.waitForTimeout(ms);
  const load = async () => {
    await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
    if (waitCanvas) {
      await page.waitForSelector(`${SEL.view3d} canvas`, { timeout: 60000 });
      await wait(2500);
    }
  };
  const text = (sel, n = 600) => page.evaluate(([sel, n]) => { const el = document.querySelector(sel); return el ? (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, n) : null; }, [sel, n]);
  /** How many records each scope of each store holds, read from localStorage. */
  const scopes = () => page.evaluate(([REVIEW_KEY, EDIT_KEY]) => {
    const count = (key, field) => {
      let v = null; try { v = JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
      const x = v && v.state && v.state[field];
      return x ? Object.fromEntries(Object.entries(x).map(([scope, m]) => [scope, Object.keys(m).length])) : null;
    };
    return { reviews: count(REVIEW_KEY, 'reviews'), edits: count(EDIT_KEY, 'edits') };
  }, [REVIEW_KEY, EDIT_KEY]);
  /** The stored verdict of one box (any scope), or null. */
  const verdictOf = (scope, idPrefix) => page.evaluate(([REVIEW_KEY, scope, idPrefix]) => {
    let v = null; try { v = JSON.parse(localStorage.getItem(REVIEW_KEY)); } catch (e) { return null; }
    const map = (v && v.state && v.state.reviews && v.state.reviews[scope]) || {};
    const hit = Object.values(map).filter((r) => r.objectId.startsWith(idPrefix));
    return hit.map((r) => r.verdict);
  }, [REVIEW_KEY, scope, idPrefix]);
  const rawStorage = () => page.evaluate(() => ({
    local: Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])),
    session: Object.fromEntries(Object.keys(sessionStorage).map((k) => [k, sessionStorage.getItem(k)])),
  }));
  const badge = () => page.evaluate(() => { const b = [...document.querySelectorAll('header span')].find((s) => /^(measured|estimated|practice)/i.test(s.innerText.trim()) && s.className.includes('ring-1')); return b ? b.innerText.trim() : null; });
  const practiceBtn = () => page.locator('header button[title^="Practice set"]');
  const rows = () => page.locator(`${SEL.list} li`);
  const row = (idPrefix) => page.locator(`${SEL.list} li`, { has: page.locator(`span.font-mono[title^="${idPrefix}"]`) }).first();
  const selectedId = () => page.evaluate(() => { const r = document.querySelector('section[aria-label="Objects"] li[data-selected="true"] span.font-mono'); return r ? r.getAttribute('title') : null; });
  const mode = async (name) => { await page.locator('[aria-label="Mode"] button', { hasText: new RegExp(`^${name}$`) }).click(); await wait(1500); };
  const frame = async (n) => { await page.locator(`${SEL.frames} button[aria-label^="Frame ${n}:"]`).first().click(); };
  const scene = async (name) => { await page.locator('button[aria-label^="Scene:"]').click(); await wait(500); await page.locator(`[aria-label="Scenes"] >> text=${name}`).first().click(); await wait(3500); };
  const shot = async (name) => { const file = path.join(OUT, `${name}.jpg`); await page.screenshot({ path: file, type: 'jpeg', quality: 86 }); return file; };
  const parkMouse = async () => { await page.mouse.move(5, 5); await wait(150); };
  /** One scope of one store as a canonical string (records sorted by key) — to compare "before" and "after". */
  const scopeJson = (key, field, scope) => page.evaluate(([key, field, scope]) => {
    let v = null; try { v = JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
    const map = (v && v.state && v.state[field] && v.state[field][scope]) || {};
    return JSON.stringify(Object.keys(map).sort().map((k) => [k, map[k]]));
  }, [key, field, scope]);
  /** Hand a file to the hidden "Import JSON…" input (what choosing it in the file picker does). */
  const chooseFile = async (file) => { await page.setInputFiles('input[aria-label="Import a JSON export"]', file); await wait(700); };
  /** Everything the import dialog shows, or null when it is not open. */
  const dialog = () => page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return null;
    const r = d.getBoundingClientRect();
    const clean = (el) => (el ? el.innerText.replace(/\s+/g, ' ').trim() : null);
    return {
      title: d.getAttribute('aria-label'),
      text: clean(d),
      file: clean(d.querySelector('p.font-mono')),
      meta: clean(d.querySelector('p.font-mono + p')),
      rows: [...d.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => c.innerText.trim()).join('|')),
      legend: (clean(d.querySelector('legend')) || '').toLowerCase() || null,
      choices: [...d.querySelectorAll('label')].map((l) => {
        const spans = l.querySelectorAll(':scope > span > span');
        return { title: clean(spans[0]), body: clean(spans[1]), checked: l.querySelector('input').checked, color: getComputedStyle(spans[0]).color };
      }),
      buttons: [...d.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || b.innerText.trim()),
      alert: clean(d.querySelector('[role="alert"]')),
      status: clean(d.querySelector('[role="status"]')),
      inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      cut: [...d.querySelectorAll('p, span, td, th, h2, button, legend')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.innerText.slice(0, 30)),
    };
  });
  const dialogButton = (name) => page.locator('[role="dialog"] button', { hasText: new RegExp(`^${name}$`) });
  return { page, context, errors, wait, load, text, scopes, verdictOf, rawStorage, badge, practiceBtn, rows, row, selectedId, mode, frame, scene, shot, parkMouse, scopeJson, chooseFile, dialog, dialogButton };
}

module.exports = { REPO, OUT, URL, SEL, REVIEW_KEY, EDIT_KEY, PRACTICE_KEY, check, note, finish, launch, open, fs, path };
