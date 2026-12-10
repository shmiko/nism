const fs = require('fs');
const path = require('path');

const AESCSF_DIR = path.join(__dirname, 'data', 'aescsf');

function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  return '"' + String(val).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
}

function buildAescsfCsv(rows) {
  const headers = ['ID', 'Domain', 'DomainName', 'Type', 'Objective', 'MIL', 'SecurityProfiles', 'Title', 'Description', 'Guidance', 'References'];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push([
      csvEscape(r.id),
      csvEscape(r.domain),
      csvEscape(r.domainName),
      csvEscape(r.type),
      csvEscape(r.objective),
      csvEscape(r.mil),
      csvEscape((r.profiles || []).join('; ')),
      csvEscape(r.title),
      csvEscape(r.description),
      csvEscape(r.guidance),
      csvEscape(r.references),
    ].join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function loadSingleAescsfFile(filePath, filename) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const releaseId = String(raw.release || filename.replace(/\.json$/i, '')).trim();
  const domainsList = Array.isArray(raw.domains) ? raw.domains : [];

  const controls = [];
  const byId = new Map();
  const searchIndex = new Map();
  const domainCounts = new Map();
  const milSet = new Set();
  const profileSet = new Set();

  for (const d of domainsList) {
    const domCode = String(d.code || '').trim().toUpperCase();
    const domName = String(d.name || domCode).trim();
    const domSummary = String(d.summary || '').trim();

    if (!domainCounts.has(domCode)) {
      domainCounts.set(domCode, { code: domCode, name: domName, summary: domSummary, count: 0 });
    }

    for (const r of d.requirements || []) {
      const profiles = Array.isArray(r.profiles) && r.profiles.length ? r.profiles.map((p) => String(p).trim().toUpperCase()) : ['SP-1'];
      const mil = String(r.mil || 'MIL-1').trim().toUpperCase();
      const item = {
        id: String(r.id || '').trim().toUpperCase(),
        domain: domCode,
        domainName: domName,
        type: String(r.type || 'Practice').trim(),
        objective: String(r.objective || '').trim(),
        mil,
        profiles,
        title: String(r.title || '').trim(),
        description: String(r.description || '').trim(),
        guidance: r.guidance ? String(r.guidance).trim() : null,
        references: r.references ? String(r.references).trim() : null,
      };
      if (!item.id) continue;

      controls.push(item);
      byId.set(item.id, item);
      domainCounts.get(domCode).count += 1;
      milSet.add(item.mil);
      for (const p of item.profiles) profileSet.add(p);

      searchIndex.set(
        item.id,
        [item.id, item.domain, item.domainName, item.type, item.objective, item.mil, item.profiles.join(' '), item.title, item.description, item.guidance, item.references]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
      );
    }
  }

  const metadata = {
    release: releaseId,
    title: raw.title || 'Australian Energy Sector Cyber Security Framework (AESCSF v2)',
    filename,
    totalControls: controls.length,
    domains: Array.from(domainCounts.values()),
    mils: Array.from(milSet).sort(),
    profiles: Array.from(profileSet).sort(),
  };

  function findById(rawId) {
    return byId.get(String(rawId || '').trim().toUpperCase()) || null;
  }

  function searchControls(filters, maxLimit) {
    const opts = filters || {};
    const q = (opts.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const domain = (opts.domain || '').trim().toUpperCase();
    const mil = (opts.mil || '').trim().toUpperCase();
    const profile = (opts.profile || '').trim().toUpperCase();
    const type = (opts.type || '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(maxLimit || 2000, parseInt(opts.limit, 10) || 50));
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);

    const matched = controls.filter((c) => {
      if (domain && c.domain.toUpperCase() !== domain) return false;
      if (mil && c.mil.toUpperCase() !== mil) return false;
      if (profile && !c.profiles.some((p) => p.toUpperCase() === profile)) return false;
      if (type && c.type.toLowerCase() !== type) return false;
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

function readAescsfDisk() {
  if (!fs.existsSync(AESCSF_DIR)) {
    return { releases: [], latestRelease: null, releasesMap: new Map() };
  }

  const files = fs.readdirSync(AESCSF_DIR).filter((f) => f.toLowerCase().endsWith('.json') && !f.includes(':Zone.Identifier')).sort();
  if (!files.length) {
    return { releases: [], latestRelease: null, releasesMap: new Map() };
  }

  const loaded = files.map((f) => loadSingleAescsfFile(path.join(AESCSF_DIR, f), f));
  loaded.sort((a, b) => String(b.metadata.release).localeCompare(String(a.metadata.release)));

  const releasesMap = new Map();
  for (const rel of loaded) releasesMap.set(rel.metadata.release, rel);
  const releasesList = loaded.map((r) => r.metadata);
  const latestRelease = releasesList.length ? releasesList[0].release : null;

  return { releases: releasesList, latestRelease, releasesMap };
}

function loadAescsfStore() {
  let state = null;
  function ensureLoaded() {
    if (!state) state = readAescsfDisk();
    return state;
  }

  return {
    get releases() { return ensureLoaded().releases; },
    get latestRelease() { return ensureLoaded().latestRelease; },
    getRelease: (id) => {
      const s = ensureLoaded();
      return s.releasesMap.get(id || s.latestRelease) || null;
    },
    buildAescsfCsv,
  };
}

module.exports = { loadAescsfStore };
