const express = require('express');
const db = require('./db');
const { createRateLimiter } = require('./security');
const { FRAMEWORK_DEFS, getOrBuildSearchIndex } = require('./searchIndexBuilder');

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

function createSearchRouter() {
  const router = express.Router();
  // The view counter is public and unauthenticated; cap it so one client
  // cannot inflate the "popular catalogues" numbers.
  const catalogViewLimiter = createRateLimiter({
    name: 'catalog_view',
    windowMs: 15 * 60 * 1000,
    max: 60,
    message: 'Too many catalogue view updates. Please try again later.',
  });
  let cachedPayload = null;

  function getSearchData() {
    if (!cachedPayload) {
      cachedPayload = getOrBuildSearchIndex();
    }
    return cachedPayload;
  }

  router.get('/search/catalogs', async (_req, res) => {
    const indexData = getSearchData();
    const counts = indexData.counts || {};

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
      totalControls: indexData.totalControls || indexData.entries.length,
      statsSource,
      recent,
      popular,
      catalogs,
    });
  });

  router.post('/search/catalogs/view', catalogViewLimiter, async (req, res) => {
    const def = resolveCatalogDef(req.body);
    if (!def) {
      return res.status(400).json({ error: 'Valid catalog key or tab is required' });
    }

    try {
      await ensureCatalogStatsTable();
      const addedAt = def.defaultAddedAt || nowSqlString();
      await db.query(
        `INSERT INTO grc_catalog_stats (catalog_key, added_order, added_at, view_count, last_viewed_at)
         VALUES (?, ?, ?, 1, NOW())
         ON DUPLICATE KEY UPDATE view_count = view_count + 1, last_viewed_at = NOW()`,
        [def.key, def.addedOrder || 0, addedAt]
      );

      const rows = await db.query(
        'SELECT catalog_key, added_order, added_at, view_count, last_viewed_at FROM grc_catalog_stats WHERE catalog_key = ?',
        [def.key]
      );
      const row = rows && rows[0];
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
    const index = getSearchData().entries || [];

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
      const activeKeys = FRAMEWORK_DEFS.map((d) => d.key).filter((k) => buckets[k] && buckets[k].length > 0);
      const pointers = {};
      for (const k of activeKeys) pointers[k] = 0;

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
