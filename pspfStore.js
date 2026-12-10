const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PSPF_DIR = path.join(__dirname, 'data', 'pspf');

const DOMAIN_LABELS = {
  governance: 'Governance',
  risk: 'Risk',
  information: 'Information Security',
  technology: 'Technology',
  personnel: 'Personnel Security',
  physical: 'Physical Security',
};

function parseJsRequirements(raw) {
  const ctx = { module: { exports: null }, exports: {} };
  vm.runInNewContext(raw, ctx, { timeout: 1000 });
  return ctx.requirements || (ctx.module && ctx.module.exports) || {};
}

function extractSection(desc) {
  const m = String(desc || '').match(/\s*\((\d{2}\.\s*[^)]+)\)\s*$/);
  return m ? m[1].trim() : null;
}

function normalizeRequirement(r, defaultUpdated) {
  const id = String(r.id || r.number || '').trim().toUpperCase();
  const domainId = String(r.domainId || r.domain || 'general').trim().toLowerCase();
  const description = String(r.description || r.content || '').trim();
  const section = r.section || extractSection(description);
  const revision = r.revision !== undefined && r.revision !== null ? Number(r.revision) : 1;
  const updated = r.updated || defaultUpdated || '2025';
  const applicability = Array.isArray(r.applicability) && r.applicability.length
    ? r.applicability.map((a) => String(a).trim().toUpperCase())
    : ['ALL'];
  const markings = Array.isArray(r.markings) && r.markings.length
    ? r.markings.map((m) => String(m).trim().toUpperCase())
    : ['NC', 'OS', 'P', 'S', 'TS'];

  return {
    id,
    domain: domainId,
    domainLabel: DOMAIN_LABELS[domainId] || domainId,
    section,
    title: r.title || '',
    revision,
    updated,
    applicability,
    markings,
    description,
  };
}

function derivePspfReleaseId(filename, parsedJson) {
  if (parsedJson && parsedJson.release) return String(parsedJson.release);
  const m = filename.match(/(\d{4})[-_.]?(\d{2})?/);
  if (m) return m[2] ? `${m[1]}-${m[2]}` : m[1];
  if (/requirements-output/i.test(filename)) return '2025';
  return filename.replace(/\.(json|js)$/i, '');
}

function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  return '"' + String(val).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
}

function buildPspfCsv(rows) {
  const headers = ['ID', 'Domain', 'Section', 'Revision', 'Updated', 'Applicability', 'Markings', 'Description'];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push([
      csvEscape(r.id), csvEscape(r.domainLabel), csvEscape(r.section),
      csvEscape(r.revision), csvEscape(r.updated),
      csvEscape((r.applicability || []).join('; ')),
      csvEscape((r.markings || []).join('; ')),
      csvEscape(r.description),
    ].join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function loadSinglePspfFile(filePath, filename) {
  const raw = fs.readFileSync(filePath, 'utf8');
  let rawReqs;
  let parsedJson = null;

  if (filename.toLowerCase().endsWith('.js')) {
    rawReqs = parseJsRequirements(raw);
  } else {
    parsedJson = JSON.parse(raw);
    rawReqs = parsedJson.requirements || parsedJson;
  }

  const releaseId = derivePspfReleaseId(filename, parsedJson);
  const listInput = Array.isArray(rawReqs) ? rawReqs : Object.values(rawReqs || {});
  const requirements = listInput.map((r) => normalizeRequirement(r, releaseId)).filter((r) => r.id);

  const byId = new Map();
  const domainCounts = new Map();
  const searchIndex = new Map();

  for (const r of requirements) {
    byId.set(r.id, r);
    if (!domainCounts.has(r.domain)) {
      domainCounts.set(r.domain, { domain: r.domain, label: r.domainLabel, count: 0 });
    }
    domainCounts.get(r.domain).count += 1;
    searchIndex.set(r.id, [r.id, r.domainLabel, r.section, r.description].filter(Boolean).join(' ').toLowerCase());
  }

  const metadata = {
    release: releaseId,
    displayName: (parsedJson && parsedJson.displayName) || `PSPF ${releaseId}`,
    filename,
    totalRequirements: requirements.length,
    domains: Array.from(domainCounts.values()),
  };

  function searchRequirements(filters, maxLimit) {
    const opts = filters || {};
    const q = (opts.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const domainFilter = opts.domain
      ? new Set(String(opts.domain).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean))
      : null;
    const appFilter = (opts.applicability || '').trim().toUpperCase();
    const markFilter = (opts.marking || '').trim().toUpperCase();
    const section = (opts.section || '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(maxLimit || 2000, parseInt(opts.limit, 10) || 50));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);

    const matched = requirements.filter((r) => {
      if (domainFilter && !domainFilter.has(r.domain)) return false;
      if (appFilter && !r.applicability.includes('ALL') && !r.applicability.includes(appFilter)) return false;
      if (markFilter && !r.markings.includes(markFilter)) return false;
      if (section && (!r.section || r.section.toLowerCase().indexOf(section) === -1)) return false;
      if (terms.length) {
        const hay = searchIndex.get(r.id) || '';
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

  return { metadata, requirements, byId, searchRequirements };
}

function readPspfDisk() {
  if (!fs.existsSync(PSPF_DIR)) {
    return { releases: [], latestRelease: null, getRelease: () => null, compareReleases: () => ({ error: 'No PSPF files in data/pspf/', status: 400 }), buildPspfCsv };
  }

  const files = fs.readdirSync(PSPF_DIR).filter((f) => /\.(json|js)$/i.test(f) && !f.includes(':Zone.Identifier')).sort();
  if (files.length === 0) {
    return { releases: [], latestRelease: null, getRelease: () => null, compareReleases: () => ({ error: 'No PSPF files in data/pspf/', status: 400 }), buildPspfCsv };
  }

  const loaded = files.map((f) => loadSinglePspfFile(path.join(PSPF_DIR, f), f));
  loaded.sort((a, b) => String(b.metadata.release).localeCompare(String(a.metadata.release)));

  const releasesMap = new Map();
  for (const rel of loaded) releasesMap.set(rel.metadata.release, rel);
  const releasesList = loaded.map((r) => r.metadata);
  const latestRelease = releasesList[0].release;

  function getRelease(id) {
    return releasesMap.get(id || latestRelease) || null;
  }

  function compareReleases(fromId, toId, filters) {
    const toRel = getRelease(toId || latestRelease);
    const defaultFrom = releasesList.length > 1 ? releasesList[1].release : null;
    const fromRel = getRelease(fromId || defaultFrom);
    if (!toRel) return { error: `PSPF release '${toId}' not found`, status: 404 };
    if (!fromRel) return { error: 'At least two PSPF files in data/pspf/ are required to compare releases.', status: 400 };

    const allIds = Array.from(new Set([
      ...toRel.requirements.map((r) => r.id),
      ...fromRel.requirements.map((r) => r.id),
    ]));

    const stats = { total: allIds.length, delta: toRel.requirements.length - fromRel.requirements.length, added: 0, updated: 0, removed: 0, original: 0, nochange: 0, unchanged: 0 };
    const results = allIds.map((id) => {
      const oldR = fromRel.byId.get(id);
      const newR = toRel.byId.get(id);
      let status;
      if (newR && !oldR) { status = 'added'; stats.added += 1; }
      else if (oldR && !newR) { status = 'removed'; stats.removed += 1; }
      else if (oldR.description !== newR.description || oldR.revision !== newR.revision) { status = 'updated'; stats.updated += 1; }
      else if (Number(newR.revision) <= 1) { status = 'original'; stats.original += 1; stats.unchanged += 1; }
      else { status = 'nochange'; stats.nochange += 1; stats.unchanged += 1; }

      const ref = newR || oldR;
      return { id, status, domain: ref.domain, domainLabel: ref.domainLabel, section: ref.section, new: newR || null, old: oldR || null };
    });

    return { from: fromRel.metadata, to: toRel.metadata, stats, totalMatched: results.length, results };
  }

  return { releases: releasesList, latestRelease, getRelease, compareReleases, buildPspfCsv };
}

function loadPspfStore() {
  let state = null;
  function ensureLoaded() {
    if (!state) state = readPspfDisk();
    return state;
  }
  return {
    get releases() { return ensureLoaded().releases; },
    get latestRelease() { return ensureLoaded().latestRelease; },
    getRelease: (id) => ensureLoaded().getRelease(id),
    compareReleases: (fromId, toId, filters) => ensureLoaded().compareReleases(fromId, toId, filters),
    buildPspfCsv,
  };
}

module.exports = { loadPspfStore };