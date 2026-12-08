const fs = require('fs');
const path = require('path');

const E8_FILE = path.join(__dirname, 'data', 'e8', 'e8_requirements.json');

function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  return '"' + String(val).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
}

function buildE8Csv(rows) {
  const headers = ['ID', 'StrategyID', 'StrategyName', 'MaturityLevel', 'Title', 'Description', 'Guidance', 'References'];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push([
      csvEscape(r.id),
      csvEscape(r.strategyId),
      csvEscape(r.strategyName),
      csvEscape(r.level),
      csvEscape(r.title),
      csvEscape(r.description),
      csvEscape(r.guidance),
      csvEscape(r.references),
    ].join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function loadE8Store() {
  if (!fs.existsSync(E8_FILE)) {
    return {
      metadata: { total: 0, totalControls: 0, strategies: [] },
      releases: [],
      latestRelease: null,
      strategies: [],
      requirements: [],
      byId: new Map(),
      getRelease: () => null,
      findById: () => null,
      search: () => [],
      searchControls: () => ({ release: null, total: 0, limit: 50, offset: 0, count: 0, results: [] }),
      buildE8Csv,
    };
  }

  const raw = JSON.parse(fs.readFileSync(E8_FILE, 'utf8'));
  const strategies = raw.strategies || [];
  const requirements = [];
  const byId = new Map();
  const searchIndex = new Map();
  const strategyMeta = [];

  for (const s of strategies) {
    const reqs = s.requirements || [];
    strategyMeta.push({
      id: s.id,
      name: s.name,
      summary: s.summary || '',
      count: reqs.length,
    });
    for (const r of reqs) {
      const item = {
        id: r.id.toUpperCase(),
        strategyId: s.id,
        strategyName: s.name,
        level: r.level, // ML1, ML2, ML3
        title: `${s.name} (${r.level})`,
        description: r.text,
        guidance: r.guidance ? String(r.guidance).trim() : null,
        references: r.references ? String(r.references).trim() : null,
      };
      requirements.push(item);
      byId.set(item.id, item);
      searchIndex.set(
        item.id,
        [item.id, item.strategyId, item.strategyName, item.level, item.title, item.description, item.guidance, item.references]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
      );
    }
  }

  const releaseId = String(raw.release || '2024').trim();
  const metadata = {
    release: releaseId,
    title: raw.title || 'ASD Essential Eight Maturity Model',
    filename: 'e8_requirements.json',
    totalStrategies: strategies.length,
    totalRequirements: requirements.length,
    totalControls: requirements.length,
    strategies: strategyMeta,
    levels: ['ML1', 'ML2', 'ML3'],
  };

  function findById(rawId) {
    return byId.get(String(rawId || '').trim().toUpperCase()) || null;
  }

  function search(filters) {
    const opts = filters || {};
    const strat = (opts.strategy || '').trim().toUpperCase();
    const lvl = (opts.level || '').trim().toUpperCase();
    const q = (opts.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];

    return requirements.filter((r) => {
      if (strat && r.strategyId.toUpperCase() !== strat && r.strategyName.toUpperCase().indexOf(strat) === -1) return false;
      if (lvl && r.level.toUpperCase() !== lvl) return false;
      if (terms.length) {
        const hay = searchIndex.get(r.id) || '';
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });
  }

  function searchControls(filters, maxLimit) {
    const opts = filters || {};
    const matched = search(opts);
    const limit = Math.max(1, Math.min(maxLimit || 2000, parseInt(opts.limit, 10) || 50));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);
    return {
      release: releaseId,
      total: matched.length,
      limit,
      offset,
      count: Math.min(limit, Math.max(0, matched.length - offset)),
      results: matched.slice(offset, offset + limit),
    };
  }

  const releaseObj = { metadata, strategies, requirements, controls: requirements, byId, findById, search, searchControls };

  return {
    metadata,
    releases: [metadata],
    latestRelease: releaseId,
    getRelease: (id) => (!id || String(id).trim() === releaseId ? releaseObj : null),
    strategies,
    requirements,
    byId,
    findById,
    search,
    searchControls,
    buildE8Csv,
  };
}

module.exports = { loadE8Store };