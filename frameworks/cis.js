// CIS Critical Security Controls v8 (18 Controls, 153 Safeguards across IG1-IG3).
// Safeguards can be found as 1.1, CIS-1.1, CIS1.1 or CIS-01.1.
const { standards } = require('./shapes');

module.exports = {
  key: 'cis',
  dataDir: 'cis',
  defaultTitle: 'CIS Critical Security Controls v8',
  shape: standards({
    defaultLevels: ['IG1', 'IG2', 'IG3'],
    groupHeader: 'Control',
    levelsHeader: 'Implementation Groups',
    primaryLevel: true,
    sortLevels: true,
  }),
  normaliseId: (rawId) => {
    const clean = String(rawId || '').trim().toUpperCase().replace(/^CIS[-\s]*(?:V8[-\s]*)?/i, '');
    return clean.replace(/^0+(\d+\.)/, '$1');
  },
  aliases: (id) => {
    const out = [`CIS-${id}`];
    const m = /^(\d)\.(\d+)$/.exec(id);
    if (m) out.push(`CIS-0${m[1]}.${m[2]}`, `0${m[1]}.${m[2]}`);
    return out;
  },
  extraMetadata: (raw) => ({ source: raw.source || null }),
  defaultMaxLimit: 200,
  rereadWhenEmpty: true,
  latestAlias: true,
  routes: {
    noData: 'No CIS Controls dataset JSON files loaded in data/cis/',
    releaseLabel: 'CIS Controls',
    itemLabel: 'CIS Control Safeguard',
    listMax: 500,
    exportMax: 5000,
    csvPrefix: 'cis-controls',
  },
};
