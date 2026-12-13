// AESCSF v2: domains, maturity indicator levels (MIL) and security profiles.
const { domains } = require('./shapes');

module.exports = {
  key: 'aescsf',
  dataDir: 'aescsf',
  defaultTitle: 'Australian Energy Sector Cyber Security Framework (AESCSF v2)',
  shape: domains(),
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 2000,
  rereadWhenEmpty: false,
  latestAlias: false,
  routes: {
    noData: 'No AESCSF dataset JSON files loaded in data/aescsf/',
    releaseLabel: 'AESCSF',
    itemLabel: 'AESCSF control',
    listMax: 2000,
    exportMax: 2000,
    csvPrefix: 'aescsf',
  },
};
