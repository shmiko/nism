const express = require('express');

function createAescsfRouter(aescsfStore) {
  const router = express.Router();

  function resolve(req, res) {
    if (!aescsfStore.latestRelease) {
      res.status(404).json({ error: 'No AESCSF dataset JSON files loaded in data/aescsf/' });
      return null;
    }
    const rel = aescsfStore.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `AESCSF release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: aescsfStore.latestRelease, count: aescsfStore.releases.length, releases: aescsfStore.releases });
  });

  router.get('/domains', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json({
      release: rel.metadata.release,
      domains: rel.metadata.domains,
      mils: rel.metadata.mils,
      profiles: rel.metadata.profiles,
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
    if (!ctrl) return res.status(404).json({ error: `AESCSF control ${req.params.id} not found` });
    res.json(ctrl);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchControls(Object.assign({}, req.query, { limit: 2000, offset: 0 }), 2000);
    const csv = aescsfStore.buildAescsfCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="aescsf-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createAescsfRouter };
