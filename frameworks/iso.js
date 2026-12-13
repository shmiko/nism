// ISO/IEC 27001:2022 clauses and 27002:2022 controls.
const { standards } = require('./shapes');

module.exports = {
  key: 'iso',
  dataDir: 'iso',
  defaultTitle: 'ISO/IEC 27001:2022 & ISO/IEC 27002:2022 — ISMS & Controls',
  shape: standards({ defaultLevels: ['ISO/IEC 27001:2022'], groupHeader: 'Standard', levelsHeader: 'Attributes' }),
  // A.5.1 is also found as 5.1 and A5.1; ISO-4.1 as 4.1.
  aliases: (id) => {
    if (id.startsWith('A.')) return [id.replace('A.', ''), id.replace('A.', 'A')];
    if (id.startsWith('ISO-')) return [id.replace('ISO-', '')];
    return [];
  },
  // Largest page searchControls returns when the caller gives no cap.
  defaultMaxLimit: 200,
  rereadWhenEmpty: true,
  latestAlias: false,
  routes: {
    noData: 'No ISO 27001 / ISO 27002 dataset JSON files loaded in data/iso/',
    releaseLabel: 'ISO',
    itemLabel: 'ISO 27001/27002 control',
    listMax: 200,
    exportMax: 5000,
    csvPrefix: 'iso-27001-27002',
  },
};
