const express = require('express');
const { requireAuth, requireAdmin } = require('./auth');
const { createRateLimiter, sendInternalError } = require('./security');

const MAX_DETECT_TEXT_CHARS = 20000;
const MAX_TERM_CHARS = 200;
const MAX_CONTEXT_CHARS = 2000;

// Raw Gemini errors can carry upstream response bodies: log them, and give the
// client a fixed message. Validation errors from the store are passed through.
function sendAiError(res, err, fallback) {
  const msg = String((err && err.message) || '');
  if (/required|No text or framework samples/i.test(msg) && !/Gemini/i.test(msg)) {
    return res.status(400).json({ error: msg });
  }
  if (/not configured|client unavailable/i.test(msg)) {
    return res.status(503).json({ error: 'AI features are not configured on this server.' });
  }
  return res.status(500).json({ error: fallback });
}

function glossaryAuthEnabled() {
  return String(process.env.GLOSSARY_AUTH || '').toLowerCase() !== 'off';
}

/**
 * Reads (GET) stay public. Adding terms and the Gemini-backed detect/define
 * endpoints need a logged-in user (Bearer token or X-API-Key); deleting a term
 * needs an admin, since the glossary is shared by every user.
 * GLOSSARY_AUTH=off restores the old anonymous behaviour (rollback switch).
 *
 * options.requireAuth  auth middleware (tests may inject one)
 * options.requireAdmin admin check run after requireAuth (tests may inject one)
 * options.aiLimiter    rate limiter for detect/define
 * options.writeLimiter rate limiter for adding/deleting terms
 */
function createGlossaryRouter(glossaryStore, frameworkStores = {}, options = {}) {
  const router = express.Router();
  const authMiddleware = options.requireAuth || requireAuth;
  const requireLogin = (req, res, next) => (glossaryAuthEnabled() ? authMiddleware(req, res, next) : next());
  const adminMiddleware = options.requireAdmin || requireAdmin;
  const requireAdminLogin = (req, res, next) => (glossaryAuthEnabled()
    ? authMiddleware(req, res, () => adminMiddleware(req, res, next))
    : next());
  const aiLimiter = options.aiLimiter || createRateLimiter({
    name: 'glossary_ai',
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: 'Too many AI glossary requests. Please try again later.',
  });
  // Writes look up the caller's token in the database, so cap them too.
  const writeLimiter = options.writeLimiter || createRateLimiter({
    name: 'glossary_write',
    windowMs: 15 * 60 * 1000,
    max: 120,
    message: 'Too many glossary changes. Please try again later.',
  });

  router.get('/terms', async (req, res) => {
    try {
      const terms = await glossaryStore.getTerms(req.query);
      const categories = await glossaryStore.getCategories();
      const frameworks = await glossaryStore.getFrameworks();
      res.json({
        total: terms.length,
        categories,
        frameworks,
        terms,
      });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/categories', async (req, res) => {
    try {
      const categories = await glossaryStore.getCategories();
      res.json({ categories });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/frameworks', async (req, res) => {
    try {
      const frameworks = await glossaryStore.getFrameworks();
      res.json({ frameworks });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/terms/:id', async (req, res) => {
    try {
      const item = await glossaryStore.byIdLookup(req.params.id);
      if (!item) return res.status(404).json({ error: `Term '${req.params.id}' not found` });
      res.json(item);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/terms', writeLimiter, requireLogin, async (req, res) => {
    try {
      const saved = await glossaryStore.addTerm(req.body);
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/terms/:id', writeLimiter, requireAdminLogin, async (req, res) => {
    try {
      const deleted = await glossaryStore.deleteTerm(req.params.id);
      if (!deleted) return res.status(404).json({ error: 'Term not found' });
      res.json({ success: true, deleted: req.params.id });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/export.csv', async (req, res) => {
    try {
      const terms = await glossaryStore.getTerms(req.query);
      const csv = await glossaryStore.buildCsv(terms);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="cybersecurity-grc-glossary.csv"');
      res.send(csv);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  /**
   * AI Detection Endpoint:
   * Body: { text?: string, frameworks?: string[], count?: number }
   */
  router.post('/detect', aiLimiter, requireLogin, async (req, res) => {
    try {
      const body = req.body || {};
      let text = String(body.text || '').trim();
      if (text.length > MAX_DETECT_TEXT_CHARS) {
        return res.status(413).json({ error: `Text is too long (max ${MAX_DETECT_TEXT_CHARS} characters).` });
      }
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
          } else if (fw === 'ZTA' && frameworkStores.ztaStore) {
            const rel = frameworkStores.ztaStore.getRelease();
            if (rel && rel.controls) {
              sampleControls.push(...rel.controls.slice(0, 12).map((c) => ({ framework: 'ZTA', id: c.id, title: c.title, description: c.description })));
            }
          } else if (fw === 'ASVS' && frameworkStores.asvsStore) {
            const rel = frameworkStores.asvsStore.getRelease();
            if (rel && rel.controls) {
              sampleControls.push(...rel.controls.slice(0, 12).map((c) => ({ framework: 'ASVS', id: c.id, title: c.title, description: c.description })));
            }
          } else if (fw === 'CIS' && frameworkStores.cisStore) {
            const rel = frameworkStores.cisStore.getRelease();
            if (rel && rel.controls) {
              sampleControls.push(...rel.controls.slice(0, 12).map((c) => ({ framework: 'CIS', id: c.id, title: c.title, description: c.description })));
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
      sendAiError(res, err, 'AI term detection failed. Please try again later.');
    }
  });

  /**
   * AI Single Term Definition Endpoint:
   * Body: { term: string, context?: string }
   */
  router.post('/define', aiLimiter, requireLogin, async (req, res) => {
    try {
      const term = String(req.body && req.body.term || '').trim();
      const context = String(req.body && req.body.context || '').trim();
      if (!term) return res.status(400).json({ error: 'Term parameter is required' });
      if (term.length > MAX_TERM_CHARS || context.length > MAX_CONTEXT_CHARS) {
        return res.status(413).json({ error: `Term (max ${MAX_TERM_CHARS}) or context (max ${MAX_CONTEXT_CHARS} characters) is too long.` });
      }

      const definition = await glossaryStore.defineTermWithAi(term, context);
      res.json(definition);
    } catch (err) {
      console.error('[glossaryRoutes] Error defining term:', err.message);
      sendAiError(res, err, 'AI definition failed. Please try again later.');
    }
  });

  return router;
}

module.exports = { createGlossaryRouter };
