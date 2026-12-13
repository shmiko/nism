// NATO cyber security, DCS, CDC and STANAG suite.
const { standards } = require('./shapes');

module.exports = {
  key: 'nato',
  dataDir: 'nato',
  defaultTitle: 'NATO Cybersecurity, DCS, CDC & STANAG Suite',
  shape: standards({ defaultLevels: ['All Classifications'], groupHeader: 'Standard', levelsHeader: 'Levels' }),
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 2000,
  rereadWhenEmpty: false,
  latestAlias: true,
  routes: {
    noData: 'No NATO dataset JSON files loaded in data/nato/',
    releaseLabel: 'NATO',
    itemLabel: 'NATO control',
    listMax: 2000,
    exportMax: 2000,
    csvPrefix: 'nato',
  },
};
