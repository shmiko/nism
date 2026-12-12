const express = require('express');
const fs = require('fs');
const path = require('path');
const { loadStore } = require('./ismStore');
const { loadPspfStore } = require('./pspfStore');
const { loadNistStore } = require('./nistStore');
const { loadE8Store } = require('./e8Store');
const { loadDispStore } = require('./dispStore');
const { loadFipsStore } = require('./fipsStore');
const { loadAescsfStore } = require('./aescsfStore');
const { loadNatoStore } = require('./natoStore');
const { loadMitreStore } = require('./mitreStore');
const { loadIrapStore } = require('./irapStore');
const { loadSoc2Store } = require('./soc2Store');
const { loadCps234Store } = require('./cps234Store');
const { loadIsoStore } = require('./isoStore');
const { loadZtaStore } = require('./ztaStore');
const { loadAsvsStore } = require('./asvsStore');
const { glossaryStore } = require('./glossaryStore');
const { createGrcRouter } = require('./grcRoutes');
const { createAuthRouter } = require('./authRoutes');
const { createPspfRouter } = require('./pspfRoutes');
const { createNistRouter } = require('./nistRoutes');
const { createE8Router } = require('./e8Routes');
const { createFipsRouter } = require('./fipsRoutes');
const { createAescsfRouter } = require('./aescsfRoutes');
const { createNatoRouter } = require('./natoRoutes');
const { createMitreRouter } = require('./mitreRoutes');
const { createIrapRouter } = require('./irapRoutes');
const { createSoc2Router } = require('./soc2Routes');
const { createCps234Router } = require('./cps234Routes');
const { createIsoRouter } = require('./isoRoutes');
const { createZtaRouter } = require('./ztaRoutes');
const { createAsvsRouter } = require('./asvsRoutes');
const { createGlossaryRouter } = require('./glossaryRoutes');
const { createMappingRouter } = require('./mappingRoutes');
const { createRaidRouter } = require('./raidRoutes');
const { createDroneRouter } = require('./droneRoutes');
const { createOscalRouter } = require('./oscalRoutes');
const { createSearchRouter } = require('./searchRoutes');
const { securityHeaders, createCspReportHandler } = require('./security');
const { createUiAssetsMiddleware } = require('./uiAssets');

const app = express();
const api = express.Router();
const PORT = process.env.PORT || 3000;

// Load Data
const store = loadStore();
const pspfStore = loadPspfStore();
const nistStore = loadNistStore();
const e8Store = loadE8Store();
const dispStore = loadDispStore();
const fipsStore = loadFipsStore();
const aescsfStore = loadAescsfStore();
const natoStore = loadNatoStore();
const mitreStore = loadMitreStore();
const irapStore = loadIrapStore();
const soc2Store = loadSoc2Store();
const cps234Store = loadCps234Store();
const isoStore = loadIsoStore();
const ztaStore = loadZtaStore();
const asvsStore = loadAsvsStore();

app.use(express.json());
app.use(securityHeaders);
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Auth Routes
api.use('/v1/auth', createAuthRouter());

// GRC Assessment Routes
api.use('/v1', createGrcRouter(store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore));

// RAID ROUTES
api.use('/v1', createRaidRouter());

// Drone / UAS Fleet Compliance Routes
api.use('/v1/drone', createDroneRouter());

// Framework Specific Routes
api.use('/v1/pspf', createPspfRouter(pspfStore));
api.use('/v1/nist', createNistRouter(nistStore));
api.use('/v1/e8', createE8Router(e8Store));
api.get('/v1/e8/requirements', (req, res) => {
  const results = e8Store.search(req.query);
  res.json({ release: e8Store.metadata.release, count: results.length, results });
});
api.use('/v1/fips', createFipsRouter(fipsStore));
api.use('/v1/aescsf', createAescsfRouter(aescsfStore));
api.use('/v1/nato', createNatoRouter(natoStore));
api.use('/v1/mitre', createMitreRouter(mitreStore));
api.use('/v1/irap', createIrapRouter(irapStore));
api.use('/v1/soc2', createSoc2Router(soc2Store));
api.use('/v1/cps234', createCps234Router(cps234Store));
api.use('/v1/iso', createIsoRouter(isoStore));
api.use('/v1/zta', createZtaRouter(ztaStore));
api.use('/v1/asvs', createAsvsRouter(asvsStore));
// One router for both mounts, so its rate limiter is shared between them.
const glossaryRouter = createGlossaryRouter(glossaryStore, { store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore });
api.use('/v1/glossary', glossaryRouter);
api.use('/api/glossary', glossaryRouter);
api.get('/v1/disp/releases', (req, res) => res.json({ latest: dispStore.metadata.release, count: 1, releases: [dispStore.metadata] }));
api.get('/v1/disp/requirements', (req, res) => {
  const results = dispStore.search(req.query);
  res.json({ release: dispStore.metadata.release, count: results.length, results });
});
api.use('/v1/mappings', createMappingRouter(store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore));
api.use('/v1', createSearchRouter());

// ISM Generic Routes
// Commit SHA written by the deploy workflow; lets the pipeline confirm the new code is the code that is running.
const DEPLOYED_REVISION = (() => {
  try {
    return fs.readFileSync(path.join(__dirname, '.deploy', 'current'), 'utf8').trim() || null;
  } catch {
    return null;
  }
})();
api.post('/v1/csp-report', ...createCspReportHandler());
api.get('/v1/health', (req, res) => res.json({ status: 'healthy', revision: DEPLOYED_REVISION }));
api.get('/v1/releases', (req, res) => res.json({ latest: store.latestRelease, count: store.releases.length, releases: store.releases }));
api.get('/v1/taxonomy', (req, res) => {
  const releaseKey = req.query.release ? String(req.query.release).trim() : store.latestRelease;
  const taxonomy = store.getTaxonomy ? store.getTaxonomy(releaseKey) : null;
  if (!taxonomy) return res.status(404).json({ error: 'Release not found' });
  res.json({ release: releaseKey, guidelines: taxonomy });
});
api.get('/v1/controls', (req, res) => {
  const rel = store.getRelease(req.query.release);
  if (!rel) return res.status(404).json({ error: 'Release not found' });
  res.json(rel.searchControls(req.query, 200));
});
api.get('/v1/controls/:id', (req, res) => {
  const rel = store.getRelease(req.query.release);
  if (!rel) return res.status(404).json({ error: 'Release not found' });
  const c = rel.findById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Control not found' });
  res.json(c);
});
api.get('/v1/compare', (req, res) => {
  const result = store.compareReleases(req.query.from, req.query.to, req.query, 200);
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  res.json(result);
});
api.get('/v1/words', (req, res) => {
  const rel = store.getRelease(req.query.release);
  if (!rel) return res.status(404).json({ error: 'Release not found' });
  res.json(rel.getWordFrequencies(req.query));
});
api.get('/v1/maturity', (req, res) => {
  const info = store.getMaturityInfo(req.query.level);
  if (!info) return res.status(404).json({ error: 'Maturity not found' });
  res.json(info);
});
api.get('/v1/export.csv', (req, res) => {
  const mode = String(req.query.mode || '').toLowerCase();
  if (mode === 'compare') {
    const cmp = store.compareReleases(
      req.query.from,
      req.query.to,
      Object.assign({}, req.query, { limit: 5000, offset: 0 }),
      5000
    );
    if (cmp.error) return res.status(cmp.status || 400).json({ error: cmp.error });
    const csv = store.buildCompareCsv(cmp.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ism-compare-${cmp.from.release}-to-${cmp.to.release}.csv"`);
    return res.send(csv);
  }
  const rel = store.getRelease(req.query.release);
  if (!rel) return res.status(404).json({ error: 'Release not found' });
  const data = rel.searchControls(Object.assign({}, req.query, { limit: 5000, offset: 0 }), 5000);
  const csv = store.buildControlsCsv(data.results);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ism-controls-${rel.metadata.release}.csv"`);
  res.send(csv);
});

// UI Routes
// The pages load their scripts and styles by relative URL (ui-assets/...), so "/ui/"
// with a trailing slash would resolve them under /ui/. Send it to "/ui" instead.
api.get(/^\/(ui|ui-classic|drone|api)\/$/, (req, res) => {
  const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  res.redirect(301, `${req.baseUrl || ''}/${req.params[0]}${query}`);
});
api.get('/', (req, res) => res.redirect((req.baseUrl || '') + '/ui'));
api.get('/ui', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index2.html')));
api.get('/ui-classic', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index_classic.html')));
api.get('/drone', (req, res) => res.sendFile(path.join(__dirname, 'public', 'drone.html')));
api.use('/oscal', createOscalRouter());
api.get('/api', (req, res) => res.sendFile(path.join(__dirname, 'public', 'api.html')));
// Static TLS scan results page, read once at startup so requests never touch the disk.
const tlsReportHtml = fs.readFileSync(path.join(__dirname, 'public', 'security', 'tls-report.html'), 'utf8');
api.get('/security/tls', (req, res) => res.type('html').send(tlsReportHtml));
// Public summary of the OWASP ASVS 5.0 assessment, also read once at startup.
const asvsReportHtml = fs.readFileSync(path.join(__dirname, 'public', 'security', 'asvs-report.html'), 'utf8');
api.get('/security/asvs', (req, res) => res.type('html').send(asvsReportHtml));
api.use('/ui-assets', createUiAssetsMiddleware(path.join(__dirname, 'public')));

// Final Mount
app.use('/nism', api);
app.use('/', api);

app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled route error:', err && err.message ? err.message : err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled rejection:', reason && reason.message ? reason.message : reason);
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`GRC Command Center listening on http://0.0.0.0:${PORT}`);
});
if (server && typeof server.keepAliveTimeout === 'number') {
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
}
