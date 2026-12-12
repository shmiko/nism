const express = require('express');
const db = require('./db');
const { requireAuth } = require('./auth');
const { sendInternalError } = require('./security');
const { parseFramework, findFrameworkControl } = require('./soaFrameworkHelper');

const VALID_RELS = ['Equivalent', 'Supports', 'Partial', 'Related'];

function createMappingRouter(store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore) {
  const router = express.Router();

  function lookupSummary(fw, id) {
    const found = findFrameworkControl(fw, null, id, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore);
    if (!found || !found.control) return null;
    const c = found.control;
    return {
      id: c.id,
      label: c.label || c.id,
      title: c.title || null,
      description: c.description || '',
    };
  }

  // Bidirectional lookup: query all mappings, or filter by ?framework=PSPF&id=TECH-101
  router.get('/', async (req, res) => {
    try {
      const fw = req.query.framework ? parseFramework(req.query.framework) : '';
      const rawId = String(req.query.id || '').trim().toUpperCase();
      const limit = Math.max(1, Math.min(2000, parseInt(req.query.limit, 10) || 200));

      let rows;
      if (fw && rawId) {
        const resolved = findFrameworkControl(fw, null, rawId, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore);
        const canonId = resolved && resolved.control ? resolved.control.id : rawId;
        rows = await db.query(`
          SELECT * FROM grc_mappings
          WHERE (source_framework = ? AND source_id = ?)
             OR (target_framework = ? AND target_id = ?)
          ORDER BY id ASC LIMIT ${limit}
        `, [fw, canonId, fw, canonId]);
      } else if (fw) {
        rows = await db.query(`
          SELECT * FROM grc_mappings
          WHERE source_framework = ? OR target_framework = ?
          ORDER BY id ASC LIMIT ${limit}
        `, [fw, fw]);
      } else {
        rows = await db.query(`SELECT * FROM grc_mappings ORDER BY id ASC LIMIT ${limit}`);
      }

      const enriched = rows.map((r) => {
        // If queried for a specific side, put the "other" side in `linked` for convenience
        const flipped = fw && rawId && r.target_framework === fw &&
          (r.target_id === rawId || (lookupSummary(fw, rawId) && lookupSummary(fw, rawId).id === r.target_id));
        const otherFw = flipped ? r.source_framework : r.target_framework;
        const otherId = flipped ? r.source_id : r.target_id;
        return Object.assign({}, r, {
          sourceDetail: lookupSummary(r.source_framework, r.source_id),
          targetDetail: lookupSummary(r.target_framework, r.target_id),
          linked: fw && rawId ? Object.assign({ framework: otherFw, id: otherId }, lookupSummary(otherFw, otherId) || {}) : undefined,
        });
      });

      res.json({ count: enriched.length, mappings: enriched });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/', requireAuth, async (req, res) => {
    try {
      const b = req.body || {};
      const srcFw = parseFramework(b.source_framework);
      const tgtFw = parseFramework(b.target_framework);
      const srcFound = findFrameworkControl(srcFw, null, b.source_id, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore);
      if (srcFound.error) return res.status(404).json({ error: srcFound.error });

      const tgtFound = findFrameworkControl(tgtFw, null, b.target_id, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore);
      if (tgtFound.error) return res.status(404).json({ error: tgtFound.error });

      if (srcFw === tgtFw && srcFound.control.id === tgtFound.control.id) {
        return res.status(400).json({ error: 'Cannot map a control to itself.' });
      }

      const rel = VALID_RELS.indexOf(b.relationship) !== -1 ? b.relationship : 'Related';
      const notes = b.notes ? String(b.notes).trim().slice(0, 500) : null;

      await db.query(`
        INSERT INTO grc_mappings (source_framework, source_id, target_framework, target_id, relationship, notes, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE relationship = VALUES(relationship), notes = VALUES(notes)
      `, [srcFw, srcFound.control.id, tgtFw, tgtFound.control.id, rel, notes, req.user.id]);

      const saved = await db.query(
        'SELECT * FROM grc_mappings WHERE source_framework = ? AND source_id = ? AND target_framework = ? AND target_id = ?',
        [srcFw, srcFound.control.id, tgtFw, tgtFound.control.id]
      );
      res.status(201).json(saved[0]);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.delete('/:id', requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ error: 'Invalid mapping ID' });

      const rows = await db.query('SELECT * FROM grc_mappings WHERE id = ?', [id]);
      if (!rows.length) return res.status(404).json({ error: 'Mapping not found' });

      if (req.user.role !== 'admin' && rows[0].created_by && rows[0].created_by !== req.user.id) {
        return res.status(403).json({ error: 'Only the creator or an admin can delete this mapping.' });
      }
      await db.query('DELETE FROM grc_mappings WHERE id = ?', [id]);
      res.json({ deleted: id });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  return router;
}

module.exports = { createMappingRouter };