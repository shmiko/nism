const fs = require('fs');
const path = require('path');
const { createLruCache } = require('./lruCache');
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

const DATA_DIR = path.resolve(__dirname, 'data');
const CACHE_DIR = path.join(DATA_DIR, '.cache');
const MANIFEST_PATH = path.join(CACHE_DIR, 'ism-manifest.json');
const MANIFEST_VERSION = 2; // 2: skip non-catalog JSON (e.g. glossary.json) when discovering releases

function normalizeAlpha(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s || s === 'ALL') return '';
  if (/^[A-Z]$/.test(s)) return s;
  if (s === '#') return '#';
  return '';
}

function alphaInitial(text) {
  const clean = String(text || '').trim().replace(/^[^a-zA-Z0-9]+/, '');
  if (!clean) return '#';
  const ch = clean.charAt(0).toUpperCase();
  return ch >= 'A' && ch <= 'Z' ? ch : '#';
}

function ismAlphaText(c) {
  if (!c) return '';
  if (c.topic) return c.topic;
  if (c.title && !/^Control:\s*ism-/i.test(c.title)) return c.title;
  if (c.new && c.new.description) return c.new.description;
  if (c.old && c.old.description) return c.old.description;
  return c.description || c.section || c.guideline || '';
}

function resolveSafeDataFile(filename) {
  const base = path.basename(String(filename || ''));
  const resolved = path.resolve(DATA_DIR, base);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid catalog file path');
  }
  return resolved;
}

function listTopLevelJsonFiles() {
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs
    .readdirSync(DATA_DIR)
    .filter((f) => f.toLowerCase().endsWith('.json') && !f.includes(':Zone.Identifier'))
    .sort();
}

function computeIsmFingerprint(files) {
  return files
    .map((f) => {
      const st = fs.statSync(resolveSafeDataFile(f));
      return `${f}|${st.size}|${Math.trunc(st.mtimeMs)}`;
    })
    .join(';');
}

function loadCatalogData(json, filename, maturityByControl, prebuiltTaxonomy) {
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

  const taxonomy = Array.isArray(prebuiltTaxonomy) ? prebuiltTaxonomy : buildTaxonomy(controls);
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
    const opts = filters || {};
    const q = (opts.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const classification = normalizeClassification(opts.classification || opts.applicability);
    const classificationsRaw = opts.classifications !== undefined ? String(opts.classifications) : null;
    const noneMarkings = classificationsRaw !== null && classificationsRaw.trim().toUpperCase() === '__NONE__';
    const classificationsSet =
      classificationsRaw !== null && !noneMarkings && classificationsRaw.trim() !== ''
        ? new Set(
            classificationsRaw
              .split(',')
              .map((s) => normalizeClassification(s))
              .filter(Boolean)
          )
        : null;

    const maturity = normalizeMaturity(opts.maturity);
    const maturitiesRaw = opts.maturities !== undefined ? String(opts.maturities) : null;
    const maturitiesSet =
      maturitiesRaw !== null && maturitiesRaw.trim() !== ''
        ? new Set(
            maturitiesRaw
              .split(',')
              .map((s) => normalizeMaturity(s))
              .filter(Boolean)
          )
        : null;

    const guideline = (opts.guideline || '').trim().toLowerCase();
    const exactGuideline = String(opts.exactGuideline || '').toLowerCase() === 'true';
    const section = (opts.section || '').trim().toLowerCase();
    const topic = (opts.topic || '').trim().toLowerCase();
    const updated = (opts.updated || '').trim().toLowerCase();
    const revision = opts.revision !== undefined && opts.revision !== '' ? String(opts.revision).trim() : null;
    const alpha = normalizeAlpha(opts.alpha);

    const cap = maxLimit || 2000;
    const limit = Math.max(1, Math.min(cap, parseInt(opts.limit, 10) || 50));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);

    const matched = [];
    for (const c of controls) {
      if (terms.length > 0) {
        const hay = searchIndex.get(c.id) || '';
        if (!terms.every((t) => hay.indexOf(t) !== -1)) continue;
      }
      if (noneMarkings) {
        if (c.applicability.length > 0) continue;
      } else if (classificationsSet && classificationsSet.size > 0) {
        if (c.applicability.length > 0 && !c.applicability.some((a) => classificationsSet.has(a.toUpperCase()))) continue;
      } else if (classification && !c.applicability.some((a) => a.toUpperCase() === classification)) {
        continue;
      }

      if (maturitiesSet && maturitiesSet.size > 0) {
        if (!c.maturityLevels.some((m) => maturitiesSet.has(m.toUpperCase()))) continue;
      } else if (maturity && !c.maturityLevels.some((m) => m.toUpperCase() === maturity)) {
        continue;
      }

      if (guideline) {
        const cg = c.guideline ? c.guideline.toLowerCase() : '';
        if (!cg || (exactGuideline ? cg !== guideline : cg.indexOf(guideline) === -1)) continue;
      }
      if (section && (!c.section || c.section.toLowerCase().indexOf(section) === -1)) continue;
      if (topic && (!c.topic || c.topic.toLowerCase().indexOf(topic) === -1)) continue;
      if (updated && (!c.updated || c.updated.toLowerCase() !== updated)) continue;
      if (revision !== null && String(c.revision) !== revision) continue;
      if (alpha && alphaInitial(ismAlphaText(c)) !== alpha) continue;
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

function buildIsmManifest(files, fingerprint) {
  const catalogFilenames = [];
  const maturityMapByLevel = new Map();

  for (const f of files) {
    const rawText = fs.readFileSync(resolveSafeDataFile(f), 'utf8');
    const json = JSON.parse(rawText);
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
    // Only OSCAL catalogs are ISM releases. Other top-level JSON in data/ (such as
    // glossary.json) must not be treated as a release, or it can sort first and
    // become the "latest" release with no controls.
    if (!json || typeof json !== 'object' || Array.isArray(json) || !json.catalog) continue;
    catalogFilenames.push(f);
  }

  if (catalogFilenames.length === 0) throw new Error('No main ISM_catalog .json files found in data/');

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

  // Parse one catalog at a time and discard parsed controls immediately so boot RAM stays minimal
  const releaseEntries = [];
  for (const f of catalogFilenames) {
    const json = JSON.parse(fs.readFileSync(resolveSafeDataFile(f), 'utf8'));
    const loaded = loadCatalogData(json, f, maturityByControl);
    releaseEntries.push({
      metadata: loaded.metadata,
      taxonomy: loaded.getTaxonomy(),
    });
  }

  releaseEntries.sort((a, b) =>
    String(b.metadata.release || b.metadata.lastModified).localeCompare(String(a.metadata.release || a.metadata.lastModified))
  );

  const usedKeys = new Set();
  const releases = [];
  const taxonomies = {};
  for (const entry of releaseEntries) {
    let key = entry.metadata.release;
    if (usedKeys.has(key)) {
      key = entry.metadata.filename.replace(/\.json$/i, '');
      entry.metadata.release = key;
    }
    usedKeys.add(key);
    releases.push(entry.metadata);
    taxonomies[key] = entry.taxonomy;
  }

  const manifest = {
    version: MANIFEST_VERSION,
    fingerprint,
    latestRelease: releases[0].release,
    releases,
    maturityLevels,
    maturityPairs: Array.from(maturityByControl.entries()),
    taxonomies,
  };

  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest));
  } catch (err) {
    console.warn('[ismStore] Could not write manifest cache:', err.message);
  }

  return manifest;
}

function loadOrBuildManifest() {
  const files = listTopLevelJsonFiles();
  if (files.length === 0) throw new Error('No .json catalog files found in data/');
  const fingerprint = computeIsmFingerprint(files);

  if (fs.existsSync(MANIFEST_PATH)) {
    try {
      const cached = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
      if (cached && cached.version === MANIFEST_VERSION && cached.fingerprint === fingerprint && Array.isArray(cached.releases) && cached.releases.length > 0) {
        return cached;
      }
    } catch (_e) {
      // Rebuild below if cache unreadable
    }
  }

  return buildIsmManifest(files, fingerprint);
}

function loadStore(options) {
  const opts = options || {};
  const manifest = loadOrBuildManifest();
  const cacheMax = Math.max(1, Math.min(20, parseInt(opts.cacheMax || process.env.CATALOG_CACHE_MAX || '3', 10) || 3));
  const releaseCache = createLruCache(cacheMax);

  const releasesList = manifest.releases;
  const latestRelease = manifest.latestRelease;
  const maturityLevels = manifest.maturityLevels || {};
  const taxonomies = manifest.taxonomies || {};
  const maturityByControl = new Map(Array.isArray(manifest.maturityPairs) ? manifest.maturityPairs : []);
  const releaseMetaById = new Map();
  for (const r of releasesList) {
    releaseMetaById.set(r.release, r);
  }

  function getRelease(releaseId) {
    const key = releaseId ? String(releaseId).trim() : latestRelease;
    const meta = releaseMetaById.get(key);
    if (!meta) return null;

    const cached = releaseCache.get(key);
    if (cached) return cached;

    const json = JSON.parse(fs.readFileSync(resolveSafeDataFile(meta.filename), 'utf8'));
    const loaded = loadCatalogData(json, meta.filename, maturityByControl, taxonomies[key]);
    loaded.metadata.release = meta.release;
    releaseCache.set(key, loaded);
    return loaded;
  }

  function getTaxonomy(releaseId) {
    const key = releaseId ? String(releaseId).trim() : latestRelease;
    if (taxonomies[key]) return taxonomies[key];
    const rel = getRelease(key);
    return rel ? rel.getTaxonomy() : null;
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
    const classificationsRaw = opts.classifications !== undefined ? String(opts.classifications) : null;
    const noneMarkings = classificationsRaw !== null && classificationsRaw.trim().toUpperCase() === '__NONE__';
    const classificationsSet =
      classificationsRaw !== null && !noneMarkings && classificationsRaw.trim() !== ''
        ? new Set(
            classificationsRaw
              .split(',')
              .map((s) => normalizeClassification(s))
              .filter(Boolean)
          )
        : null;

    const maturity = normalizeMaturity(opts.maturity);
    const maturitiesRaw = opts.maturities !== undefined ? String(opts.maturities) : null;
    const maturitiesSet =
      maturitiesRaw !== null && maturitiesRaw.trim() !== ''
        ? new Set(
            maturitiesRaw
              .split(',')
              .map((s) => normalizeMaturity(s))
              .filter(Boolean)
          )
        : null;

    const guideline = (opts.guideline || '').trim().toLowerCase();
    const exactGuideline = String(opts.exactGuideline || '').toLowerCase() === 'true';
    const q = (opts.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const alpha = normalizeAlpha(opts.alpha);
    const cap = maxLimit || 5000;
    const limit = Math.max(1, Math.min(cap, parseInt(opts.limit, 10) || 50));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);

    const filtered = allDiffs.filter((item) => {
      if (statusFilter && !statusFilter.has(item.status)) return false;

      if (noneMarkings) {
        const hasApps = (item.new && item.new.applicability.length > 0) || (item.old && item.old.applicability.length > 0);
        if (hasApps) return false;
      } else if (classificationsSet && classificationsSet.size > 0) {
        const apps = [].concat(item.new ? item.new.applicability : []).concat(item.old ? item.old.applicability : []);
        if (apps.length > 0 && !apps.some((a) => classificationsSet.has(a.toUpperCase()))) return false;
      } else if (classification) {
        const nm = item.new && item.new.applicability.some((a) => a.toUpperCase() === classification);
        const om = item.old && item.old.applicability.some((a) => a.toUpperCase() === classification);
        if (!nm && !om) return false;
      }

      if (maturitiesSet && maturitiesSet.size > 0) {
        if (!item.maturityLevels.some((m) => maturitiesSet.has(m.toUpperCase()))) return false;
      } else if (maturity && !item.maturityLevels.some((m) => m.toUpperCase() === maturity)) {
        return false;
      }

      if (guideline) {
        const ig = item.guideline ? item.guideline.toLowerCase() : '';
        if (!ig || (exactGuideline ? ig !== guideline : ig.indexOf(guideline) === -1)) return false;
      }

      if (alpha && alphaInitial(ismAlphaText(item)) !== alpha) return false;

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

  return {
    releases: releasesList,
    latestRelease,
    getRelease,
    getTaxonomy,
    compareReleases,
    getMaturityInfo,
    getCacheStats: () => releaseCache.stats(),
    buildControlsCsv,
    buildCompareCsv,
  };
}

module.exports = { loadStore };