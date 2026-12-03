// F12: every sentence that has a Korean version, read from the source and shown AS A READER SEES IT: sample
// numbers and names stand in for the variables, and what appears only sometimes is set apart by [brackets]
// (two alternatives: "A / B"). The first version of this page printed the code, which nobody could judge.
// usage: node sentences.js <repoRoot> <out.html> [out.txt]
const repo = process.argv[2];
const OUT = process.argv[3];
const TXT = process.argv[4];
const fs = require('fs');
const path = require('path');
const ts = require(repo + '/node_modules/typescript');
const root = path.join(repo, 'apps/ai_detection_viewer_client/src');
const HANGUL = /[가-힣]/;
const rows = [];
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f) && !/\.test\./.test(f)) files.push(p);
  }
})(root);

/** A sample value for a variable, by what its name says. */
// Plain counts get different numbers within a sentence, the largest first (Korean names the total first).
const COUNTS = ['40', '12', '6', '3', '2', '1'];
let given = new Map();
const sample = (code) => {
  const c = code.replace(/\s+/g, '');
  if (/night\.scenes/.test(c)) return '3';
  if (/(night|day|drives?)\.?(drives|length)$/.test(c)) return /day/.test(c) ? '7' : '1';
  if (/points\(gap\.gap/.test(c)) return '31.4';
  if (/points\(/.test(c)) return '1.2';
  if (/pct1\(day/.test(c)) return '64.1%';
  if (/pct1\(night/.test(c)) return '32.7%';
  if (/pct1\(comparison/.test(c)) return '33.9%';
  if (c.includes('search.hits')) return '177';
  if (c.includes('search.frames')) return '404';
  if (c.includes('search.scenesWithMatches')) return '8';
  if (c.includes('search.byScene.length')) return '10';
  if (c.includes('catalogSceneCount')) return '10';
  if (c.includes('sceneLibrary.size')) return '4';
  if (c.includes('estimate.judged')) return '100';
  if (c.includes('estimate.count')) return '41';
  if (c.includes('number(population)')) return '1,452';
  if (c.includes('BENCHMARK_IOU')) return '0.5';
  if (c.includes('evaluation.evaluatedPhotos')) return '246';
  if (c.includes('evaluation.evaluatedFrames')) return '41';
  if (c.includes('evaluation.byCamera.length')) return '6';
  if (c.includes('summary.judged')) return '12';
  if (c.includes('summary.size')) return '100';
  if (c.includes('comparison.minLabels')) return '50';
  if (/COMBINED_SCORE/.test(c)) return 'NDS';
  if (/trainedOn/.test(c)) return 'COCO';
  if (/^model\??\.weights$/.test(c)) return 'yolov8n.pt';
  if (/previous$/i.test(c)) return 'K';
  if (/shownSceneName/.test(c)) return 'scene-0916';
  if (/photoNote/.test(c)) return '원본 사진 1600×900';
  if (/imageSize/.test(c)) return '1280';
  if (/classRange/.test(c)) return '50';
  if (/formatShareRange/.test(c)) return '32–50%';
  if (/^list$/.test(c)) return 'F: 놓침';
  if (/^label$/.test(c)) return '10–20 m';
  if (/describe(Estimate|Progress)|measures|^tail$|partsKo|^inputs$|INPUT_NAMES|editedText|didKo|untouchedKo|coversKo|rangeKo|leftKo|scenesKo|conditionSubject|counted/.test(c)) return '…';
  if (/describeValue/.test(c)) return '밤 장면';
  if (/summary\.scoreM|describeScoreRange/.test(c)) return '0.10 – 0.99';
  if (/score3\(/.test(c)) return '0.591';
  if (/errors\.(scale|orient|vel)/.test(c)) return '0.12';
  if (/toFixed\(2\)|minScore|MinScore|score\(/i.test(c)) return '0.25';
  if (/pct|formatPercent|share/i.test(c)) return '64%';
  if (/iou|overlap/i.test(c)) return '0.3';
  if (/threshold|within/i.test(c)) return '2';
  if (/cameraShortName|seenBy|elsewhere/.test(c)) return 'FR';
  if (/camera(\.name)?$|scopeTitle|\blabel\b|viewingCamera/i.test(c)) return 'CAM_FRONT';
  if (/fileName|weights/i.test(c)) return 'result.json';
  if (/formatReadTime/.test(c)) return '0.5 s';
  if (/size\b|formatFileSize/i.test(c) && /file|sample/i.test(c)) return '1.3 MB';
  if (/class(es)?$|\.class\b|className|unlabelled/i.test(c)) return 'car';
  if (/scene(Name|OnScreen)?$|scene\.scene|score\.scene|entry\.scene|loading|pending\.name|failed\.join|scenes\.join|Predictions\.join|notEvaluated/.test(c)) return 'scene-0916';
  if (/metres\(|distance/i.test(c)) return '18 m';
  if (/labelName/.test(c)) return 'nuScenes 라벨';
  if (/format\b/.test(c)) return 'review@3';
  if (/localMinute/.test(c)) return '2026-12-03 23:36';
  if (/keys?\.|KEYS|shortcut/i.test(c)) return 'J';
  if (/records(Ko)?\(/.test(c)) return /Ko/.test(c) ? '검수 기록 3개와 고친 박스 1개' : '3 reviews and 1 box edit';
  if (!given.has(c)) given.set(c, COUNTS[Math.min(given.size, COUNTS.length - 1)]);
  return given.get(c);
};

function view(n, sf) {
  if (!n) return '';
  if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)) return view(n.expression, sf);
  if (ts.isStringLiteralLike(n)) return n.text;
  if (ts.isJsxText(n)) return n.text.replace(/\s*\n\s*/g, (m, i, all) => (i === 0 || i + m.length === all.length ? '' : ' '));
  if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => view(s.expression, sf) + s.literal.text).join('');
  if (ts.isBinaryExpression(n)) {
    const op = n.operatorToken.kind;
    const texty = (x) => ts.isStringLiteralLike(x) || ts.isTemplateExpression(x) || (ts.isParenthesizedExpression(x) && texty(x.expression)) || (ts.isConditionalExpression(x) && texty(x.whenTrue)) || (ts.isBinaryExpression(x) && (texty(x.left) || texty(x.right)));
    if (op === ts.SyntaxKind.PlusToken && (texty(n.left) || texty(n.right))) return view(n.left, sf) + view(n.right, sf);
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return `[${view(n.right, sf)}]`;
    if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken) return view(n.left, sf);
    return sample(n.getText(sf));
  }
  if (ts.isConditionalExpression(n)) {
    const a = view(n.whenTrue, sf);
    const b = view(n.whenFalse, sf);
    if (a && b) return /^(s|es|is|are|was|were|has|have)?$/.test(a.trim()) || a.trim().length <= 5 ? b : `(${a} / ${b})`;
    // A plural ending is not a variant worth showing.
    if (/^(e?s)$/.test(a + b)) return a + b;
    return `[${a || b}]`;
  }
  if (ts.isJsxExpression(n)) return n.expression ? view(n.expression, sf) : '';
  if (ts.isJsxElement(n) || ts.isJsxFragment(n)) return n.children.map((c) => view(c, sf)).join('');
  if (ts.isJsxSelfClosingElement(n)) return '';
  if (ts.isCallExpression(n) && n.expression.getText(sf) === 'tr') return view(n.arguments[2], sf);
  if (n.kind === ts.SyntaxKind.NullKeyword || n.getText(sf) === 'undefined') return '';
  return sample(n.getText(sf));
}

for (const file of files) {
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const add = (en, ko, n) => {
    if (!HANGUL.test(ko.getText(sf))) return;
    const clean = (s) => s.replace(/\s+/g, ' ').trim();
    given = new Map();
    const koText = clean(view(ko, sf)).replace(/&quot;/g, '"');
    rows.push({ file: path.relative(root, file).split(path.sep).join('/'), line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, en: clean(view(en, sf)).replace(/&(quot|apos);/g, "'"), ko: koText });
  };
  (function visit(n) {
    if (ts.isCallExpression(n)) {
      const name = n.expression.getText(sf);
      if (name === 't' && n.arguments.length === 2) add(n.arguments[0], n.arguments[1], n);
      if (name === 'tr' && n.arguments.length === 3) add(n.arguments[1], n.arguments[2], n);
    }
    if (ts.isObjectLiteralExpression(n)) {
      const get = (k) => n.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(sf) === k)?.initializer;
      for (const [e, k] of [['en', 'ko'], ['hint', 'hintKo'], ['title', 'titleKo']]) if (get(e) && get(k)) add(get(e), get(k), n);
    }
    ts.forEachChild(n, visit);
  })(sf);
  // Texts kept as constants next to their English (…_KO), and the functions written per language.
  if (/_KO\b|Ko\(/.test(sf.text)) {
    (function visit(n) {
      if (ts.isVariableDeclaration(n) && /_KO$/.test(n.name.getText(sf)) && n.initializer) {
        const put = (ko) => rows.push({ file: path.relative(root, file).split(path.sep).join('/'), line: sf.getLineAndCharacterOfPosition(ko.getStart(sf)).line + 1, en: n.name.getText(sf), ko: view(ko, sf) });
        let init = n.initializer;
        if (ts.isAsExpression(init)) init = init.expression;
        if (ts.isObjectLiteralExpression(init)) init.properties.forEach((p) => ts.isPropertyAssignment(p) && put(p.initializer));
        else put(init);
      }
      if (ts.isFunctionDeclaration(n) && /Ko$/.test(n.name?.getText(sf) ?? '')) {
        (function inner(m) { if (ts.isReturnStatement(m) && m.expression) rows.push({ file: path.relative(root, file).split(path.sep).join('/'), line: sf.getLineAndCharacterOfPosition(m.getStart(sf)).line + 1, en: n.name.getText(sf), ko: view(m.expression, sf) }); ts.forEachChild(m, inner); })(n);
      }
      ts.forEachChild(n, visit);
    })(sf);
  }
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const groups = [...new Set(rows.map((r) => r.file))];
rows.forEach((r, i) => { r.no = i + 1; });
fs.writeFileSync(
  OUT,
  `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>F12 문장 목록</title><style>
body{margin:0;padding:18px 24px 60px;background:#0b0b0d;color:#e4e4e7;font:14px/1.65 system-ui,"Malgun Gothic",sans-serif;word-break:keep-all}
h1{font-size:16px}h2{font-size:12px;color:#7dd3fc;margin:22px 0 4px;font-weight:600}
table{width:100%;max-width:1400px;border-collapse:collapse}td{border-top:1px solid #27272a;padding:7px 14px 7px 0;vertical-align:top}
td.n{width:4%;color:#71717a;font-size:12px}td.k{width:56%;font-size:15px}td.e{width:40%;color:#71717a;font-size:12px}p{color:#a1a1aa;font-size:13px;max-width:1300px}</style></head><body>
<h1>F12 문장 목록 — ${rows.length}개</h1>
<p>화면에 나오는 모양이다. 숫자와 이름은 <b>예시</b>다(12, 0.25, car, scene-0916 …). <b>[ ]</b> 안은 그럴 때만 나오는 부분, <b>(A / B)</b>는 둘 중 하나가 나온다. 고치고 싶은 문장은 번호로 말하면 된다.</p>
${groups.map((g) => `<h2>${g}</h2><table>${rows.filter((r) => r.file === g).map((r) => `<tr><td class="n">${r.no}</td><td class="k">${esc(r.ko)}</td><td class="e">${esc(r.en)}</td></tr>`).join('')}</table>`).join('\n')}
</body></html>\n`,
);
if (TXT) fs.writeFileSync(TXT, groups.map((g) => `## ${g}\n` + rows.filter((r) => r.file === g).map((r) => `${r.no}|${r.line}| ${r.ko}`).join('\n')).join('\n') + '\n');
console.log(`${rows.length} sentences in ${groups.length} files`);
