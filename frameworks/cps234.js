// APRA CPS 234 and CPG 234.
const { standards } = require('./shapes');

module.exports = {
  key: 'cps234',
  dataDir: 'cps234',
  defaultTitle: 'APRA CPS 234 — Information Security (Prudential Standard & CPG 234)',
  shape: standards({ defaultLevels: ['All APRA-Regulated Entities'], groupHeader: 'Part', levelsHeader: 'ObligationScopes' }),
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 200,
  rereadWhenEmpty: true,
  latestAlias: false,
  routes: {
    noData: 'No APRA CPS 234 dataset JSON files loaded in data/cps234/',
    releaseLabel: 'APRA CPS 234',
    itemLabel: 'APRA CPS 234 paragraph',
    listMax: 200,
    exportMax: 5000,
    csvPrefix: 'apra-cps234',
  },
};
