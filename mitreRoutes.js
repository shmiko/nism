const express = require('express');

function createMitreRouter(mitreStore) {
  const router = express.Router();

  function resolve(req, res) {
    if (!mitreStore.latestRelease) {
      res.status(404).json({ error: 'No MITRE dataset JSON files loaded in data/mitre/' });
      return null;
    }
    const rel = mitreStore.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `MITRE release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: mitreStore.latestRelease, count: mitreStore.releases.length, releases: mitreStore.releases });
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
    if (!ctrl) return res.status(404).json({ error: `MITRE control ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 2000, offset: 0 }), 2000);
    const csv = mitreStore.buildMitreCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mitre-attack-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createMitreRouter };
