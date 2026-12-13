const express = require('express');
const db = require('./db');
const { requireAuth } = require('./auth');
const { sendInternalError } = require('./security');
const { parseFramework, findFrameworkControl } = require('./soaFrameworkHelper');

const VALID_RELS = ['Equivalent', 'Supports', 'Partial', 'Related'];

// The author of a mapping, or any admin. A mapping with no author (anonymised when its
// author erased their account, or created before authors were recorded) is admin-only.
function canChangeMapping(user, mapping) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return mapping.created_by !== null && mapping.created_by !== undefined && Number(mapping.created_by) === Number(user.id);
}

function createMappingRouter(store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore) {
  const router = express.Router();

  function lookupSummary(fw, id) {
    const found = findFrameworkControl(fw, null, id, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore);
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
        const resolved = findFrameworkControl(fw, null, rawId, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore);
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
      const srcFound = findFrameworkControl(srcFw, null, b.source_id, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore);
      if (srcFound.error) return res.status(404).json({ error: srcFound.error });

      const tgtFound = findFrameworkControl(tgtFw, null, b.target_id, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore);
      if (tgtFound.error) return res.status(404).json({ error: tgtFound.error });

      if (srcFw === tgtFw && srcFound.control.id === tgtFound.control.id) {
        return res.status(400).json({ error: 'Cannot map a control to itself.' });
      }

      const rel = VALID_RELS.indexOf(b.relationship) !== -1 ? b.relationship : 'Related';
      const notes = b.notes ? String(b.notes).trim().slice(0, 500) : null;

      const keyParams = [srcFw, srcFound.control.id, tgtFw, tgtFound.control.id];
      const existing = await db.query(
        'SELECT * FROM grc_mappings WHERE source_framework = ? AND source_id = ? AND target_framework = ? AND target_id = ?',
        keyParams
      );

      let status = 201;
      if (existing.length) {
        // The crosswalk is shared by every user, so only the author or an admin may change
        // an existing mapping. Anonymised mappings (created_by NULL) are admin-only.
        if (!canChangeMapping(req.user, existing[0])) {
          return res.status(403).json({ error: 'This mapping already exists. Only its creator or an admin can change it.' });
        }
        await db.query(
          'UPDATE grc_mappings SET relationship = ?, notes = ? WHERE id = ?',
          [rel, notes, existing[0].id]
        );
        status = 200;
      } else {
        try {
          await db.query(
            'INSERT INTO grc_mappings (source_framework, source_id, target_framework, target_id, relationship, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [...keyParams, rel, notes, req.user.id]
          );
        } catch (err) {
          // Someone else created the same mapping between the lookup and the insert.
          if (err && err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ error: 'This mapping was just created by someone else. Reload and try again.' });
          }
          throw err;
        }
      }

      const saved = await db.query(
        'SELECT * FROM grc_mappings WHERE source_framework = ? AND source_id = ? AND target_framework = ? AND target_id = ?',
        keyParams
      );
      res.status(status).json(saved[0]);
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

      if (!canChangeMapping(req.user, rows[0])) {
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