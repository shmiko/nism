// ASD IRAP assessment stages.
const { standards } = require('./shapes');

module.exports = {
  key: 'irap',
  dataDir: 'irap',
  defaultTitle: 'ASD Information Security Registered Assessors Program (IRAP)',
  shape: standards({ defaultLevels: ['All Classifications'], groupHeader: 'Stage', levelsHeader: 'Levels' }),
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 200,
  rereadWhenEmpty: true,
  latestAlias: false,
  routes: {
    noData: 'No IRAP dataset JSON files loaded in data/irap/',
    releaseLabel: 'IRAP',
    itemLabel: 'IRAP control',
    listMax: 200,
    exportMax: 5000,
    csvPrefix: 'irap',
  },
};
