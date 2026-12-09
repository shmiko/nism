const express = require('express');
const { loadFrameworkItems } = require('./soaFrameworkHelper');

const FRAMEWORK_DEFS = [
  { key: 'ISM', label: 'ISM', kind: 'Framework', tab: 'explorer', release: null, sourceFramework: 'ISM' },
  { key: 'PSPF', label: 'PSPF', kind: 'Policy', tab: 'pspf', release: null, sourceFramework: 'PSPF' },
  { key: 'NIST', label: 'NIST 800-53', kind: 'Standard', tab: 'nist', release: null, sourceFramework: 'NIST' },
  { key: 'ASD_ESSENTIALS', label: 'ASD Essentials (2026)', kind: 'Framework', tab: 'e8', release: '2026-essentials', sourceFramework: 'E8' },
  { key: 'E8', label: 'Essential Eight (2024)', kind: 'Framework', tab: 'e8', release: '2024', sourceFramework: 'E8' },
  { key: 'DISP', label: 'DISP', kind: 'Policy', tab: 'disp', release: null, sourceFramework: 'DISP' },
  { key: 'FIPS', label: 'FIPS', kind: 'Standard', tab: 'fips', release: null, sourceFramework: 'FIPS' },
  { key: 'AESCSF', label: 'AESCSF v2', kind: 'Framework', tab: 'aescsf', release: null, sourceFramework: 'AESCSF' },
  { key: 'NATO', label: 'NATO Standards', kind: 'Standard', tab: 'nato', release: null, sourceFramework: 'NATO' },
  { key: 'MITRE', label: 'MITRE ATT&CK', kind: 'Framework', tab: 'mitre', release: null, sourceFramework: 'MITRE' },
];

function buildGlobalIndex(store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore) {
  const entries = [];

  for (const def of FRAMEWORK_DEFS) {
    const loaded = loadFrameworkItems(
      def.sourceFramework,
      def.release,
      store,
      pspfStore,
      nistStore,
      e8Store,
      dispStore,
      fipsStore,
      aescsfStore,
      natoStore,
      mitreStore
    );
    if (!loaded || loaded.error || !Array.isArray(loaded.items)) continue;

    // Also grab raw guidance/references if available for richer matching
    let rawMap = null;
    if (def.sourceFramework === 'E8' && e8Store && e8Store.getRelease) {
      const rel = e8Store.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (def.sourceFramework === 'AESCSF' && aescsfStore && aescsfStore.getRelease) {
      const rel = aescsfStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (def.sourceFramework === 'FIPS' && fipsStore && fipsStore.getRelease) {
      const rel = fipsStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (def.sourceFramework === 'NATO' && natoStore && natoStore.getRelease) {
      const rel = natoStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (def.sourceFramework === 'MITRE' && mitreStore && mitreStore.getRelease) {
      const rel = mitreStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    }

    for (const item of loaded.items) {
      const raw = rawMap ? rawMap.get(String(item.id || '').toUpperCase()) : null;
      const guidance = raw && raw.guidance ? String(raw.guidance) : '';
      const refs = raw && raw.references ? String(raw.references) : '';
      const badges = []
        .concat(Array.isArray(item.maturityLevels) ? item.maturityLevels : [])
        .concat(Array.isArray(item.applicability) ? item.applicability.slice(0, 5) : [])
        .filter(Boolean);

      const idLower = String(item.id || '').toLowerCase();
      const titleLower = String(item.title || '').toLowerCase();
      const metaLower = [item.guideline, item.section, item.topic, def.label].filter(Boolean).join(' ').toLowerCase();
      const descLower = [item.description, guidance, refs].filter(Boolean).join(' ').toLowerCase();

      entries.push({
        framework: def.key,
        frameworkLabel: def.label,
        tab: def.tab,
        release: loaded.release || def.release || null,
        id: item.id,
        label: item.label || item.id,
        title: item.title || '',
        guideline: item.guideline || '',
        section: item.section || '',
        topic: item.topic || '',
        badges,
        description: item.description || '',
        guidance,
        _idLower: idLower,
        _titleLower: titleLower,
        _metaLower: metaLower,
        _hay: `${idLower} ${titleLower} ${metaLower} ${descLower}`,
      });
    }
  }

  return entries;
}

function createSearchRouter(store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore) {
  const router = express.Router();
  let cachedIndex = null;

  function getIndex() {
    if (!cachedIndex) {
      cachedIndex = buildGlobalIndex(store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore);
    }
    return cachedIndex;
  }

  router.get('/search/catalogs', (_req, res) => {
    const index = getIndex();
    const counts = {};
    for (const def of FRAMEWORK_DEFS) counts[def.key] = 0;
    for (const entry of index) {
      counts[entry.framework] = (counts[entry.framework] || 0) + 1;
    }
    const catalogs = FRAMEWORK_DEFS
      .filter((def) => (counts[def.key] || 0) > 0)
      .map((def) => ({
        key: def.key,
        label: def.label,
        kind: def.kind || 'Framework',
        tab: def.tab,
        release: def.release,
        count: counts[def.key] || 0,
      }));
    return res.json({
      totalCatalogs: catalogs.length,
      totalControls: index.length,
      catalogs,
    });
  });

  router.get('/search', (req, res) => {
    const rawQ = String(req.query.q || '').trim();
    const frameworkFilter = String(req.query.framework || '').trim().toUpperCase();
    const limit = Math.max(1, Math.min(200, parseInt(req.query.limit, 10) || 80));

    if (!rawQ) {
      return res.json({
        query: '',
        totalMatches: 0,
        countsByFramework: {},
        frameworks: FRAMEWORK_DEFS.map((d) => ({ key: d.key, label: d.label, tab: d.tab, count: 0 })),
        results: [],
      });
    }

    const qLower = rawQ.toLowerCase();
    const terms = qLower.split(/\s+/).filter(Boolean);
    const index = getIndex();

    const countsByFramework = {};
    for (const def of FRAMEWORK_DEFS) countsByFramework[def.key] = 0;

    const buckets = {};
    for (const def of FRAMEWORK_DEFS) buckets[def.key] = [];

    let totalMatches = 0;

    for (const entry of index) {
      let ok = true;
      for (let i = 0; i < terms.length; i += 1) {
        if (entry._hay.indexOf(terms[i]) === -1) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      countsByFramework[entry.framework] = (countsByFramework[entry.framework] || 0) + 1;
      totalMatches += 1;

      if (frameworkFilter && frameworkFilter !== 'ALL' && entry.framework !== frameworkFilter) {
        continue;
      }

      // Compute relevance score
      let score = 0;
      if (entry._idLower === qLower) score += 1000;
      else if (entry._idLower.startsWith(qLower)) score += 450;
      else if (entry._idLower.indexOf(qLower) !== -1) score += 250;

      if (entry._titleLower && entry._titleLower.indexOf(qLower) !== -1) score += 180;
      if (entry._metaLower && entry._metaLower.indexOf(qLower) !== -1) score += 90;

      for (const t of terms) {
        if (entry._idLower.indexOf(t) !== -1) score += 40;
        if (entry._titleLower && entry._titleLower.indexOf(t) !== -1) score += 25;
        if (entry._metaLower && entry._metaLower.indexOf(t) !== -1) score += 10;
      }

      buckets[entry.framework].push({ entry, score });
    }

    for (const key of Object.keys(buckets)) {
      buckets[key].sort((a, b) => b.score - a.score || String(a.entry.id).localeCompare(String(b.entry.id)));
    }

    let selected = [];
    if (frameworkFilter && frameworkFilter !== 'ALL') {
      selected = (buckets[frameworkFilter] || []).slice(0, limit);
    } else {
      // Interleave / round-robin top scored results across active frameworks while prioritizing highest overall scores
      const activeKeys = FRAMEWORK_DEFS.map((d) => d.key).filter((k) => buckets[k] && buckets[k].length > 0);
      const pointers = {};
      for (const k of activeKeys) pointers[k] = 0;

      // Always take top exact/high-score ID matches first, then round-robin across frameworks so every matching framework is visible
      const topExact = [];
      for (const k of activeKeys) {
        while (pointers[k] < buckets[k].length && buckets[k][pointers[k]].score >= 450) {
          topExact.push(buckets[k][pointers[k]]);
          pointers[k] += 1;
        }
      }
      topExact.sort((a, b) => b.score - a.score);
      selected.push(...topExact.slice(0, limit));

      let added = true;
      while (selected.length < limit && added) {
        added = false;
        // Pick next highest-scoring items across frameworks round-robin
        const round = [];
        for (const k of activeKeys) {
          if (pointers[k] < buckets[k].length) {
            round.push(buckets[k][pointers[k]]);
            pointers[k] += 1;
            added = true;
          }
        }
        round.sort((a, b) => b.score - a.score);
        for (const item of round) {
          if (selected.length >= limit) break;
          selected.push(item);
        }
      }
    }

    const results = selected.map(({ entry, score }) => ({
      framework: entry.framework,
      frameworkLabel: entry.frameworkLabel,
      tab: entry.tab,
      release: entry.release,
      id: entry.id,
      label: entry.label,
      title: entry.title,
      guideline: entry.guideline,
      section: entry.section,
      topic: entry.topic,
      badges: entry.badges,
      description: entry.description,
      guidance: entry.guidance,
      score,
    }));

    return res.json({
      query: rawQ,
      framework: frameworkFilter || 'ALL',
      totalMatches,
      countsByFramework,
      frameworks: FRAMEWORK_DEFS.map((d) => ({
        key: d.key,
        label: d.label,
        tab: d.tab,
        count: countsByFramework[d.key] || 0,
      })),
      results,
    });
  });

  return router;
}

module.exports = { createSearchRouter, FRAMEWORK_DEFS };
