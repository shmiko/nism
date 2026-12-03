const fs = require('fs');
const path = require('path');
const { buildParamMap, parseNistControl, extractBaselineIds, buildNistCsv } = require('./nistParser');

const NIST_DIR = path.join(__dirname, 'data', 'nist');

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

  for (const c of controls) {
    c.baselines = baselinesByControl.get(c.id) || [];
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
    const baseline = (opts.baseline || '').trim().toUpperCase();
    const includeEnh = String(opts.enhancements || 'true').toLowerCase() !== 'false';
    const limit = Math.max(1, Math.min(maxLimit || 2000, parseInt(opts.limit, 10) || 50));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);

    const matched = controls.filter((c) => {
      if (!includeEnh && c.isEnhancement) return false;
      if (family && c.family.toLowerCase().indexOf(family) === -1) return false;
      if (baseline && !c.baselines.includes(baseline)) return false;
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

function loadNistStore() {
  if (!fs.existsSync(NIST_DIR)) {
    return { releases: [], latestRelease: null, getRelease: () => null, buildNistCsv };
  }
  const files = fs.readdirSync(NIST_DIR).filter((f) => f.toLowerCase().endsWith('.json')).sort();
  if (!files.length) {
    return { releases: [], latestRelease: null, getRelease: () => null, buildNistCsv };
  }

  const mainFiles = [];
  const baselineFiles = [];
  for (const f of files) {
    const json = JSON.parse(fs.readFileSync(path.join(NIST_DIR, f), 'utf8'));
    if (json.profile || /baseline|resolved-profile|_profile/i.test(f)) baselineFiles.push({ json, filename: f });
    else mainFiles.push({ json, filename: f });
  }

  if (!mainFiles.length && baselineFiles.length) {
    for (const item of baselineFiles) if (item.json.catalog) mainFiles.push(item);
  }

  const baselinesByControl = new Map();
  for (const item of baselineFiles) {
    const parsed = extractBaselineIds(item.json, item.filename);
    if (!parsed) continue;
    for (const cid of parsed.ids) {
      if (!baselinesByControl.has(cid)) baselinesByControl.set(cid, []);
      if (baselinesByControl.get(cid).indexOf(parsed.name) === -1) baselinesByControl.get(cid).push(parsed.name);
    }
  }

  const loaded = mainFiles.map((item) => loadCatalogRelease(item.json, item.filename, baselinesByControl));
  loaded.sort((a, b) => String(b.metadata.release).localeCompare(String(a.metadata.release)));

  const releasesMap = new Map();
  for (const rel of loaded) releasesMap.set(rel.metadata.release, rel);
  const releasesList = loaded.map((r) => r.metadata);
  const latestRelease = releasesList.length ? releasesList[0].release : null;

  return {
    releases: releasesList,
    latestRelease,
    getRelease: (id) => releasesMap.get(id || latestRelease) || null,
    buildNistCsv,
  };
}

module.exports = { loadNistStore };