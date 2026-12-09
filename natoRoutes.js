const express = require('express');

function createNatoRouter(natoStore) {
  const router = express.Router();

  function resolve(req, res) {
    if (!natoStore.latestRelease) {
      res.status(404).json({ error: 'No NATO dataset JSON files loaded in data/nato/' });
      return null;
    }
    const rel = natoStore.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `NATO release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: natoStore.latestRelease, count: natoStore.releases.length, releases: natoStore.releases });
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
    res.json(rel.searchControls(req.query, 2000));
  });

  router.get('/controls/:id', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const ctrl = rel.findById(req.params.id);
    if (!ctrl) return res.status(404).json({ error: `NATO control ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 2000, offset: 0 }), 2000);
    const csv = natoStore.buildNatoCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nato-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createNatoRouter };
