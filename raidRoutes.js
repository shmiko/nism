const express = require('express');
const db = require('./db');
const { requireAuth } = require('./auth');
const { workspaceLimiter, requireWorkspace, findSystem } = require('./workspaces');
const { sendInternalError } = require('./security');

const VALID_TYPES = ['Risk', 'Assumption', 'Issue', 'Dependency'];
const VALID_SEVERITIES = ['Low', 'Medium', 'High', 'Extreme'];
const VALID_STATUSES = ['Open', 'In Progress', 'Mitigated', 'Accepted', 'Closed'];

function createRaidRouter() {
  const router = express.Router();

  async function verifySystem(req, res) {
    const systemId = parseInt(req.params.systemId, 10);
    if (isNaN(systemId)) {
      res.status(400).json({ error: 'Invalid systemId' });
      return null;
    }
    if (!(await findSystem(req, systemId))) {
      res.status(404).json({ error: 'System not found' });
      return null;
    }
    return systemId;
  }

  router.get('/systems/:systemId/raid', workspaceLimiter, requireAuth, requireWorkspace('viewer'), async (req, res) => {
    try {
      const systemId = await verifySystem(req, res);
      if (!systemId) return;

      const allRows = await db.query(
        'SELECT * FROM grc_raid_items WHERE system_id = ? ORDER BY FIELD(status, "Open", "In Progress", "Accepted", "Mitigated", "Closed"), id DESC',
        [systemId]
      );

      const summary = { total: allRows.length, risks: 0, assumptions: 0, issues: 0, dependencies: 0, openCount: 0, highOrExtreme: 0 };
      for (const r of allRows) {
        if (r.raid_type === 'Risk') summary.risks += 1;
        else if (r.raid_type === 'Assumption') summary.assumptions += 1;
        else if (r.raid_type === 'Issue') summary.issues += 1;
        else if (r.raid_type === 'Dependency') summary.dependencies += 1;
        if (r.status === 'Open' || r.status === 'In Progress') summary.openCount += 1;
        if ((r.severity === 'High' || r.severity === 'Extreme') && r.status !== 'Closed' && r.status !== 'Mitigated') {
          summary.highOrExtreme += 1;
        }
      }

      const typeF = req.query.type || '';
      const statusF = req.query.status || '';
      const fwF = req.query.framework ? String(req.query.framework).toUpperCase() : '';
      const ctrlF = req.query.control_id ? String(req.query.control_id).toUpperCase() : '';
      const q = (req.query.q || '').trim().toLowerCase();

      const filtered = allRows.filter((r) => {
        if (typeF && r.raid_type !== typeF) return false;
        if (statusF && r.status !== statusF) return false;
        if (fwF && String(r.framework || '').toUpperCase() !== fwF) return false;
        if (ctrlF && String(r.control_id || '').toUpperCase() !== ctrlF) return false;
        if (q) {
          const hay = [r.title, r.description, r.mitigation, r.owner, r.control_id, r.framework].filter(Boolean).join(' ').toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      res.json({ systemId, summary, count: filtered.length, items: filtered });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/systems/:systemId/raid', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const systemId = await verifySystem(req, res);
      if (!systemId) return;

      const b = req.body || {};
      const title = String(b.title || '').trim().slice(0, 200);
      if (!title) return res.status(400).json({ error: 'Title is required.' });

      const raidType = VALID_TYPES.indexOf(b.raid_type) !== -1 ? b.raid_type : 'Risk';
      const severity = VALID_SEVERITIES.indexOf(b.severity) !== -1 ? b.severity : 'Medium';
      const status = VALID_STATUSES.indexOf(b.status) !== -1 ? b.status : 'Open';
      const fw = b.framework ? String(b.framework).trim().toUpperCase().slice(0, 30) : null;
      const ctrlId = b.control_id ? String(b.control_id).trim().toUpperCase().slice(0, 40) : null;
      const dueDate = b.due_date && /^\d{4}-\d{2}-\d{2}$/.test(String(b.due_date)) ? String(b.due_date) : null;

      const [result] = await db.getPool().execute(`
        INSERT INTO grc_raid_items
          (system_id, user_id, raid_type, framework, control_id, title, description, severity, status, owner, due_date, mitigation)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        systemId, req.user.id, raidType, fw, ctrlId, title,
        b.description ? String(b.description).trim() : null,
        severity, status,
        b.owner ? String(b.owner).trim().slice(0, 120) : null,
        dueDate,
        b.mitigation ? String(b.mitigation).trim() : null,
      ]);

      const rows = await db.query('SELECT * FROM grc_raid_items WHERE id = ?', [result.insertId]);
      res.status(201).json(rows[0]);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.patch('/systems/:systemId/raid/:raidId', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const systemId = await verifySystem(req, res);
      if (!systemId) return;
      const raidId = parseInt(req.params.raidId, 10);
      if (isNaN(raidId)) return res.status(400).json({ error: 'Invalid raidId' });

      const existing = await db.query('SELECT * FROM grc_raid_items WHERE id = ? AND system_id = ?', [raidId, systemId]);
      if (!existing.length) return res.status(404).json({ error: 'RAID item not found' });

      const cur = existing[0];
      const b = req.body || {};
      const raidType = b.raid_type && VALID_TYPES.indexOf(b.raid_type) !== -1 ? b.raid_type : cur.raid_type;
      const severity = b.severity && VALID_SEVERITIES.indexOf(b.severity) !== -1 ? b.severity : cur.severity;
      const status = b.status && VALID_STATUSES.indexOf(b.status) !== -1 ? b.status : cur.status;
      const title = b.title !== undefined ? String(b.title).trim().slice(0, 200) : cur.title;
      if (!title) return res.status(400).json({ error: 'Title cannot be empty.' });

      const dueDate = b.due_date === '' ? null
        : (b.due_date && /^\d{4}-\d{2}-\d{2}$/.test(String(b.due_date)) ? String(b.due_date) : cur.due_date);

      await db.query(`
        UPDATE grc_raid_items
        SET raid_type = ?, title = ?, description = ?, severity = ?, status = ?, owner = ?, due_date = ?, mitigation = ?, updated_by = ?
        WHERE id = ? AND system_id = ?
      `, [
        raidType, title,
        b.description !== undefined ? (b.description ? String(b.description).trim() : null) : cur.description,
        severity, status,
        b.owner !== undefined ? (b.owner ? String(b.owner).trim().slice(0, 120) : null) : cur.owner,
        dueDate,
        b.mitigation !== undefined ? (b.mitigation ? String(b.mitigation).trim() : null) : cur.mitigation,
        req.user.id,
        raidId, systemId,
      ]);

      const updated = await db.query('SELECT * FROM grc_raid_items WHERE id = ?', [raidId]);
      res.json(updated[0]);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.delete('/systems/:systemId/raid/:raidId', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const systemId = await verifySystem(req, res);
      if (!systemId) return;
      const raidId = parseInt(req.params.raidId, 10);
      if (isNaN(raidId)) return res.status(400).json({ error: 'Invalid raidId' });

      const [result] = await db.getPool().execute(
        'DELETE FROM grc_raid_items WHERE id = ? AND system_id = ?',
        [raidId, systemId]
      );
      if (!result.affectedRows) return res.status(404).json({ error: 'RAID item not found' });
      res.json({ deleted: raidId });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  return router;
}

module.exports = { createRaidRouter };