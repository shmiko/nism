const fs = require('fs');
const path = require('path');

const E8_DIR = path.join(__dirname, 'data', 'e8');

function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  return '"' + String(val).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
}

function buildE8Csv(rows, frameworkType) {
  const isEssentials = frameworkType === 'ASD_ESSENTIALS' || (rows.length && rows[0].frameworkType === 'ASD_ESSENTIALS');
  if (isEssentials) {
    const headers = ['ID', 'Chapter', 'Domain', 'DomainName', 'PriorityPhase', 'Function', 'Principle', 'Title', 'Description', 'Guidance', 'References'];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push([
        csvEscape(r.id),
        csvEscape(r.chapter),
        csvEscape(r.domain),
        csvEscape(r.domainName),
        csvEscape(r.phase),
        csvEscape(r.function),
        csvEscape(r.principle),
        csvEscape(r.title),
        csvEscape(r.description),
        csvEscape(r.guidance),
        csvEscape(r.references),
      ].join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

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

function loadSingleE8File(filePath, filename) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const releaseId = String(raw.release || filename.replace(/\.json$/i, '')).trim();
  const isEssentials = raw.frameworkType === 'ASD_ESSENTIALS' || Array.isArray(raw.domains);

  const requirements = [];
  const byId = new Map();
  const searchIndex = new Map();

  if (isEssentials) {
    const domainsList = Array.isArray(raw.domains) ? raw.domains : [];
    const chaptersList = Array.isArray(raw.chapters) ? raw.chapters : [];
    const domainMeta = [];
    const functionSet = new Set();
    const phaseSet = new Set();
    const chapterCounts = new Map();
    for (const ch of chaptersList) {
      chapterCounts.set(ch.id, { id: ch.id, name: ch.name, summary: ch.summary || '', count: 0 });
    }

    for (const d of domainsList) {
      const domCode = String(d.code || '').trim().toUpperCase();
      const domName = String(d.name || domCode).trim();
      const domPhase = String(d.phase || 'Continuous').trim();
      const reqs = Array.isArray(d.requirements) ? d.requirements : [];

      domainMeta.push({
        id: domCode,
        code: domCode,
        name: domName,
        phase: domPhase,
        summary: String(d.summary || '').trim(),
        count: reqs.length,
      });

      for (const r of reqs) {
        const chapter = String(r.chapter || 'Enterprise IT').trim();
        const func = String(r.function || 'Protect').trim();
        const phase = String(r.phase || domPhase).trim();
        const item = {
          id: String(r.id || '').trim().toUpperCase(),
          frameworkType: 'ASD_ESSENTIALS',
          chapter,
          domain: domCode,
          domainName: domName,
          phase,
          function: func,
          principle: String(r.principle || '').trim(),
          strategyId: domCode,
          strategyName: domName,
          level: phase,
          title: String(r.title || '').trim(),
          description: String(r.description || '').trim(),
          guidance: r.guidance ? String(r.guidance).trim() : null,
          references: r.references ? String(r.references).trim() : null,
        };
        if (!item.id) continue;

        requirements.push(item);
        byId.set(item.id, item);
        functionSet.add(func);
        phaseSet.add(phase);
        if (!chapterCounts.has(chapter)) {
          chapterCounts.set(chapter, { id: chapter, name: chapter, summary: '', count: 0 });
        }
        chapterCounts.get(chapter).count += 1;

        searchIndex.set(
          item.id,
          [item.id, item.chapter, item.domain, item.domainName, item.phase, item.function, item.principle, item.title, item.description, item.guidance, item.references]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
        );
      }
    }

    const metadata = {
      release: releaseId,
      title: raw.title || 'ASD Essentials Framework (Oct 2026)',
      frameworkType: 'ASD_ESSENTIALS',
      filename,
      totalDomains: domainMeta.length,
      totalStrategies: domainMeta.length,
      totalRequirements: requirements.length,
      totalControls: requirements.length,
      chapters: Array.from(chapterCounts.values()),
      domains: domainMeta,
      strategies: domainMeta,
      functions: Array.from(functionSet),
      phases: ['Continuous', 'Phase 1', 'Phase 2', 'Phase 3'].filter((p) => phaseSet.has(p)),
      levels: ['Continuous', 'Phase 1', 'Phase 2', 'Phase 3'].filter((p) => phaseSet.has(p)),
    };

    function findById(rawId) {
      return byId.get(String(rawId || '').trim().toUpperCase()) || null;
    }

    function search(filters) {
      const opts = filters || {};
      const chapter = (opts.chapter || '').trim().toLowerCase();
      const domain = (opts.domain || opts.strategy || '').trim().toUpperCase();
      const func = (opts.func || opts.function || '').trim().toLowerCase();
      const phase = (opts.phase || opts.level || '').trim().toLowerCase();
      const q = (opts.q || '').trim().toLowerCase();
      const terms = q ? q.split(/\s+/).filter(Boolean) : [];

      return requirements.filter((r) => {
        if (chapter && r.chapter.toLowerCase() !== chapter) return false;
        if (domain && r.domain.toUpperCase() !== domain && r.domainName.toUpperCase().indexOf(domain) === -1) return false;
        if (func && r.function.toLowerCase() !== func) return false;
        if (phase && r.phase.toLowerCase() !== phase) return false;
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
        frameworkType: 'ASD_ESSENTIALS',
        total: matched.length,
        limit,
        offset,
        count: Math.min(limit, Math.max(0, matched.length - offset)),
        results: matched.slice(offset, offset + limit),
      };
    }

    return { metadata, domains: domainsList, strategies: domainMeta, requirements, controls: requirements, byId, findById, search, searchControls };
  }

  // Legacy ASD Essential Eight schema (strategies[])
  const strategies = raw.strategies || [];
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
        frameworkType: 'E8',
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

  const metadata = {
    release: releaseId,
    title: raw.title || 'ASD Essential Eight Maturity Model',
    frameworkType: 'E8',
    filename,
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
      frameworkType: 'E8',
      total: matched.length,
      limit,
      offset,
      count: Math.min(limit, Math.max(0, matched.length - offset)),
      results: matched.slice(offset, offset + limit),
    };
  }

  return { metadata, strategies, requirements, controls: requirements, byId, findById, search, searchControls };
}

function readE8Disk() {
  if (!fs.existsSync(E8_DIR)) {
    return {
      metadata: { total: 0, totalControls: 0, strategies: [] },
      releases: [],
      latestRelease: null,
      strategies: [],
      requirements: [],
      allRequirements: [],
      byId: new Map(),
      getRelease: () => null,
      findById: () => null,
      search: () => [],
      searchControls: () => ({ release: null, total: 0, limit: 50, offset: 0, count: 0, results: [] }),
      buildE8Csv,
    };
  }

  const files = fs.readdirSync(E8_DIR).filter((f) => f.toLowerCase().endsWith('.json') && !f.includes(':Zone.Identifier')).sort();
  if (!files.length) {
    return {
      metadata: { total: 0, totalControls: 0, strategies: [] },
      releases: [],
      latestRelease: null,
      strategies: [],
      requirements: [],
      allRequirements: [],
      byId: new Map(),
      getRelease: () => null,
      findById: () => null,
      search: () => [],
      searchControls: () => ({ release: null, total: 0, limit: 50, offset: 0, count: 0, results: [] }),
      buildE8Csv,
    };
  }

  const loaded = files.map((f) => loadSingleE8File(path.join(E8_DIR, f), f));
  // Sort newest release first (2026-essentials before 2024)
  loaded.sort((a, b) => String(b.metadata.release).localeCompare(String(a.metadata.release)));

  const releasesMap = new Map();
  const combinedById = new Map();
  const combinedRequirements = [];
  for (const rel of loaded) {
    releasesMap.set(rel.metadata.release, rel);
    for (const r of rel.requirements) {
      combinedRequirements.push(r);
      combinedById.set(r.id, r);
    }
  }

  const releasesList = loaded.map((r) => r.metadata);
  const latestRelease = releasesList.length ? releasesList[0].release : null;
  const legacyE8 = releasesMap.get('2024') || loaded[loaded.length - 1];

  return {
    metadata: legacyE8.metadata,
    releases: releasesList,
    latestRelease,
    getRelease: (id) => releasesMap.get(id || latestRelease) || null,
    strategies: legacyE8.strategies,
    requirements: legacyE8.requirements,
    allRequirements: combinedRequirements,
    byId: combinedById,
    findById: (rawId) => combinedById.get(String(rawId || '').trim().toUpperCase()) || null,
    search: (filters) => {
      const opts = filters || {};
      const rel = opts.release ? releasesMap.get(opts.release) : legacyE8;
      return rel ? rel.search(opts) : [];
    },
    searchControls: (filters, maxLimit) => {
      const opts = filters || {};
      const rel = releasesMap.get(opts.release || latestRelease);
      return rel ? rel.searchControls(opts, maxLimit) : { release: null, total: 0, limit: 50, offset: 0, count: 0, results: [] };
    },
    buildE8Csv,
  };
}

function loadE8Store() {
  let state = null;
  function ensureLoaded() {
    if (!state) state = readE8Disk();
    return state;
  }
  return {
    get metadata() { return ensureLoaded().metadata; },
    get releases() { return ensureLoaded().releases; },
    get latestRelease() { return ensureLoaded().latestRelease; },
    get strategies() { return ensureLoaded().strategies; },
    get requirements() { return ensureLoaded().requirements; },
    get allRequirements() { return ensureLoaded().allRequirements; },
    get byId() { return ensureLoaded().byId; },
    getRelease: (id) => ensureLoaded().getRelease(id),
    findById: (rawId) => ensureLoaded().findById(rawId),
    search: (filters) => ensureLoaded().search(filters),
    searchControls: (filters, maxLimit) => ensureLoaded().searchControls(filters, maxLimit),
    buildE8Csv,
  };
}

module.exports = { loadE8Store };