const fs = require('fs');
const path = require('path');

const ISO_DIR = path.join(__dirname, 'data', 'iso');

function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  return '"' + String(val).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
}

function buildIsoCsv(rows) {
  const headers = ['ID', 'Standard', 'Category', 'Section', 'Attributes', 'Title', 'Description', 'Guidance', 'References'];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push([
      csvEscape(r.id),
      csvEscape(r.standard),
      csvEscape(r.category),
      csvEscape(r.section),
      csvEscape((r.levels || []).join('; ')),
      csvEscape(r.title),
      csvEscape(r.description),
      csvEscape(r.guidance),
      csvEscape(r.references),
    ].join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function normalizeIsoId(rawId) {
  const clean = String(rawId || '').trim().toUpperCase();
  if (!clean) return '';
  // Support both A.5.1, A5.1, 5.1, ISO-4.1, 4.1
  return clean;
}

function loadSingleIsoFile(filePath, filename) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const releaseId = String(raw.release || filename.replace(/\.json$/i, '')).trim();
  const standardsList = Array.isArray(raw.standards) ? raw.standards : [];

  const controls = [];
  const byId = new Map();
  const searchIndex = new Map();
  const standardCounts = new Map();
  const categoryCounts = new Map();
  const levelSet = new Set();

  for (const s of standardsList) {
    const stdCode = String(s.code || '').trim();
    const stdName = String(s.name || stdCode).trim();
    const stdSummary = String(s.summary || '').trim();

    if (!standardCounts.has(stdCode)) {
      standardCounts.set(stdCode, { code: stdCode, name: stdName, summary: stdSummary, count: 0 });
    }

    for (const r of s.requirements || []) {
      const levels = Array.isArray(r.levels) && r.levels.length ? r.levels.map((l) => String(l).trim()) : ['ISO/IEC 27001:2022'];
      const item = {
        id: String(r.id || '').trim().toUpperCase(),
        standard: stdCode,
        standardName: stdName,
        category: String(r.category || 'General').trim(),
        section: String(r.section || '').trim(),
        title: String(r.title || '').trim(),
        levels,
        description: String(r.description || '').trim(),
        guidance: r.guidance ? String(r.guidance).trim() : null,
        references: r.references ? String(r.references).trim() : null,
      };
      if (!item.id) continue;

      controls.push(item);
      byId.set(item.id, item);
      // Also register alternate aliases (e.g. without 'A.' or 'ISO-')
      if (item.id.startsWith('A.')) {
        byId.set(item.id.replace('A.', ''), item);
        byId.set(item.id.replace('A.', 'A'), item);
      } else if (item.id.startsWith('ISO-')) {
        byId.set(item.id.replace('ISO-', ''), item);
      }

      standardCounts.get(stdCode).count += 1;

      if (!categoryCounts.has(item.category)) {
        categoryCounts.set(item.category, { category: item.category, standard: stdCode, count: 0 });
      }
      categoryCounts.get(item.category).count += 1;

      for (const lvl of item.levels) levelSet.add(lvl);

      searchIndex.set(
        item.id,
        [item.id, item.standard, item.standardName, item.category, item.section, item.title, item.description, item.guidance, item.references]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
      );
    }
  }

  const metadata = {
    release: releaseId,
    title: raw.title || 'ISO/IEC 27001:2022 & ISO/IEC 27002:2022 — ISMS & Controls',
    filename,
    totalControls: controls.length,
    standards: Array.from(standardCounts.values()),
    categories: Array.from(categoryCounts.values()),
    levels: Array.from(levelSet),
  };

  function findById(rawId) {
    const key = normalizeIsoId(rawId);
    return byId.get(key) || null;
  }

  function searchControls(filters, maxLimit) {
    const opts = filters || {};
    const q = (opts.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const standard = (opts.standard || '').trim().toUpperCase();
    const category = (opts.category || '').trim().toLowerCase();
    const level = (opts.level || '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(maxLimit || 200, parseInt(opts.limit, 10) || 50));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);

    const matched = controls.filter((c) => {
      if (standard && c.standard.toUpperCase() !== standard) return false;
      if (category && c.category.toLowerCase().indexOf(category) === -1) return false;
      if (level && !c.levels.some((l) => l.toLowerCase() === level)) return false;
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

function readIsoDisk() {
  if (!fs.existsSync(ISO_DIR)) {
    return { releases: [], latestRelease: null, releasesMap: new Map() };
  }

  const files = fs.readdirSync(ISO_DIR).filter((f) => f.toLowerCase().endsWith('.json') && !f.includes(':Zone.Identifier')).sort();
  if (!files.length) {
    return { releases: [], latestRelease: null, releasesMap: new Map() };
  }

  const loaded = files.map((f) => loadSingleIsoFile(path.join(ISO_DIR, f), f));
  loaded.sort((a, b) => String(b.metadata.release).localeCompare(String(a.metadata.release)));

  const releasesMap = new Map();
  for (const rel of loaded) releasesMap.set(rel.metadata.release, rel);
  const releasesList = loaded.map((r) => r.metadata);
  const latestRelease = releasesList.length ? releasesList[0].release : null;

  return { releases: releasesList, latestRelease, releasesMap };
}

function loadIsoStore() {
  let state = null;

  function ensureLoaded() {
    if (!state || !state.releases.length) {
      state = readIsoDisk();
    }
    return state;
  }

  return {
    get releases() { return ensureLoaded().releases; },
    get latestRelease() { return ensureLoaded().latestRelease; },
    getRelease: (id) => {
      const s = ensureLoaded();
      return s.releasesMap.get(id || s.latestRelease) || null;
    },
    buildIsoCsv,
  };
}

module.exports = { loadIsoStore };
