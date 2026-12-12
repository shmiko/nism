const express = require('express');

function createAsvsRouter(asvsStore) {
  const router = express.Router();

  function resolve(req, res) {
    if (!asvsStore.latestRelease) {
      res.status(404).json({ error: 'No OWASP ASVS dataset JSON files loaded in data/asvs/' });
      return null;
    }
    const rel = asvsStore.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `ASVS release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: asvsStore.latestRelease, count: asvsStore.releases.length, releases: asvsStore.releases });
  });

  router.get('/standards', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json({
      release: rel.metadata.release,
      standards: rel.metadata.standards,
      categories: rel.metadata.categories,
      levels: rel.metadata.levels,
    });
  });

  router.get('/controls', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json(rel.searchControls(req.query, 500));
  });

  router.get('/controls/:id', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const ctrl = rel.findById(req.params.id);
    if (!ctrl) return res.status(404).json({ error: `OWASP ASVS requirement ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 5000, offset: 0 }), 5000);
    const csv = asvsStore.buildAsvsCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="owasp-asvs-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createAsvsRouter };
