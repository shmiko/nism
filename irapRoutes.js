const express = require('express');

function createIrapRouter(irapStore) {
  const router = express.Router();

  function resolve(req, res) {
    if (!irapStore.latestRelease) {
      res.status(404).json({ error: 'No IRAP dataset JSON files loaded in data/irap/' });
      return null;
    }
    const rel = irapStore.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `IRAP release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: irapStore.latestRelease, count: irapStore.releases.length, releases: irapStore.releases });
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
    if (!ctrl) return res.status(404).json({ error: `IRAP control ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 5000, offset: 0 }), 5000);
    const csv = irapStore.buildIrapCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="irap-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createIrapRouter };
