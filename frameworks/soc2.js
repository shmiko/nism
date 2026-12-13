// AICPA SOC 2 Trust Services Criteria.
const { standards } = require('./shapes');

module.exports = {
  key: 'soc2',
  dataDir: 'soc2',
  defaultTitle: 'AICPA SOC 2 — Trust Services Criteria (TSC)',
  shape: standards({ defaultLevels: ['Security (Common Criteria)'], groupHeader: 'Series', levelsHeader: 'TrustServicesCategories' }),
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 200,
  rereadWhenEmpty: true,
  latestAlias: false,
  routes: {
    noData: 'No SOC 2 dataset JSON files loaded in data/soc2/',
    releaseLabel: 'SOC 2',
    itemLabel: 'SOC 2 criterion',
    listMax: 200,
    exportMax: 5000,
    csvPrefix: 'soc2',
  },
};
