const express = require('express');

function createZtaRouter(ztaStore) {
  const router = express.Router();

  function resolve(req, res) {
    if (!ztaStore.latestRelease) {
      res.status(404).json({ error: 'No NIST SP 800-207 (ZTA) dataset JSON files loaded in data/zta/' });
      return null;
    }
    const rel = ztaStore.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `ZTA release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: ztaStore.latestRelease, count: ztaStore.releases.length, releases: ztaStore.releases });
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
    if (!ctrl) return res.status(404).json({ error: `NIST SP 800-207 item ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 5000, offset: 0 }), 5000);
    const csv = ztaStore.buildZtaCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nist-800-207-zta-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createZtaRouter };
