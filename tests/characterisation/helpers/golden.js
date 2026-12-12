'use strict';

// Minimal golden-master helper (no dependency on node:test snapshot APIs,
// which are still experimental on Node 22).
//
//   UPDATE_GOLDEN=1 npm run test:characterisation   # re-record
//
// Without UPDATE_GOLDEN a missing or different golden file fails the test.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const GOLDEN_DIR = path.join(__dirname, '..', 'golden');
const UPDATE = /^(1|true|yes)$/i.test(String(process.env.UPDATE_GOLDEN || ''));

const MAX_INLINE_JSON_BYTES = 256 * 1024;
const MAX_INLINE_TEXT_BYTES = 128 * 1024;

const HEX64 = /^[0-9a-f]{64}$/;
const SQL_DATETIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// Keys whose values depend on wall-clock time or randomness. Values are
// replaced with a placeholder that still records their *shape*, so a change
// of format (e.g. 'YYYY-MM-DD hh:mm:ss' -> ISO string) is still caught.
const VOLATILE_KEYS = new Set([
  'token', 'api_key', 'created_at', 'updated_at', 'expires_at', 'last_viewed_at', 'lastViewedAt',
]);

function shapeOf(value) {
  if (value === null) return '<null>';
  if (typeof value === 'number') return '<number>';
  if (typeof value !== 'string') return `<${typeof value}>`;
  if (HEX64.test(value)) return '<hex64>';
  if (SQL_DATETIME.test(value)) return '<datetime:sql>';
  if (ISO_DATETIME.test(value)) return '<datetime:iso>';
  if (DATE_ONLY.test(value)) return '<date>';
  return '<string>';
}

function normalise(value, key) {
  if (key !== undefined && VOLATILE_KEYS.has(key)) return shapeOf(value);
  if (Array.isArray(value)) return value.map((v) => normalise(v));
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value)) out[k] = normalise(value[k], k);
    return out;
  }
  return value;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function digestText(text) {
  const lines = text.split(/\r?\n/);
  return { digest: 'sha256', sha256: sha256(text), bytes: Buffer.byteLength(text), lines: lines.length, head: lines.slice(0, 5).map((l) => (l.length > 400 ? `${l.slice(0, 400)}…` : l)) };
}

function goldenPath(name) {
  return path.join(GOLDEN_DIR, name);
}

function compareOrWrite(file, actualText) {
  const p = goldenPath(file);
  if (UPDATE) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, actualText);
    return;
  }
  if (!fs.existsSync(p)) {
    assert.fail(`Golden file ${path.relative(process.cwd(), p)} is missing. Run with UPDATE_GOLDEN=1 to record it.`);
  }
  const expected = fs.readFileSync(p, 'utf8');
  if (expected !== actualText) {
    // Compare parsed values when possible to get a readable diff.
    if (file.endsWith('.json')) assert.deepStrictEqual(JSON.parse(actualText), JSON.parse(expected), `Golden mismatch: ${file}`);
    assert.strictEqual(actualText, expected, `Golden mismatch: ${file}`);
  }
}

/** Pin a JSON-serialisable value. Large values are pinned by digest. */
function matchJson(name, value) {
  const normalised = normalise(value);
  let text = JSON.stringify(normalised, null, 2) + '\n';
  if (Buffer.byteLength(text) > MAX_INLINE_JSON_BYTES) {
    text = JSON.stringify(digestText(JSON.stringify(normalised)), null, 2) + '\n';
  }
  compareOrWrite(`${name}.json`, text);
}

/** Pin a text body (CSV etc). Large bodies are pinned by digest + head. */
function matchText(name, text, ext = 'txt') {
  if (Buffer.byteLength(text) > MAX_INLINE_TEXT_BYTES) {
    compareOrWrite(`${name}.digest.json`, JSON.stringify(digestText(text), null, 2) + '\n');
  } else {
    compareOrWrite(`${name}.${ext}`, text);
  }
}

function readGolden(name) {
  return JSON.parse(fs.readFileSync(goldenPath(name), 'utf8'));
}

module.exports = { matchJson, matchText, normalise, shapeOf, readGolden, UPDATE, GOLDEN_DIR };
