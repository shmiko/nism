// OWASP ASVS 5.0. Requirements are found as V6.2.1, 6.2.1 and ASVS-V6.2.1.
const { standards } = require('./shapes');

module.exports = {
  key: 'asvs',
  dataDir: 'asvs',
  defaultTitle: 'OWASP Application Security Verification Standard (ASVS)',
  shape: standards({
    defaultLevels: ['L1', 'L2', 'L3'],
    groupHeader: 'Standard',
    levelsHeader: 'Levels',
    primaryLevel: true,
    sortLevels: true,
  }),
  // "ASVS-V1.1.1" and "ASVS 1.1.1" find V1.1.1.
  normaliseId: (rawId) => String(rawId || '').trim().toUpperCase().replace(/^ASVS[-\s]*/, ''),
  // Also found as "1.1.1".
  aliases: (id) => [id.replace(/^V/, '')],
  extraMetadata: (raw) => ({ source: raw.source || null }),
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 200,
  rereadWhenEmpty: true,
  latestAlias: false,
  routes: {
    noData: 'No OWASP ASVS dataset JSON files loaded in data/asvs/',
    releaseLabel: 'ASVS',
    itemLabel: 'OWASP ASVS requirement',
    listMax: 500,
    exportMax: 5000,
    csvPrefix: 'owasp-asvs',
  },
};
