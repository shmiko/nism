// One store and one router for every catalogue that lists controls from a JSON
// file in data/<folder>/ (AESCSF, ASVS, CPS 234, FIPS, IRAP, ISO, MITRE, NATO,
// SOC 2, ZTA). What differs between them lives in frameworks/<key>.js: the data
// folder, the file's shape (frameworks/shapes.js), labels, limits and id aliases.
//
// Each release a store returns has the same interface the per-framework stores
// had: { metadata, controls, byId, findById(id), searchControls(filters, maxLimit) },
// so the SoA helper, search index, glossary and mappings use it unchanged.

const fs = require('fs');
const path = require('path');
const express = require('express');

const DATA_ROOT = path.join(__dirname, '..', 'data');

function defaultNormaliseId(rawId) {
  return String(rawId || '').trim().toUpperCase();
}

function loadRelease(config, filePath, filename) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const releaseId = String(raw.release || filename.replace(/\.json$/i, '')).trim();
  const { shape } = config;
  const normaliseId = config.normaliseId || defaultNormaliseId;
  const aliases = config.aliases || (() => []);

  const parsed = shape.parse(raw);
  const controls = [];
  const byId = new Map();
  const searchIndex = new Map();

  for (const item of parsed.items) {
    controls.push(item);
    byId.set(item.id, item);
    for (const alias of aliases(item.id)) byId.set(alias, item);
    parsed.count(item);
    searchIndex.set(item.id, shape.searchFields(item).filter(Boolean).join(' ').toLowerCase());
  }

  const metadata = Object.assign(
    {
      release: releaseId,
      title: raw.title || config.defaultTitle,
      filename,
      totalControls: controls.length,
    },
    parsed.metadata(),
    config.extraMetadata ? config.extraMetadata(raw) : {}
  );

  function findById(rawId) {
    return byId.get(normaliseId(rawId)) || null;
  }

  function searchControls(filters, maxLimit) {
    const opts = filters || {};
    const q = (opts.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const active = shape.filters
      .map((f) => ({ test: f.test, value: f.read(opts[f.param]) }))
      .filter((f) => f.value);
    const limit = Math.max(1, Math.min(maxLimit || config.defaultMaxLimit, parseInt(opts.limit, 10) || 50));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);

    const matched = controls.filter((c) => {
      for (const f of active) if (!f.test(c, f.value)) return false;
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

  return { metadata, controls, byId, findById, searchControls };
}

function readDisk(config) {
  const dir = path.join(DATA_ROOT, config.dataDir);
  const none = { releases: [], latestRelease: null, releasesMap: new Map() };
  if (!fs.existsSync(dir)) return none;

  const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.json') && !f.includes(':Zone.Identifier')).sort();
  if (!files.length) return none;

  const loaded = files.map((f) => loadRelease(config, path.join(dir, f), f));
  loaded.sort((a, b) => String(b.metadata.release).localeCompare(String(a.metadata.release)));

  const releasesMap = new Map();
  for (const rel of loaded) releasesMap.set(rel.metadata.release, rel);
  const releases = loaded.map((r) => r.metadata);
  return { releases, latestRelease: releases.length ? releases[0].release : null, releasesMap };
}

/** A lazily loaded store of every release in data/<config.dataDir>/. */
function createCatalogueStore(config) {
  let state = null;

  function ensureLoaded() {
    // Most catalogues look at the folder again while it is empty; a few keep the first result.
    if (!state || (config.rereadWhenEmpty && !state.releases.length)) state = readDisk(config);
    return state;
  }

  return {
    config,
    get releases() { return ensureLoaded().releases; },
    get latestRelease() { return ensureLoaded().latestRelease; },
    getRelease(id) {
      const s = ensureLoaded();
      if (config.latestAlias) {
        if (!id || id === 'latest') return s.releasesMap.get(s.latestRelease) || null;
        return s.releasesMap.get(String(id)) || null;
      }
      return s.releasesMap.get(id || s.latestRelease) || null;
    },
    buildCsv(rows) {
      return config.shape.csv(rows);
    },
  };
}

/** The /v1/<key>/ routes: releases, metadata, controls, controls/:id and export.csv. */
function createCatalogueRouter(store) {
  const { config } = store;
  const r = config.routes;
  const router = express.Router();

  function resolve(req, res) {
    if (!store.latestRelease) {
      res.status(404).json({ error: r.noData });
      return null;
    }
    const rel = store.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `${r.releaseLabel} release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: store.latestRelease, count: store.releases.length, releases: store.releases });
  });

  router.get(`/${config.shape.metadataRoute}`, (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const body = { release: rel.metadata.release };
    for (const key of config.shape.metadataKeys) body[key] = rel.metadata[key];
    res.json(body);
  });

  router.get('/controls', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json(rel.searchControls(req.query, r.listMax));
  });

  router.get('/controls/:id', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const ctrl = rel.findById(req.params.id);
    if (!ctrl) return res.status(404).json({ error: `${r.itemLabel} ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: r.exportMax, offset: 0 }), r.exportMax);
    const csv = store.buildCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${r.csvPrefix}-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createCatalogueStore, createCatalogueRouter };
