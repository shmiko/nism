// FIPS suite.
const { standards } = require('./shapes');

module.exports = {
  key: 'fips',
  dataDir: 'fips',
  defaultTitle: 'Federal Information Processing Standards (FIPS) Suite',
  shape: standards({ defaultLevels: ['All'], groupHeader: 'Standard', levelsHeader: 'Levels' }),
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 2000,
  rereadWhenEmpty: false,
  latestAlias: false,
  routes: {
    noData: 'No FIPS dataset JSON files loaded in data/fips/',
    releaseLabel: 'FIPS',
    itemLabel: 'FIPS control',
    listMax: 2000,
    exportMax: 2000,
    csvPrefix: 'fips',
  },
};
