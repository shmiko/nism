const express = require('express');
const db = require('./db');
const { requireAuth } = require('./auth');
const { workspaceLimiter, requireWorkspace, findDrone } = require('./workspaces');
const { sendInternalError } = require('./security');

const VALID_STATUSES = ['Not Assessed', 'Compliant', 'Partially Compliant', 'Non-Compliant', 'Not Applicable'];
const VALID_RATINGS = ['Low', 'Medium', 'High', 'Extreme'];
const VALID_SOURCES = ['ISO 21384-3', 'Drone Cyber', 'CASA / Custom'];

function createDroneRouter() {
  const router = express.Router();

  router.get('/assets', workspaceLimiter, requireAuth, requireWorkspace('viewer'), async (req, res) => {
    try {
      const rows = await db.query(`
        SELECT d.*,
          COUNT(a.id) AS assessed_rows,
          SUM(CASE WHEN a.status = 'Compliant' THEN 1 ELSE 0 END) AS compliant_count,
          SUM(CASE WHEN a.status = 'Partially Compliant' THEN 1 ELSE 0 END) AS partial_count,
          SUM(CASE WHEN a.status = 'Non-Compliant' THEN 1 ELSE 0 END) AS non_compliant_count,
          SUM(CASE WHEN a.status = 'Not Applicable' THEN 1 ELSE 0 END) AS na_count
        FROM drone_assets d
        LEFT JOIN drone_assessments a ON a.drone_id = d.id
        WHERE d.workspace_id = ?
        GROUP BY d.id
        ORDER BY d.id ASC
      `, [req.workspace.id]);
      res.json({ assets: rows });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/assets', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const b = req.body || {};
      const name = String(b.name || '').trim();
      if (!name) return res.status(400).json({ error: 'Drone/UAS name is required.' });

      const [result] = await db.getPool().execute(`
        INSERT INTO drone_assets
          (user_id, workspace_id, name, registration_id, manufacturer_model, gcs_type, c2_encryption, firmware_version, op_category, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        req.user.id,
        req.workspace.id,
        name,
        b.registration_id ? String(b.registration_id).trim() : null,
        b.manufacturer_model ? String(b.manufacturer_model).trim() : null,
        b.gcs_type ? String(b.gcs_type).trim() : null,
        b.c2_encryption ? String(b.c2_encryption).trim() : null,
        b.firmware_version ? String(b.firmware_version).trim() : null,
        b.op_category ? String(b.op_category).trim() : 'VLOS',
        b.notes ? String(b.notes).trim() : null,
      ]);
      const rows = await db.query('SELECT * FROM drone_assets WHERE id = ?', [result.insertId]);
      res.status(201).json(rows[0]);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.delete('/assets/:droneId', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const droneId = parseInt(req.params.droneId, 10);
      if (isNaN(droneId)) return res.status(400).json({ error: 'Invalid droneId' });
      const [result] = await db.getPool().execute(
        'DELETE FROM drone_assets WHERE id = ? AND workspace_id = ?',
        [droneId, req.workspace.id]
      );
      if (!result.affectedRows) return res.status(404).json({ error: 'Drone asset not found' });
      res.json({ deleted: droneId });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/controls', workspaceLimiter, requireAuth, requireWorkspace('viewer'), async (req, res) => {
    try {
      const rows = await db.query(
        'SELECT * FROM drone_controls WHERE (user_id = 0 AND workspace_id IS NULL) OR workspace_id = ? ORDER BY source ASC, category ASC, control_code ASC',
        [req.workspace.id]
      );
      res.json({ count: rows.length, controls: rows });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/controls/import', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const b = req.body || {};
      const list = Array.isArray(b.controls) ? b.controls : [];
      if (!list.length) return res.status(400).json({ error: 'Provide a non-empty controls array.' });

      // Instance admins import into the shared library unless they ask otherwise;
      // everyone else imports custom controls into the active workspace.
      const shared = req.user.role === 'admin' && b.shared !== false;
      const targetUserId = shared ? 0 : req.user.id;
      const targetWorkspaceId = shared ? null : req.workspace.id;
      let imported = 0;

      for (const item of list) {
        const code = String(item.control_code || '').trim().toUpperCase().slice(0, 40);
        const title = String(item.title || '').trim().slice(0, 200);
        const description = String(item.description || '').trim();
        if (!code || !description) continue;

        const source = VALID_SOURCES.indexOf(item.source) !== -1 ? item.source : 'ISO 21384-3';
        const category = String(item.category || 'Operational Procedures').trim().slice(0, 100);
        const guidance = item.guidance ? String(item.guidance).trim() : null;

        await db.query(`
          INSERT INTO drone_controls (user_id, workspace_id, control_code, source, category, title, description, guidance)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            source = VALUES(source), category = VALUES(category),
            title = VALUES(title), description = VALUES(description), guidance = VALUES(guidance)
        `, [targetUserId, targetWorkspaceId, code, source, category, title || code, description, guidance]);
        imported += 1;
      }

      res.status(201).json({ imported, sharedWithAllUsers: shared });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.delete('/controls/:controlId', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const cid = parseInt(req.params.controlId, 10);
      if (isNaN(cid)) return res.status(400).json({ error: 'Invalid controlId' });
      const rows = await db.query('SELECT * FROM drone_controls WHERE id = ?', [cid]);
      if (!rows.length) return res.status(404).json({ error: 'Control not found' });
      const isShared = rows[0].user_id === 0 && rows[0].workspace_id === null;
      if (isShared && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Only admins can delete shared controls.' });
      }
      if (!isShared && Number(rows[0].workspace_id) !== req.workspace.id) {
        // Another workspace's custom control: don't reveal that it exists.
        return res.status(404).json({ error: 'Control not found' });
      }
      await db.query('DELETE FROM drone_controls WHERE id = ?', [cid]);
      res.json({ deleted: cid });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/assets/:droneId/compliance', workspaceLimiter, requireAuth, requireWorkspace('viewer'), async (req, res) => {
    try {
      const droneId = parseInt(req.params.droneId, 10);
      if (isNaN(droneId)) return res.status(400).json({ error: 'Invalid droneId' });

      const drone = await findDrone(req, droneId);
      if (!drone) return res.status(404).json({ error: 'Drone asset not found' });

      const ctrlRows = await db.query(
        'SELECT * FROM drone_controls WHERE (user_id = 0 AND workspace_id IS NULL) OR workspace_id = ? ORDER BY source ASC, category ASC, control_code ASC',
        [req.workspace.id]
      );
      const assessRows = await db.query('SELECT * FROM drone_assessments WHERE drone_id = ?', [droneId]);
      const assessMap = new Map();
      for (const a of assessRows) assessMap.set(a.control_id, a);

      const summary = { totalControls: ctrlRows.length, compliant: 0, partiallyCompliant: 0, nonCompliant: 0, notApplicable: 0, notAssessed: 0 };
      const results = ctrlRows.map((c) => {
        const a = assessMap.get(c.id);
        const status = a ? a.status : 'Not Assessed';
        if (status === 'Compliant') summary.compliant += 1;
        else if (status === 'Partially Compliant') summary.partiallyCompliant += 1;
        else if (status === 'Non-Compliant') summary.nonCompliant += 1;
        else if (status === 'Not Applicable') summary.notApplicable += 1;
        else summary.notAssessed += 1;

        return {
          id: c.id,
          control_code: c.control_code,
          source: c.source,
          category: c.category,
          title: c.title,
          description: c.description,
          guidance: c.guidance,
          isShared: c.user_id === 0 && c.workspace_id === null,
          assessment: {
            status,
            risk_rating: a ? a.risk_rating : null,
            owner: a ? a.owner : null,
            evidence_ref: a ? a.evidence_ref : null,
            notes: a ? a.notes : null,
            updated_at: a ? a.updated_at : null,
          },
        };
      });

      res.json({ drone, summary, results });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.put('/assets/:droneId/assessments/:controlId', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const droneId = parseInt(req.params.droneId, 10);
      const controlId = parseInt(req.params.controlId, 10);
      if (isNaN(droneId) || isNaN(controlId)) return res.status(400).json({ error: 'Invalid ID' });

      if (!(await findDrone(req, droneId))) return res.status(404).json({ error: 'Drone asset not found' });

      const cRows = await db.query(
        'SELECT id FROM drone_controls WHERE id = ? AND ((user_id = 0 AND workspace_id IS NULL) OR workspace_id = ?)',
        [controlId, req.workspace.id]
      );
      if (!cRows.length) return res.status(404).json({ error: 'Drone control not found' });

      const b = req.body || {};
      const status = b.status || 'Not Assessed';
      if (VALID_STATUSES.indexOf(status) === -1) return res.status(400).json({ error: 'Invalid status' });

      const riskRating = b.risk_rating ? String(b.risk_rating).trim() : null;
      if (riskRating !== null && VALID_RATINGS.indexOf(riskRating) === -1) return res.status(400).json({ error: 'Invalid risk_rating' });

      await db.query(`
        INSERT INTO drone_assessments (drone_id, control_id, status, risk_rating, owner, evidence_ref, notes, updated_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          status = VALUES(status), risk_rating = VALUES(risk_rating),
          owner = VALUES(owner), evidence_ref = VALUES(evidence_ref), notes = VALUES(notes),
          updated_by = VALUES(updated_by)
      `, [
        droneId, controlId, status, riskRating,
        b.owner ? String(b.owner).trim() : null,
        b.evidence_ref ? String(b.evidence_ref).trim() : null,
        b.notes ? String(b.notes) : null,
        req.user.id,
      ]);

      const saved = await db.query('SELECT * FROM drone_assessments WHERE drone_id = ? AND control_id = ?', [droneId, controlId]);
      if (!saved.length) return res.status(500).json({ error: 'Failed to retrieve saved assessment.' });
      res.json(saved[0]);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  return router;
}

module.exports = { createDroneRouter };