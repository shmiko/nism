'use strict';

// Structural diff of two JSON values. Returns [{ path, a, b }] for every leaf
// that differs; arrays are compared index by index.

function describe(v) {
  if (v === undefined) return '<absent>';
  return v;
}

function diffJson(a, b, path = '$', out = []) {
  const bothObjects = a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b);
  if (bothObjects) {
    const keys = Array.isArray(a)
      ? Array.from({ length: Math.max(a.length, b.length) }, (_, i) => i)
      : Array.from(new Set([...Object.keys(a), ...Object.keys(b)]));
    for (const k of keys) diffJson(a[k], b[k], Array.isArray(a) ? `${path}[${k}]` : `${path}.${k}`, out);
    return out;
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ path, a: describe(a), b: describe(b) });
  return out;
}

module.exports = { diffJson };
