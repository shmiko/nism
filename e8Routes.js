const express = require('express');

function createE8Router(e8Store) {
  const router = express.Router();

  function resolve(req, res) {
    if (!e8Store.latestRelease) {
      res.status(404).json({ error: 'No ASD Essential Eight dataset loaded in data/e8/' });
      return null;
    }
    const rel = e8Store.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `Essential Eight release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: e8Store.latestRelease, count: e8Store.releases.length, releases: e8Store.releases });
  });

  router.get('/strategies', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json({
      release: rel.metadata.release,
      frameworkType: rel.metadata.frameworkType,
      strategies: rel.metadata.strategies,
      domains: rel.metadata.domains || [],
      chapters: rel.metadata.chapters || [],
      functions: rel.metadata.functions || [],
      phases: rel.metadata.phases || [],
      levels: rel.metadata.levels,
    });
  });

  router.get('/domains', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json({
      release: rel.metadata.release,
      frameworkType: rel.metadata.frameworkType,
      domains: rel.metadata.domains || rel.metadata.strategies || [],
      chapters: rel.metadata.chapters || [],
      functions: rel.metadata.functions || [],
      phases: rel.metadata.phases || rel.metadata.levels || [],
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
    if (!ctrl) return res.status(404).json({ error: `E8 / ASD Essentials control ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 2000, offset: 0 }), 2000);
    const csv = e8Store.buildE8Csv(data.results, rel.metadata.frameworkType);
    const prefix = rel.metadata.frameworkType === 'ASD_ESSENTIALS' ? 'asd-essentials' : 'asd-essential-eight';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${prefix}-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createE8Router };
