// The catalogues served by the shared store and router in frameworks/catalogue.js.
// To add one: put its JSON in data/<key>/, copy a config file here, and add it below.
// (PSPF, E8, NIST, ISM and DISP have their own stores and routes: their data and
// routes are shaped differently.)

const { createCatalogueStore, createCatalogueRouter } = require('./catalogue');

const CONFIGS = {
  fips: require('./fips'),
  aescsf: require('./aescsf'),
  nato: require('./nato'),
  mitre: require('./mitre'),
  irap: require('./irap'),
  soc2: require('./soc2'),
  cps234: require('./cps234'),
  iso: require('./iso'),
  zta: require('./zta'),
  asvs: require('./asvs'),
  cis: require('./cis'),
};

const FRAMEWORK_KEYS = Object.keys(CONFIGS);

function loadFrameworkStore(key) {
  const config = CONFIGS[key];
  if (!config) throw new Error(`Unknown framework catalogue '${key}'`);
  return createCatalogueStore(config);
}

/** Every catalogue store, keyed by the names app.js passes around (fipsStore, aescsfStore, ...). */
function loadFrameworkStores() {
  const stores = {};
  for (const key of FRAMEWORK_KEYS) stores[`${key}Store`] = loadFrameworkStore(key);
  return stores;
}

module.exports = { FRAMEWORK_KEYS, CONFIGS, loadFrameworkStore, loadFrameworkStores, createFrameworkRouter: createCatalogueRouter };
