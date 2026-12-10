const express = require('express');

function createGlossaryRouter(glossaryStore, frameworkStores = {}) {
  const router = express.Router();

  router.get('/terms', (req, res) => {
    try {
      const terms = glossaryStore.getTerms(req.query);
      res.json({
        total: terms.length,
        categories: glossaryStore.getCategories(),
        frameworks: glossaryStore.getFrameworks(),
        terms,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/categories', (req, res) => {
    res.json({ categories: glossaryStore.getCategories() });
  });

  router.get('/frameworks', (req, res) => {
    res.json({ frameworks: glossaryStore.getFrameworks() });
  });

  router.get('/terms/:id', (req, res) => {
    glossaryStore.ensureLoaded();
    const cleanId = String(req.params.id || '').trim().toUpperCase();
    const item = glossaryStore.byId.get(cleanId);
    if (!item) return res.status(404).json({ error: `Term '${req.params.id}' not found` });
    res.json(item);
  });

  router.post('/terms', (req, res) => {
    try {
      const saved = glossaryStore.addTerm(req.body);
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/terms/:id', (req, res) => {
    try {
      const deleted = glossaryStore.deleteTerm(req.params.id);
      if (!deleted) return res.status(404).json({ error: 'Term not found' });
      res.json({ success: true, deleted: req.params.id });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/export.csv', (req, res) => {
    try {
      const terms = glossaryStore.getTerms(req.query);
      const csv = glossaryStore.buildCsv(terms);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="cybersecurity-grc-glossary.csv"');
      res.send(csv);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * AI Detection Endpoint:
   * Body: { text?: string, frameworks?: string[], count?: number }
   */
  router.post('/detect', async (req, res) => {
    try {
      const body = req.body || {};
      let text = String(body.text || '').trim();
      const requestedFws = Array.isArray(body.frameworks) && body.frameworks.length
        ? body.frameworks.map((f) => String(f).toUpperCase())
        : ['ISO', 'CPS234', 'SOC2', 'ISM', 'NIST'];

      // If no text provided, pull sample controls from requested framework stores
      const sampleControls = [];
      if (!text && frameworkStores) {
        for (const fw of requestedFws) {
          if (fw === 'ISO' && frameworkStores.isoStore) {
            const rel = frameworkStores.isoStore.getRelease();
            if (rel && rel.controls) {
              sampleControls.push(...rel.controls.slice(0, 15).map((c) => ({ framework: 'ISO', id: c.id, title: c.title, description: c.description })));
            }
          } else if (fw === 'CPS234' && frameworkStores.cps234Store) {
            const rel = frameworkStores.cps234Store.getRelease();
            if (rel && rel.controls) {
              sampleControls.push(...rel.controls.slice(0, 12).map((c) => ({ framework: 'CPS234', id: c.id, title: c.title, description: c.description })));
            }
          } else if (fw === 'SOC2' && frameworkStores.soc2Store) {
            const rel = frameworkStores.soc2Store.getRelease();
            if (rel && rel.controls) {
              sampleControls.push(...rel.controls.slice(0, 10).map((c) => ({ framework: 'SOC2', id: c.id, title: c.title, description: c.description })));
            }
          } else if (fw === 'ISM' && frameworkStores.store) {
            const rel = frameworkStores.store.getRelease();
            if (rel && rel.controls) {
              sampleControls.push(...rel.controls.slice(0, 10).map((c) => ({ framework: 'ISM', id: c.id, title: c.title || c.id, description: c.description })));
            }
          }
        }
      }

      const detected = await glossaryStore.detectTermsWithAi({
        text,
        frameworks: requestedFws,
        sampleControls,
      });

      res.json({
        total: detected.length,
        frameworks: requestedFws,
        detectedTerms: detected,
      });
    } catch (err) {
      console.error('[glossaryRoutes] Error detecting terms:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * AI Single Term Definition Endpoint:
   * Body: { term: string, context?: string }
   */
  router.post('/define', async (req, res) => {
    try {
      const term = String(req.body && req.body.term || '').trim();
      const context = String(req.body && req.body.context || '').trim();
      if (!term) return res.status(400).json({ error: 'Term parameter is required' });

      const definition = await glossaryStore.defineTermWithAi(term, context);
      res.json(definition);
    } catch (err) {
      console.error('[glossaryRoutes] Error defining term:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}

module.exports = { createGlossaryRouter };
