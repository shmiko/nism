const fs = require('fs');
const path = require('path');
const { createLruCache } = require('./lruCache');
const { buildParamMap, parseNistControl, extractBaselineIds, buildNistCsv } = require('./nistParser');

const DATA_DIR = path.resolve(__dirname, 'data');
const NIST_DIR = path.join(DATA_DIR, 'nist');
const CACHE_DIR = path.join(DATA_DIR, '.cache');
const MANIFEST_PATH = path.join(CACHE_DIR, 'nist-manifest.json');
const MANIFEST_VERSION = 1;

function resolveSafeNistFile(filename) {
  const base = path.basename(String(filename || ''));
  const resolved = path.resolve(NIST_DIR, base);
  if (!resolved.startsWith(NIST_DIR + path.sep)) {
    throw new Error('Invalid NIST catalog file path');
  }
  return resolved;
}

function listNistFiles() {
  if (!fs.existsSync(NIST_DIR)) return [];
  return fs
    .readdirSync(NIST_DIR)
    .filter((f) => f.toLowerCase().endsWith('.json') && !f.includes(':Zone.Identifier'))
    .sort();
}

function computeNistFingerprint(files) {
  return files
    .map((f) => {
      const st = fs.statSync(resolveSafeNistFile(f));
      return `${f}|${st.size}|${Math.trunc(st.mtimeMs)}`;
    })
    .join(';');
}

function loadCatalogRelease(json, filename, baselinesByControl) {
  const catalog = json.catalog || json;
  const meta = catalog.metadata || {};
  const rootParams = buildParamMap(catalog.params, null);

  const controls = [];
  for (const g of catalog.groups || []) {
    const fam = g.title || g.id || 'General';
    for (const c of g.controls || []) {
      parseNistControl(c, fam, rootParams, null, controls);
    }
  }
  for (const c of catalog.controls || []) {
    parseNistControl(c, 'General', rootParams, null, controls);
  }

  const byId = new Map();
  const familyCounts = new Map();
  const searchIndex = new Map();
  let hasBaselines = false;

  for (const c of controls) {
    c.baselines = baselinesByControl.get(c.id) || [];
    if (c.baselines.length > 0) hasBaselines = true;
    byId.set(c.id, c);
    if (c.label) byId.set(c.label, c);

    if (!familyCounts.has(c.family)) familyCounts.set(c.family, { family: c.family, count: 0 });
    familyCounts.get(c.family).count += 1;

    searchIndex.set(
      c.id,
      [c.id, c.label, c.title, c.family, c.description, c.guidance].filter(Boolean).join(' ').toLowerCase()
    );
  }

  const releaseId = String(meta.version || filename.replace(/\.json$/i, '')).trim();
  const metadata = {
    release: releaseId,
    title: meta.title || 'NIST SP 800-53 Rev. 5',
    version: meta.version || null,
    lastModified: meta['last-modified'] || null,
    filename,
    totalControls: controls.length,
    hasBaselines,
    families: Array.from(familyCounts.values()),
  };

  function findById(rawId) {
    const clean = String(rawId || '').trim().toUpperCase();
    return byId.get(clean) || byId.get(clean.replace(/\((\d+)\)/g, '.$1')) || null;
  }

  function searchControls(filters, maxLimit) {
    const opts = filters || {};
    const q = (opts.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const family = (opts.family || '').trim().toLowerCase();
    const exactFamily = String(opts.exactFamily || '').toLowerCase() === 'true';
    const baseline = (opts.baseline || '').trim().toUpperCase();
    const baselinesRaw = opts.baselines !== undefined ? String(opts.baselines) : '';
    const baselinesSet = baselinesRaw.trim()
      ? new Set(baselinesRaw.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean))
      : null;
    const includeEnh = String(opts.enhancements || 'true').toLowerCase() !== 'false';
    const alphaRaw = String(opts.alpha || '').trim().toUpperCase();
    const alpha = /^[A-Z]$/.test(alphaRaw) || alphaRaw === '#' ? alphaRaw : '';
    const cap = maxLimit || 2000;
    const limit = Math.max(1, Math.min(cap, parseInt(opts.limit, 10) || 50));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);

    const matched = controls.filter((c) => {
      if (!includeEnh && c.isEnhancement) return false;
      if (family) {
        const cf = c.family.toLowerCase();
        if (exactFamily ? cf !== family : cf.indexOf(family) === -1) return false;
      }
      if (baselinesSet && baselinesSet.size > 0) {
        if (!c.baselines.some((b) => baselinesSet.has(b))) return false;
      } else if (baseline && !c.baselines.includes(baseline)) {
        return false;
      }
      if (alpha) {
        const txt = String(c.title || c.description || c.label || '').trim().replace(/^[^a-zA-Z0-9]+/, '');
        const ch = txt ? txt.charAt(0).toUpperCase() : '#';
        const init = ch >= 'A' && ch <= 'Z' ? ch : '#';
        if (init !== alpha) return false;
      }
      if (terms.length) {
        const hay = searchIndex.get(c.id) || '';
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });

    return {
      release: releaseId,
      total: matched.length,
      limit,
      offset,
      count: Math.min(limit, Math.max(0, matched.length - offset)),
      results: matched.slice(offset, offset + limit),
    };
  }

  return { metadata, controls, findById, searchControls };
}

function buildNistManifest(files, fingerprint) {
  const mainFilenames = [];
  const baselineFilenames = [];
  const baselinesByControl = new Map();

  for (const f of files) {
    const json = JSON.parse(fs.readFileSync(resolveSafeNistFile(f), 'utf8'));
    if (json.profile || /baseline|resolved-profile|_profile/i.test(f)) {
      baselineFilenames.push({ f, isCatalog: Boolean(json.catalog) });
      const parsed = extractBaselineIds(json, f);
      if (parsed) {
        for (const cid of parsed.ids) {
          if (!baselinesByControl.has(cid)) baselinesByControl.set(cid, []);
          if (baselinesByControl.get(cid).indexOf(parsed.name) === -1) baselinesByControl.get(cid).push(parsed.name);
        }
      }
    } else {
      mainFilenames.push(f);
    }
  }

  if (!mainFilenames.length && baselineFilenames.length) {
    for (const item of baselineFilenames) {
      if (item.isCatalog) mainFilenames.push(item.f);
    }
  }

  const releases = [];
  for (const f of mainFilenames) {
    const json = JSON.parse(fs.readFileSync(resolveSafeNistFile(f), 'utf8'));
    const rel = loadCatalogRelease(json, f, baselinesByControl);
    releases.push(rel.metadata);
  }
  releases.sort((a, b) => String(b.release).localeCompare(String(a.release)));

  const manifest = {
    version: MANIFEST_VERSION,
    fingerprint,
    latestRelease: releases.length ? releases[0].release : null,
    releases,
    baselinePairs: Array.from(baselinesByControl.entries()),
  };

  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest));
  } catch (err) {
    console.warn('[nistStore] Could not write manifest cache:', err.message);
  }

  return manifest;
}

function loadNistStore(options) {
  const opts = options || {};
  const files = listNistFiles();
  if (!files.length) {
    return { releases: [], latestRelease: null, getRelease: () => null, getCacheStats: () => ({ size: 0, max: 0, keys: [] }), buildNistCsv };
  }

  const fingerprint = computeNistFingerprint(files);
  let manifest = null;

  if (fs.existsSync(MANIFEST_PATH)) {
    try {
      const cached = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
      if (cached && cached.version === MANIFEST_VERSION && cached.fingerprint === fingerprint && Array.isArray(cached.releases)) {
        manifest = cached;
      }
    } catch (_e) {
      manifest = null;
    }
  }

  if (!manifest) {
    manifest = buildNistManifest(files, fingerprint);
  }

  const cacheMax = Math.max(1, Math.min(20, parseInt(opts.cacheMax || process.env.CATALOG_CACHE_MAX || '3', 10) || 3));
  const releaseCache = createLruCache(cacheMax);
  const releasesList = manifest.releases || [];
  const latestRelease = manifest.latestRelease || null;
  const baselinesByControl = new Map(Array.isArray(manifest.baselinePairs) ? manifest.baselinePairs : []);
  const metaByRelease = new Map();
  for (const r of releasesList) metaByRelease.set(r.release, r);

  function getRelease(id) {
    const key = id ? String(id).trim() : latestRelease;
    if (!key) return null;
    const meta = metaByRelease.get(key);
    if (!meta) return null;

    const cached = releaseCache.get(key);
    if (cached) return cached;

    const json = JSON.parse(fs.readFileSync(resolveSafeNistFile(meta.filename), 'utf8'));
    const rel = loadCatalogRelease(json, meta.filename, baselinesByControl);
    releaseCache.set(key, rel);
    return rel;
  }

  return {
    releases: releasesList,
    latestRelease,
    getRelease,
    getCacheStats: () => releaseCache.stats(),
    buildNistCsv,
  };
}

module.exports = { loadNistStore };