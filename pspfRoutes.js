const express = require('express');

function createPspfRouter(pspfStore) {
  const router = express.Router();

  function resolve(req, res) {
    if (!pspfStore.latestRelease) {
      res.status(404).json({ error: 'No PSPF files loaded in data/pspf/' });
      return null;
    }
    const rel = pspfStore.getRelease(req.query.release);
    if (!rel) {
      res.status(404).json({ error: `PSPF release '${req.query.release}' not found` });
      return null;
    }
    return rel;
  }

  router.get('/releases', (req, res) => {
    res.json({ latest: pspfStore.latestRelease, count: pspfStore.releases.length, releases: pspfStore.releases });
  });

  router.get('/domains', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json({ release: rel.metadata.release, domains: rel.metadata.domains });
  });

  router.get('/requirements', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    res.json(rel.searchRequirements(req.query, 2000));
  });

  router.get('/requirements/:id', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const item = rel.byId.get(req.params.id.toUpperCase());
    if (!item) return res.status(404).json({ error: `Requirement ${req.params.id} not found` });
    res.json(item);
  });

  router.get('/compare', (req, res) => {
    const result = pspfStore.compareReleases(req.query.from, req.query.to, req.query);
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    res.json(result);
  });

  router.get('/export.csv', (req, res) => {
    const rel = resolve(req, res);
    if (!rel) return;
    const data = rel.searchRequirements(Object.assign({}, req.query, { limit: 2000, offset: 0 }), 2000);
    const csv = pspfStore.buildPspfCsv(data.results);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="pspf-${rel.metadata.release}.csv"`);
    res.send(csv);
  });

  return router;
}

module.exports = { createPspfRouter };