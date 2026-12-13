// NIST SP 800-207 Zero Trust Architecture.
const { standards } = require('./shapes');

module.exports = {
  key: 'zta',
  dataDir: 'zta',
  defaultTitle: 'NIST SP 800-207 — Zero Trust Architecture (ZTA)',
  shape: standards({ defaultLevels: ['Zero Trust Architecture'], groupHeader: 'Standard', levelsHeader: 'FocusAreas' }),
  // ZTA-T1 is also found as T1.
  aliases: (id) => (id.startsWith('ZTA-') ? [id.replace('ZTA-', '')] : []),
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 200,
  rereadWhenEmpty: true,
  latestAlias: false,
  routes: {
    noData: 'No NIST SP 800-207 (ZTA) dataset JSON files loaded in data/zta/',
    releaseLabel: 'ZTA',
    itemLabel: 'NIST SP 800-207 item',
    listMax: 200,
    exportMax: 5000,
    csvPrefix: 'nist-800-207-zta',
  },
};
