const fs = require('fs');
const path = require('path');
const { loadStore } = require('./ismStore');
const { loadPspfStore } = require('./pspfStore');
const { loadNistStore } = require('./nistStore');
const { loadE8Store } = require('./e8Store');
const { loadDispStore } = require('./dispStore');
const { loadFipsStore } = require('./fipsStore');
const { loadAescsfStore } = require('./aescsfStore');
const { loadNatoStore } = require('./natoStore');
const { loadMitreStore } = require('./mitreStore');
const { loadIrapStore } = require('./irapStore');
const { loadSoc2Store } = require('./soc2Store');
const { loadCps234Store } = require('./cps234Store');
const { loadIsoStore } = require('./isoStore');
const { loadZtaStore } = require('./ztaStore');
const { loadAsvsStore } = require('./asvsStore');
const { loadFrameworkItems } = require('./soaFrameworkHelper');

const DATA_DIR = path.resolve(__dirname, 'data');
const CACHE_DIR = path.join(DATA_DIR, '.cache');
const SEARCH_INDEX_PATH = path.join(CACHE_DIR, 'search-index.json');
const INDEX_VERSION = 3;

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
  { key: 'IRAP', label: 'IRAP', kind: 'Framework', tab: 'irap', release: null, sourceFramework: 'IRAP', addedOrder: 11, defaultAddedAt: '2026-12-10 00:00:00' },
  { key: 'SOC2', label: 'SOC 2', kind: 'Standard', tab: 'soc2', release: null, sourceFramework: 'SOC2', addedOrder: 12, defaultAddedAt: '2026-12-10 01:00:00' },
  { key: 'CPS234', label: 'APRA CPS 234', kind: 'Standard', tab: 'cps234', release: null, sourceFramework: 'CPS234', addedOrder: 13, defaultAddedAt: '2026-12-10 02:30:00' },
  { key: 'ISO', label: 'ISO 27001 / 27002', kind: 'Standard', tab: 'iso', release: null, sourceFramework: 'ISO', addedOrder: 14, defaultAddedAt: '2026-12-10 12:00:00' },
  { key: 'ZTA', label: 'NIST 800-207 (ZTA)', kind: 'Standard', tab: 'zta', release: null, sourceFramework: 'ZTA', addedOrder: 15, defaultAddedAt: '2026-12-11 01:05:00' },
  { key: 'ASVS', label: 'OWASP ASVS 5.0', kind: 'Standard', tab: 'asvs', release: null, sourceFramework: 'ASVS', addedOrder: 16, defaultAddedAt: '2026-12-12 12:30:00' },
];

function computeDataFingerprint() {
  if (!fs.existsSync(DATA_DIR)) return '';
  const parts = [];
  const entries = fs.readdirSync(DATA_DIR, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));

  for (const ent of entries) {
    if (ent.name === '.cache' || ent.name.includes(':Zone.Identifier')) continue;
    const full = path.join(DATA_DIR, ent.name);
    if (!full.startsWith(DATA_DIR + path.sep)) continue;

    if (ent.isFile() && ent.name.toLowerCase().endsWith('.json')) {
      const st = fs.statSync(full);
      parts.push(`${ent.name}|${st.size}|${Math.trunc(st.mtimeMs)}`);
    } else if (ent.isDirectory()) {
      const subFiles = fs
        .readdirSync(full)
        .filter((f) => /\.(json|js)$/i.test(f) && !f.includes(':Zone.Identifier'))
        .sort();
      for (const f of subFiles) {
        const subFull = path.join(full, f);
        if (!subFull.startsWith(full + path.sep)) continue;
        const st = fs.statSync(subFull);
        parts.push(`${ent.name}/${f}|${st.size}|${Math.trunc(st.mtimeMs)}`);
      }
    }
  }
  return parts.join(';');
}

function clipText(val, maxLen) {
  const s = String(val || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen).trimEnd() + '...';
}

function loadStoreForFramework(fw) {
  if (fw === 'ISM') return { store: loadStore({ cacheMax: 1 }) };
  if (fw === 'PSPF') return { pspfStore: loadPspfStore() };
  if (fw === 'NIST') return { nistStore: loadNistStore({ cacheMax: 1 }) };
  if (fw === 'E8') return { e8Store: loadE8Store() };
  if (fw === 'DISP') return { dispStore: loadDispStore() };
  if (fw === 'FIPS') return { fipsStore: loadFipsStore() };
  if (fw === 'AESCSF') return { aescsfStore: loadAescsfStore() };
  if (fw === 'NATO') return { natoStore: loadNatoStore() };
  if (fw === 'MITRE') return { mitreStore: loadMitreStore() };
  if (fw === 'IRAP') return { irapStore: loadIrapStore() };
  if (fw === 'SOC2') return { soc2Store: loadSoc2Store() };
  if (fw === 'CPS234') return { cps234Store: loadCps234Store() };
  if (fw === 'ISO') return { isoStore: loadIsoStore() };
  if (fw === 'ZTA') return { ztaStore: loadZtaStore() };
  if (fw === 'ASVS') return { asvsStore: loadAsvsStore() };
  return {};
}

function hydrateEntryFields(rawEntry) {
  const idLower = String(rawEntry.id || '').toLowerCase();
  const titleLower = String(rawEntry.title || '').toLowerCase();
  const metaLower = [rawEntry.guideline, rawEntry.section, rawEntry.topic, rawEntry.frameworkLabel]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return Object.assign({}, rawEntry, {
    _idLower: idLower,
    _titleLower: titleLower,
    _metaLower: metaLower,
  });
}

function buildCompactSearchIndex(fingerprint) {
  const entries = [];
  const counts = {};
  for (const def of FRAMEWORK_DEFS) counts[def.key] = 0;

  // Build framework by framework so heavy ISM/NIST parsed graphs are dropped right after extraction
  const storeCache = {};
  for (const def of FRAMEWORK_DEFS) {
    const fw = def.sourceFramework;
    if (!storeCache[fw]) {
      storeCache[fw] = loadStoreForFramework(fw);
    }
    const s = storeCache[fw];
    const loaded = loadFrameworkItems(
      fw,
      def.release,
      s.store,
      s.pspfStore,
      s.nistStore,
      s.e8Store,
      s.dispStore,
      s.fipsStore,
      s.aescsfStore,
      s.natoStore,
      s.mitreStore,
      s.irapStore,
      s.soc2Store,
      s.cps234Store,
      s.isoStore,
      s.ztaStore,
      s.asvsStore
    );
    if (!loaded || loaded.error || !Array.isArray(loaded.items)) continue;

    let rawMap = null;
    if (fw === 'E8' && s.e8Store && s.e8Store.getRelease) {
      const rel = s.e8Store.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'AESCSF' && s.aescsfStore && s.aescsfStore.getRelease) {
      const rel = s.aescsfStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'FIPS' && s.fipsStore && s.fipsStore.getRelease) {
      const rel = s.fipsStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'NATO' && s.natoStore && s.natoStore.getRelease) {
      const rel = s.natoStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'MITRE' && s.mitreStore && s.mitreStore.getRelease) {
      const rel = s.mitreStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'IRAP' && s.irapStore && s.irapStore.getRelease) {
      const rel = s.irapStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'SOC2' && s.soc2Store && s.soc2Store.getRelease) {
      const rel = s.soc2Store.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'CPS234' && s.cps234Store && s.cps234Store.getRelease) {
      const rel = s.cps234Store.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'ISO' && s.isoStore && s.isoStore.getRelease) {
      const rel = s.isoStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'ZTA' && s.ztaStore && s.ztaStore.getRelease) {
      const rel = s.ztaStore.getRelease(def.release);
      if (rel && rel.byId) rawMap = rel.byId;
    } else if (fw === 'ASVS' && s.asvsStore && s.asvsStore.getRelease) {
      const rel = s.asvsStore.getRelease(def.release);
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

      counts[def.key] = (counts[def.key] || 0) + 1;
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
        description: clipText(item.description, 360),
        guidance: clipText(guidance, 220),
        _hay: `${idLower} ${titleLower} ${metaLower} ${descLower}`,
      });
    }

    // Release temporary heavy stores once all defs sharing this sourceFramework are processed
    if (fw === 'ISM' || fw === 'NIST') {
      delete storeCache[fw];
    }
  }

  const payload = {
    version: INDEX_VERSION,
    fingerprint,
    totalControls: entries.length,
    counts,
    entries,
  };

  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(SEARCH_INDEX_PATH, JSON.stringify(payload));
  } catch (err) {
    console.warn('[searchIndexBuilder] Could not write search index cache:', err.message);
  }

  return {
    version: INDEX_VERSION,
    fingerprint,
    totalControls: entries.length,
    counts,
    entries: entries.map(hydrateEntryFields),
  };
}

function getOrBuildSearchIndex(options) {
  const opts = options || {};
  const fingerprint = computeDataFingerprint();

  if (!opts.forceRebuild && fs.existsSync(SEARCH_INDEX_PATH)) {
    try {
      const cached = JSON.parse(fs.readFileSync(SEARCH_INDEX_PATH, 'utf8'));
      if (
        cached &&
        cached.version === INDEX_VERSION &&
        cached.fingerprint === fingerprint &&
        Array.isArray(cached.entries)
      ) {
        return {
          version: cached.version,
          fingerprint: cached.fingerprint,
          totalControls: cached.totalControls || cached.entries.length,
          counts: cached.counts || {},
          entries: cached.entries.map(hydrateEntryFields),
        };
      }
    } catch (_e) {
      // Rebuild below if unreadable
    }
  }

  return buildCompactSearchIndex(fingerprint);
}

if (require.main === module) {
  const force = process.argv.includes('--force');
  const start = Date.now();
  const idx = getOrBuildSearchIndex({ forceRebuild: force });
  console.log(
    `[searchIndexBuilder] Ready: ${idx.totalControls} controls across ${Object.keys(idx.counts).length} catalogs in ${Date.now() - start}ms`
  );
}

module.exports = {
  FRAMEWORK_DEFS,
  SEARCH_INDEX_PATH,
  getOrBuildSearchIndex,
  computeDataFingerprint,
};
