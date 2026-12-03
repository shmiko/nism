const express = require('express');

function createNistRouter(nistStore) {
  const router = express.Router();

  function resolve(req, res) {
    if (!nistStore.latestRelease) {
      res.status(404).json({ error: 'No NIST catalog JSON files loaded in data/nist/' });
      return null;
    }
    const rel = nistStore.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `NIST release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: nistStore.latestRelease, count: nistStore.releases.length, releases: nistStore.releases });
  });

  router.get('/families', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json({ release: rel.metadata.release, families: rel.metadata.families });
  });

  router.get('/controls', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json(rel.searchControls(req.query, 2000));
  });

  router.get('/controls/:id', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const ctrl = rel.findById(req.params.id);
    if (!ctrl) return res.status(404).json({ error: `NIST control ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 2000, offset: 0 }), 2000);
    const csv = nistStore.buildNistCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nist-800-53-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createNistRouter };