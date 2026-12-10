const express = require('express');

function createCps234Router(cps234Store) {
  const router = express.Router();

  function resolve(req, res) {
    if (!cps234Store.latestRelease) {
      res.status(404).json({ error: 'No APRA CPS 234 dataset JSON files loaded in data/cps234/' });
      return null;
    }
    const rel = cps234Store.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `APRA CPS 234 release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: cps234Store.latestRelease, count: cps234Store.releases.length, releases: cps234Store.releases });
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
    if (!ctrl) return res.status(404).json({ error: `APRA CPS 234 paragraph ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 5000, offset: 0 }), 5000);
    const csv = cps234Store.buildCps234Csv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="apra-cps234-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createCps234Router };
