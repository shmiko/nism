// Static checks on the browser code (ASVS V3.2, ISM-1241; scorecard fix 9):
//   1. Text from the server or the user that is put into HTML goes through escapeHtml
//      (or highlightText, which escapes). A ${...} in a template literal that reads one of
//      the usual text fields directly fails this test.
//   2. The pages have no inline <script> blocks or on*="..." handlers, so the full
//      Content-Security-Policy (script-src 'self', CSP_ENFORCE=on) does not break them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.join(__dirname, '..', 'public');
const SCRIPT_DIRS = [PUBLIC, path.join(PUBLIC, 'pages')];
const PAGES = ['index2.html', 'drone.html', 'api.html', 'security/tls-report.html', 'security/asvs-report.html'];

// Fields that hold free text from the API or a user.
const TEXT_FIELD = /(?:^|[.\s(])(?:message|name|title|description|desc|notes?|owner|username|label|term|definition|expansion|context|guidance|mitigation|summary|status|role|classification|raid_type|severity|framework|control_id|detail|error|text)\s*\)?$/;
const SAFE_WRAP = /^(?:escapeHtml|highlightText|esc|Number|encodeURIComponent|String\(Number|Math\.)\s*\(/;

function interpolations(src) {
  const out = [];
  // Only templates whose own literal text holds a tag ("<") build HTML; the others
  // build URLs, messages or keys.
  function template(i) {
    const mine = [];
    let literal = '';
    const finish = (end) => {
      if (literal.includes('<')) out.push(...mine);
      return end;
    };
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') { literal += src.slice(i, i + 2); i += 2; continue; }
      if (c === '`') return finish(i + 1);
      if (c === '$' && src[i + 1] === '{') {
        let j = i + 2;
        let depth = 1;
        const start = j;
        while (j < src.length && depth) {
          const ch = src[j];
          if (ch === '`') { j = template(j + 1); continue; }
          if (ch === "'" || ch === '"') {
            const q = ch;
            j += 1;
            while (j < src.length && src[j] !== q) { if (src[j] === '\\') j += 1; j += 1; }
            j += 1;
            continue;
          }
          if (ch === '{') depth += 1;
          else if (ch === '}') depth -= 1;
          j += 1;
        }
        mine.push({ line: src.slice(0, i).split('\n').length, expr: src.slice(start, j - 1).trim() });
        i = j;
        continue;
      }
      literal += c;
      i += 1;
    }
    return finish(i);
  }
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 2; continue; }
    if (c === "'" || c === '"') {
      const q = c;
      i += 1;
      while (i < src.length && src[i] !== q && src[i] !== '\n') { if (src[i] === '\\') i += 1; i += 1; }
      i += 1;
      continue;
    }
    if (c === '`') { i = template(i + 1); continue; }
    i += 1;
  }
  return out;
}

function scriptFiles() {
  return SCRIPT_DIRS.flatMap((dir) => fs.readdirSync(dir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => path.join(dir, f)));
}

test('text fields are escaped before they go into HTML', () => {
  const problems = [];
  for (const file of scriptFiles()) {
    const src = fs.readFileSync(file, 'utf8');
    if (!/innerHTML|insertAdjacentHTML/.test(src)) continue;
    for (const { line, expr } of interpolations(src)) {
      const e = expr.replace(/\s+/g, ' ');
      if (SAFE_WRAP.test(e) || e.includes('`')) continue;
      // A comparison or a choice between literals yields no field text.
      if (/[=!]==/.test(e) && /\?/.test(e)) continue;
      if (TEXT_FIELD.test(e)) problems.push(`${path.relative(PUBLIC, file)}:${line}: \${${e}}`);
    }
  }
  assert.deepEqual(problems, [], `Wrap these in escapeHtml(...), or build the element with textContent:\n${problems.join('\n')}`);
});

test('the pages have no inline scripts or event-handler attributes', () => {
  for (const page of PAGES) {
    // Drop HTML comments (repeatedly, so a nested "<!--" cannot survive one pass).
    let html = fs.readFileSync(path.join(PUBLIC, page), 'utf8');
    for (let prev = ''; prev !== html;) { prev = html; html = html.replace(/<!--[\s\S]*?-->/g, ''); }
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${page}: inline <script>`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i, `${page}: inline on*= handler`);
  }
});

test('the browser code adds no on*= handlers in the HTML it builds', () => {
  const problems = [];
  for (const file of scriptFiles()) {
    const src = fs.readFileSync(file, 'utf8');
    src.split('\n').forEach((text, idx) => {
      if (/<[a-z][^>]*\son(?:click|change|load|error|submit|input|keydown|mouseover)\s*=/i.test(text)) {
        problems.push(`${path.relative(PUBLIC, file)}:${idx + 1}`);
      }
    });
  }
  assert.deepEqual(problems, []);
});
