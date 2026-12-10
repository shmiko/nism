const express = require('express');
const db = require('./db');
const { loadFrameworkItems } = require('./soaFrameworkHelper');

const FRAMEWORK_DEFS = [
  { key: 'ISM', label: 'ISM', kind: 'Framework', tab: 'explorer', release: null, sourceFramework: 'ISM', addedOrder: 1, defaultAddedAt: '2025-01-15 00:00:00' },
  { key: 'PSPF', label: 'PSPF', kind: 'Policy', tab: 'pspf', release: null, sourceFramework: 'PSPF', addedOrder: 2, defaultAddedAt: '2025-02-15 00:00:00' },
  { key: 'NIST', label: 'NIST 800-53', kind: 'Standard', tab: 'nist', release: null, sourceFramework: 'NIST', addedOrder: 3, defaultAddedAt: '2025-03-15 00:00:00' },
  { key: 'E8', label: 'Essential Eight (2024)', kind: 'Framework', tab: 'e8', release: '2024', sourceFramework: 'E8', addedOrder: 4, defaultAddedAt: '2025-04-15 00:00:00' },
  { key: 'DISP', label: 'DISP', kind: 'Policy', tab: 'disp', release: null, sourceFramework: 'DISP', addedOrder: 5, defaultAddedAt: '2025-05-15 00:00:00' },
  { key: 'FIPS', label: 'FIPS', kind: 'Standard', tab: 'fips', release: null, sourceFramework: 'FIPS', addedOrder: 6, defaultAddedAt: '2025-06-15 00:00:00' },
  { key: 'AESCSF', label: 'AESCSF v2', kind: 'Framework', tab: 'aescsf', release: null, sourceFramework: 'AESCSF', addedOrder: 7, defaultAddedAt: '2025-07-15 00:00:00' },
  { key: 'ASD_ESSENTIALS', label: 'ASD Essentials (2026)', kind: 'Framework', tab: 'e8', release: '2026-essentials', sourceFramework: 'E8', addedOrder: 8, defaultAddedAt: '2026-10-15 00:00:00' },
  { key: 'NATO', label: 'NATO Standards', kind: 'Standard', tab: 'nato', release: null, sourceFramework: 'NATO', addedOrder: 9, defaultAddedAt: '2026-12-01 00:00:00' },
  { key: 'MITRE', label: 'MITRE ATT&CK', kind: 'Framework', tab: 'mitre', release: null, sourceFramework: 'MITRE', addedOrder: 10, defaultAddedAt: '2026-12-09 00:00:00' },
];

let schemaInitPromise = null;

async function ensureCatalogStatsTable() {
  if (!schemaInitPromise) {
    schemaInitPromise = db.query(`
      CREATE TABLE IF NOT EXISTS grc_catalog_stats (
        catalog_key VARCHAR(40) NOT NULL PRIMARY KEY,
        added_order INT NOT NULL DEFAULT 0,
        added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        view_count INT NOT NULL DEFAULT 0,
        last_viewed_at DATETIME NULL,
        INDEX idx_catalog_recent (added_at, added_order),
        INDEX idx_catalog_popular (view_count, last_viewed_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `).catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }
  return schemaInitPromise;
}

function nowSqlString() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function toTimestampMs(val) {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  const s = String(val).trim();
  const parsed = Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return Number.isFinite(parsed) ? parsed : 0;
}

function resolveCatalogDef(input) {
  if (!input || typeof input !== 'object') return null;
  const rawKey = String(input.catalog || input.key || '').trim().toUpperCase();
  if (rawKey) {
    return FRAMEWORK_DEFS.find((d) => d.key === rawKey) || null;
  }
  const rawTab = String(input.tab || '').trim().toLowerCase();
  const rawRel = String(input.release || '').trim().toLowerCase();
  if (!rawTab) return null;
  if (rawTab === 'e8') {
    if (rawRel === '2024') return FRAMEWORK_DEFS.find((d) => d.key === 'E8') || null;
    return FRAMEWORK_DEFS.find((d) => d.key === 'ASD_ESSENTIALS') || FRAMEWORK_DEFS.find((d) => d.key === 'E8') || null;
  }
  return FRAMEWORK_DEFS.find((d) => d.tab === rawTab) || null;
}

async function syncAndFetchCatalogStats(activeDefs) {
  await ensureCatalogStatsTable();
  let rows = await db.query(
    'SELECT catalog_key, added_order, added_at, view_count, last_viewed_at FROM grc_catalog_stats'
  );
  const existingKeys = new Set(rows.map((r) => String(r.catalog_key || '').toUpperCase()));
  const missingDefs = activeDefs.filter((d) => !existingKeys.has(d.key));

  if (missingDefs.length > 0) {
    const maxRows = await db.query('SELECT COALESCE(MAX(added_order), 0) AS max_order FROM grc_catalog_stats');
    let nextOrder = Number(maxRows && maxRows[0] && maxRows[0].max_order) || 0;
    const nowStr = nowSqlString();
    for (const def of missingDefs) {
      const order = def.addedOrder ? Math.max(def.addedOrder, nextOrder < def.addedOrder ? def.addedOrder : nextOrder + 1) : ++nextOrder;
      if (order > nextOrder) nextOrder = order;
      const addedAt = def.defaultAddedAt || nowStr;
      await db.query(
        'INSERT IGNORE INTO grc_catalog_stats (catalog_key, added_order, added_at, view_count) VALUES (?, ?, ?, ?)',
        [def.key, order, addedAt, 0]
      );
    }
    rows = await db.query(
      'SELECT catalog_key, added_order, added_at, view_count, last_viewed_at FROM grc_catalog_stats'
    );
  }

  const byKey = new Map();
  for (const r of rows) {
    byKey.set(String(r.catalog_key || '').toUpperCase(), r);
  }
  return byKey;
}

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

  router.get('/search/catalogs', async (_req, res) => {
    const index = getIndex();
    const counts = {};
    for (const def of FRAMEWORK_DEFS) counts[def.key] = 0;
    for (const entry of index) {
      counts[entry.framework] = (counts[entry.framework] || 0) + 1;
    }

    const activeDefs = FRAMEWORK_DEFS.filter((def) => (counts[def.key] || 0) > 0);
    let statsMap = new Map();
    let statsSource = 'database';
    try {
      statsMap = await syncAndFetchCatalogStats(activeDefs);
    } catch (err) {
      statsSource = 'fallback';
      console.warn('[search/catalogs] Failed to load grc_catalog_stats:', err.message);
    }

    const catalogs = activeDefs.map((def) => {
      const stat = statsMap.get(def.key);
      const addedOrder = stat ? Number(stat.added_order) || def.addedOrder || 0 : (def.addedOrder || 0);
      const addedAt = stat && stat.added_at ? stat.added_at : (def.defaultAddedAt || null);
      const viewCount = stat ? Number(stat.view_count) || 0 : 0;
      const lastViewedAt = stat && stat.last_viewed_at ? stat.last_viewed_at : null;
      return {
        key: def.key,
        label: def.label,
        kind: def.kind || 'Framework',
        tab: def.tab,
        release: def.release,
        count: counts[def.key] || 0,
        addedOrder,
        addedAt,
        viewCount,
        lastViewedAt,
      };
    });

    const recent = catalogs
      .slice()
      .sort((a, b) => (toTimestampMs(b.addedAt) - toTimestampMs(a.addedAt)) || (b.addedOrder - a.addedOrder))
      .slice(0, 3);

    const recentKeys = new Set(recent.map((c) => c.key));
    const popularPool = catalogs.filter((c) => !recentKeys.has(c.key));
    const popular = (popularPool.length ? popularPool : catalogs)
      .slice()
      .sort((a, b) =>
        (b.viewCount - a.viewCount) ||
        (toTimestampMs(b.lastViewedAt) - toTimestampMs(a.lastViewedAt)) ||
        (b.count - a.count) ||
        (a.addedOrder - b.addedOrder)
      )
      .slice(0, 3);

    return res.json({
      totalCatalogs: catalogs.length,
      totalControls: index.length,
      statsSource,
      recent,
      popular,
      catalogs,
    });
  });

  router.post('/search/catalogs/view', async (req, res) => {
    const def = resolveCatalogDef(req.body);
    if (!def) {
      return res.status(400).json({ error: 'Valid catalog key or tab is required' });
    }

    try {
      await ensureCatalogStatsTable();
      const index = getIndex();
      const activeDefs = FRAMEWORK_DEFS.filter((d) => index.some((e) => e.framework === d.key));
      await syncAndFetchCatalogStats(activeDefs.length ? activeDefs : FRAMEWORK_DEFS);

      await db.query(
        `INSERT INTO grc_catalog_stats (catalog_key, added_order, added_at, view_count, last_viewed_at)
         VALUES (?, ?, NOW(), 1, NOW())
         ON DUPLICATE KEY UPDATE view_count = view_count + 1, last_viewed_at = NOW()`,
        [def.key, def.addedOrder || 0]
      );

      const rows = await db.query(
        'SELECT catalog_key, added_order, added_at, view_count, last_viewed_at FROM grc_catalog_stats'
      );
      const row = rows.find((r) => String(r.catalog_key || '').toUpperCase() === def.key);
      return res.json({
        ok: true,
        catalog: def.key,
        viewCount: row ? Number(row.view_count) || 1 : 1,
        lastViewedAt: row ? row.last_viewed_at : nowSqlString(),
      });
    } catch (err) {
      console.error('[search/catalogs/view] DB error:', err.message);
      return res.status(500).json({ error: 'Failed to record catalog view' });
    }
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
