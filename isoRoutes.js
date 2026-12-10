const express = require('express');

function createIsoRouter(isoStore) {
  const router = express.Router();

  function resolve(req, res) {
    if (!isoStore.latestRelease) {
      res.status(404).json({ error: 'No ISO 27001 / ISO 27002 dataset JSON files loaded in data/iso/' });
      return null;
    }
    const rel = isoStore.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `ISO release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: isoStore.latestRelease, count: isoStore.releases.length, releases: isoStore.releases });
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
    res.json(rel.searchControls(req.query, 200));
  });

  router.get('/controls/:id', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const ctrl = rel.findById(req.params.id);
    if (!ctrl) return res.status(404).json({ error: `ISO 27001/27002 control ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 5000, offset: 0 }), 5000);
    const csv = isoStore.buildIsoCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="iso-27001-27002-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createIsoRouter };
