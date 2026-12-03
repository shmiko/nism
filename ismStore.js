const fs = require('fs');
const path = require('path');
const {
  STOPWORDS,
  normalizeClassification,
  normalizeMaturity,
  parseControl,
  walkGroups,
  buildTaxonomy,
  deriveReleaseId,
  extractIdsFromProfile,
  extractIdsFromResolvedE8Catalog,
  buildControlsCsv,
  buildCompareCsv,
} = require('./ismParser');

const DATA_DIR = path.join(__dirname, 'data');

function loadCatalogData(json, filename, maturityByControl) {
  const catalog = json.catalog || json;
  const meta = catalog.metadata || {};
  const releaseId = deriveReleaseId(filename, meta);

  const controls = walkGroups(catalog.groups || [], [], []);
  if (Array.isArray(catalog.controls)) {
    for (const ctrl of catalog.controls) controls.push(parseControl(ctrl, []));
  }

  const byId = new Map();
  const searchIndex = new Map();
  for (const c of controls) {
    c.maturityLevels = maturityByControl.get(c.id) || [];
    if (c.id) byId.set(c.id, c);
    searchIndex.set(
      c.id,
      [c.id, c.guideline, c.section, c.topic, c.description, c.guidance].filter(Boolean).join(' ').toLowerCase()
    );
  }

  const taxonomy = buildTaxonomy(controls);
  const metadata = {
    release: releaseId,
    filename,
    title: meta.title || 'Australian Government Information Security Manual',
    version: meta.version || releaseId,
    lastModified: meta['last-modified'] || null,
    oscalVersion: meta['oscal-version'] || null,
    totalControls: controls.length,
  };

  function findById(rawId) {
    const clean = String(rawId || '').trim().toUpperCase();
    if (byId.has(clean)) return byId.get(clean);
    if (/^\d+$/.test(clean)) {
      const padded = 'ISM-' + clean.padStart(4, '0');
      if (byId.has(padded)) return byId.get(padded);
      if (byId.has('ISM-' + clean)) return byId.get('ISM-' + clean);
    }
    return null;
  }

  function searchControls(filters, maxLimit) {
    const q = (filters.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const classification = normalizeClassification(filters.classification || filters.applicability);
    const maturity = normalizeMaturity(filters.maturity);
    const guideline = (filters.guideline || '').trim().toLowerCase();
    const section = (filters.section || '').trim().toLowerCase();
    const topic = (filters.topic || '').trim().toLowerCase();
    const updated = (filters.updated || '').trim().toLowerCase();
    const revision = filters.revision !== undefined && filters.revision !== '' ? String(filters.revision).trim() : null;

    const cap = maxLimit || 2000;
    const limit = Math.max(1, Math.min(cap, parseInt(filters.limit, 10) || 50));
    const offset = Math.max(0, parseInt(filters.offset, 10) || 0);

    const matched = [];
    for (const c of controls) {
      if (terms.length > 0) {
        const hay = searchIndex.get(c.id) || '';
        if (!terms.every((t) => hay.indexOf(t) !== -1)) continue;
      }
      if (classification && !c.applicability.some((a) => a.toUpperCase() === classification)) continue;
      if (maturity && !c.maturityLevels.some((m) => m.toUpperCase() === maturity)) continue;
      if (guideline && (!c.guideline || c.guideline.toLowerCase().indexOf(guideline) === -1)) continue;
      if (section && (!c.section || c.section.toLowerCase().indexOf(section) === -1)) continue;
      if (topic && (!c.topic || c.topic.toLowerCase().indexOf(topic) === -1)) continue;
      if (updated && (!c.updated || c.updated.toLowerCase() !== updated)) continue;
      if (revision !== null && String(c.revision) !== revision) continue;
      matched.push(c);
    }

    const page = matched.slice(offset, offset + limit).map((c) => ({
      id: c.id,
      title: c.title,
      revision: c.revision,
      updated: c.updated,
      guideline: c.guideline,
      section: c.section,
      topic: c.topic,
      applicability: c.applicability,
      maturityLevels: c.maturityLevels,
      description: c.description,
    }));

    return { release: releaseId, total: matched.length, limit, offset, count: page.length, results: page };
  }

  function getWordFrequencies(options) {
    const opts = options || {};
    const limit = Math.max(1, Math.min(1000, parseInt(opts.limit, 10) || 100));
    const minLength = Math.max(1, parseInt(opts.minLength, 10) || 3);
    const includeStopwords = String(opts.includeStopwords || '').toLowerCase() === 'true';

    const counts = new Map();
    let totalWords = 0;

    for (const c of controls) {
      const words = String(c.description || '').toLowerCase().replace(/[^a-z0-9-]+/g, ' ').split(/\s+/);
      for (const w of words) {
        const clean = w.replace(/^-+|-+$/g, '');
        if (!clean || clean.length < minLength || /^\d+$/.test(clean)) continue;
        if (!includeStopwords && STOPWORDS.has(clean)) continue;
        totalWords += 1;
        counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }

    const sorted = Array.from(counts.entries())
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));

    return { release: releaseId, totalWords, uniqueWords: sorted.length, words: sorted.slice(0, limit) };
  }

  return { metadata, controls, byId, findById, searchControls, getWordFrequencies, getTaxonomy: () => taxonomy };
}

function controlSignature(c) {
  const normDesc = String(c.description || '').replace(/\s+/g, ' ').trim();
  const normApp = c.applicability.slice().sort().join(',');
  return `${normDesc}||${c.revision}||${c.updated}||${normApp}`;
}

function numericControlId(id) {
  const m = String(id || '').match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 999999;
}

function loadStore() {
  const files = fs.readdirSync(DATA_DIR).filter((f) => f.toLowerCase().endsWith('.json')).sort();
  if (files.length === 0) throw new Error('No .json catalog files found in data/');

  const catalogInputs = [];
  const maturityMapByLevel = new Map();

  for (const f of files) {
    const json = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8'));
    const isBaselineFile = /baseline|resolved-profile|_profile/i.test(f);

    if (json.profile) {
      const prof = extractIdsFromProfile(json, f);
      if (prof && prof.controlIds.length > 0 && !maturityMapByLevel.has(prof.level)) {
        maturityMapByLevel.set(prof.level, prof);
      }
      continue;
    }
    if (isBaselineFile) {
      const e8 = extractIdsFromResolvedE8Catalog(json, f);
      if (e8 && e8.controlIds.length > 0) maturityMapByLevel.set(e8.level, e8);
      continue;
    }
    catalogInputs.push({ json, filename: f });
  }

  if (catalogInputs.length === 0) throw new Error('No main ISM_catalog .json files found in data/');

  const maturityByControl = new Map();
  const maturityLevels = {};
  for (const level of Array.from(maturityMapByLevel.keys()).sort()) {
    const prof = maturityMapByLevel.get(level);
    maturityLevels[level] = {
      level: prof.level,
      title: prof.title,
      version: prof.version,
      sourceFile: prof.filename,
      controlCount: prof.controlIds.length,
      controls: prof.controlIds,
    };
    for (const cid of prof.controlIds) {
      if (!maturityByControl.has(cid)) maturityByControl.set(cid, []);
      if (maturityByControl.get(cid).indexOf(level) === -1) maturityByControl.get(cid).push(level);
    }
  }

  const loaded = catalogInputs.map((item) => loadCatalogData(item.json, item.filename, maturityByControl));
  loaded.sort((a, b) => String(b.metadata.release || b.metadata.lastModified).localeCompare(String(a.metadata.release || a.metadata.lastModified)));

  const releasesMap = new Map();
  for (const rel of loaded) {
    let key = rel.metadata.release;
    if (releasesMap.has(key)) {
      key = rel.metadata.filename.replace(/\.json$/i, '');
      rel.metadata.release = key;
    }
    releasesMap.set(key, rel);
  }

  const releasesList = Array.from(releasesMap.values()).map((r) => r.metadata);
  const latestRelease = releasesList[0].release;

  function getRelease(releaseId) {
    if (!releaseId) return releasesMap.get(latestRelease);
    return releasesMap.get(String(releaseId).trim()) || null;
  }

  function compareReleases(fromId, toId, filters, maxLimit) {
    const toRel = getRelease(toId || latestRelease);
    const defaultFrom = releasesList.length > 1 ? releasesList[1].release : null;
    const fromRel = getRelease(fromId || defaultFrom);

    if (!toRel) return { error: `Target release '${toId}' not found`, status: 404 };
    if (!fromRel) return { error: 'At least two ISM catalog .json files in data/ are required to compare releases.', status: 400 };

    const allIds = new Set();
    for (const c of toRel.controls) allIds.add(c.id);
    for (const c of fromRel.controls) allIds.add(c.id);

    const sortedIds = Array.from(allIds).sort((a, b) => numericControlId(a) - numericControlId(b) || a.localeCompare(b));
    const stats = { total: sortedIds.length, delta: toRel.controls.length - fromRel.controls.length, added: 0, updated: 0, removed: 0, original: 0, nochange: 0, unchanged: 0 };
    const allDiffs = [];

    for (const id of sortedIds) {
      const oldC = fromRel.byId.get(id);
      const newC = toRel.byId.get(id);
      let status;
      if (newC && !oldC) { status = 'added'; stats.added += 1; }
      else if (oldC && !newC) { status = 'removed'; stats.removed += 1; }
      else if (controlSignature(oldC) !== controlSignature(newC)) { status = 'updated'; stats.updated += 1; }
      else {
        const rev = Number(newC.revision);
        if (!isNaN(rev) && rev <= 1) { status = 'original'; stats.original += 1; }
        else { status = 'nochange'; stats.nochange += 1; }
        stats.unchanged += 1;
      }

      const ref = newC || oldC;
      allDiffs.push({
        id, status, guideline: ref.guideline, section: ref.section, topic: ref.topic,
        maturityLevels: ref.maturityLevels || [],
        new: newC ? { revision: newC.revision, updated: newC.updated, applicability: newC.applicability, description: newC.description } : null,
        old: oldC ? { revision: oldC.revision, updated: oldC.updated, applicability: oldC.applicability, description: oldC.description } : null,
      });
    }

    const opts = filters || {};
    const statusFilter = opts.status ? new Set(String(opts.status).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean)) : null;
    const classification = normalizeClassification(opts.classification || opts.applicability);
    const maturity = normalizeMaturity(opts.maturity);
    const q = (opts.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const cap = maxLimit || 5000;
    const limit = Math.max(1, Math.min(cap, parseInt(opts.limit, 10) || 200));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);

    const filtered = allDiffs.filter((item) => {
      if (statusFilter && !statusFilter.has(item.status)) return false;
      if (classification) {
        const nm = item.new && item.new.applicability.some((a) => a.toUpperCase() === classification);
        const om = item.old && item.old.applicability.some((a) => a.toUpperCase() === classification);
        if (!nm && !om) return false;
      }
      if (maturity && !item.maturityLevels.some((m) => m.toUpperCase() === maturity)) return false;
      if (terms.length > 0) {
        const hay = [item.id, item.guideline, item.section, item.topic, item.new ? item.new.description : '', item.old ? item.old.description : ''].join(' ').toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });

    return {
      from: fromRel.metadata, to: toRel.metadata, stats, totalMatched: filtered.length,
      limit, offset, count: Math.min(limit, Math.max(0, filtered.length - offset)),
      results: filtered.slice(offset, offset + limit),
    };
  }

  function getMaturityInfo(levelQuery) {
    const keys = Object.keys(maturityLevels);
    if (levelQuery) return maturityLevels[normalizeMaturity(levelQuery)] || null;
    return { profilesLoaded: keys.length, levels: maturityLevels };
  }

  return { releases: releasesList, latestRelease, getRelease, compareReleases, getMaturityInfo, buildControlsCsv, buildCompareCsv };
}

module.exports = { loadStore };