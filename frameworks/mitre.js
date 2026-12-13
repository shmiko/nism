// MITRE ATT&CK Enterprise.
const { standards } = require('./shapes');

module.exports = {
  key: 'mitre',
  dataDir: 'mitre',
  defaultTitle: 'MITRE ATT&CK Enterprise Framework',
  shape: standards({ defaultLevels: ['Enterprise'], groupHeader: 'Tactic', levelsHeader: 'Levels' }),
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 2000,
  rereadWhenEmpty: false,
  latestAlias: true,
  routes: {
    noData: 'No MITRE dataset JSON files loaded in data/mitre/',
    releaseLabel: 'MITRE',
    itemLabel: 'MITRE control',
    listMax: 2000,
    exportMax: 2000,
    csvPrefix: 'mitre-attack',
  },
};
