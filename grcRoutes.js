const express = require('express');
const db = require('./db');
const { requireAuth } = require('./auth');
const { workspaceLimiter, requireWorkspace, findSystem, ensurePersonalWorkspace, listWorkspaces } = require('./workspaces');
const { sendInternalError } = require('./security');
const { csvEscape } = require('./csvSafe');
const { normalizeClassification } = require('./ismParser');
const { parseFramework, loadFrameworkItems, findFrameworkControl } = require('./soaFrameworkHelper');

const VALID_STATUSES = ['Not Assessed', 'Compliant', 'Partially Compliant', 'Non-Compliant', 'Not Applicable'];
const VALID_RATINGS = ['Low', 'Medium', 'High', 'Extreme'];

function createGrcRouter(store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore) {
  const router = express.Router();

  router.get('/db-health', async (req, res) => {
    try {
      await db.query('SELECT 1 AS ok');
      res.json({ status: 'connected' });
    } catch (err) {
      // The status alone: driver messages can name the database host, user or schema.
      console.error('[db-health]', err && (err.code || err.message));
      res.status(500).json({ status: 'error' });
    }
  });

  // The workspaces the caller belongs to, personal one first. Send a workspace's id as
  // the X-Workspace-Id header to work in it; without one, requests use the personal one.
  router.get('/workspaces', workspaceLimiter, requireAuth, async (req, res) => {
    try {
      await ensurePersonalWorkspace(req.user);
      const rows = await listWorkspaces(req.user.id);
      res.json({
        workspaces: rows.map((w) => ({ id: Number(w.id), name: w.name, role: w.role, personal: Boolean(Number(w.personal)) })),
      });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/systems', workspaceLimiter, requireAuth, requireWorkspace('viewer'), async (req, res) => {
    try {
      const rows = await db.query(`
        SELECT s.*,
          COUNT(a.id) AS assessed_rows,
          SUM(CASE WHEN a.status = 'Compliant' THEN 1 ELSE 0 END) AS compliant_count,
          SUM(CASE WHEN a.status = 'Partially Compliant' THEN 1 ELSE 0 END) AS partial_count,
          SUM(CASE WHEN a.status = 'Non-Compliant' THEN 1 ELSE 0 END) AS non_compliant_count,
          SUM(CASE WHEN a.status = 'Not Applicable' THEN 1 ELSE 0 END) AS na_count
        FROM grc_systems s
        LEFT JOIN grc_assessments a ON a.system_id = s.id
        WHERE s.workspace_id = ?
        GROUP BY s.id
        ORDER BY s.id ASC
      `, [req.workspace.id]);
      res.json({ systems: rows });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/systems', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const name = String((req.body && req.body.name) || '').trim();
      const classification = normalizeClassification((req.body && req.body.classification) || 'P') || 'P';
      const description = req.body && req.body.description ? String(req.body.description).trim() : null;
      if (!name) return res.status(400).json({ error: 'System name is required' });

      const [result] = await db.getPool().execute(
        'INSERT INTO grc_systems (user_id, workspace_id, name, classification, description) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, req.workspace.id, name, classification, description]
      );
      const rows = await db.query('SELECT * FROM grc_systems WHERE id = ?', [result.insertId]);
      res.status(201).json(rows[0]);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/systems/:systemId/readiness-summary', workspaceLimiter, requireAuth, requireWorkspace('viewer'), async (req, res) => {
    try {
      const systemId = parseInt(req.params.systemId, 10);
      if (isNaN(systemId)) return res.status(400).json({ error: 'Invalid systemId' });

      const system = await findSystem(req, systemId);
      if (!system) return res.status(404).json({ error: 'System not found' });
      const sysClass = normalizeClassification(system.classification);

      const [assessRows, raidRows] = await Promise.all([
        db.query('SELECT * FROM grc_assessments WHERE system_id = ?', [systemId]),
        db.query('SELECT * FROM grc_raid_items WHERE system_id = ?', [systemId]),
      ]);

      const assessByFw = new Map();
      for (const a of assessRows) {
        const fwKey = String(a.framework || '').toUpperCase();
        if (!assessByFw.has(fwKey)) assessByFw.set(fwKey, new Map());
        assessByFw.get(fwKey).set(String(a.control_id || '').toUpperCase(), a);
      }

      const READINESS_FRAMEWORKS = ['ISM', 'E8', 'PSPF', 'NIST', 'DISP', 'FIPS', 'AESCSF', 'NATO', 'IRAP', 'SOC2', 'CPS234', 'ISO', 'ZTA', 'ASVS', 'CIS'];
      const frameworks = {};
      for (const fwKey of READINESS_FRAMEWORKS) {
        const loaded = loadFrameworkItems(fwKey, null, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore);
        if (loaded.error) {
          frameworks[fwKey] = { release: null, summary: null };
          continue;
        }
        const fwAssess = assessByFw.get(fwKey) || new Map();
        const summary = { totalControls: 0, compliant: 0, partiallyCompliant: 0, nonCompliant: 0, notApplicable: 0, notAssessed: 0, needsReview: 0 };
        for (const c of loaded.items) {
          const applicableToSystem = !c.useSystemScope || !sysClass || c.applicability.some((a) => a.toUpperCase() === sysClass);
          if (!applicableToSystem) continue;
          const a = fwAssess.get(c.id);
          const status = a ? a.status : 'Not Assessed';
          const needsReview = Boolean(a && a.assessed_revision !== null && c.revision !== null && Number(c.revision) > Number(a.assessed_revision));
          summary.totalControls += 1;
          if (status === 'Compliant') summary.compliant += 1;
          else if (status === 'Partially Compliant') summary.partiallyCompliant += 1;
          else if (status === 'Non-Compliant') summary.nonCompliant += 1;
          else if (status === 'Not Applicable') summary.notApplicable += 1;
          else summary.notAssessed += 1;
          if (needsReview) summary.needsReview += 1;
        }
        frameworks[fwKey] = { release: loaded.release, summary };
      }

      const raidSummary = { total: raidRows.length, risks: 0, assumptions: 0, issues: 0, dependencies: 0, openCount: 0, highOrExtreme: 0 };
      for (const r of raidRows) {
        if (r.raid_type === 'Risk') raidSummary.risks += 1;
        else if (r.raid_type === 'Assumption') raidSummary.assumptions += 1;
        else if (r.raid_type === 'Issue') raidSummary.issues += 1;
        else if (r.raid_type === 'Dependency') raidSummary.dependencies += 1;
        if (r.status === 'Open' || r.status === 'In Progress') raidSummary.openCount += 1;
        if ((r.severity === 'High' || r.severity === 'Extreme') && r.status !== 'Closed' && r.status !== 'Mitigated') {
          raidSummary.highOrExtreme += 1;
        }
      }

      res.json({ system, frameworks, raidSummary });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  function buildSoaCsv(framework, rows) {
    const headers = [
      'Framework', 'ID', 'Label', 'Title', 'Revision', 'FamilyOrGuideline', 'Section', 'Topic',
      'Status', 'AssessedRevision', 'NeedsReview', 'RiskRating', 'Owner', 'EvidenceRef', 'Notes', 'Description',
    ];
    const lines = [headers.join(',')];
    for (const c of rows) {
      const a = c.assessment || {};
      lines.push([
        framework, c.id, c.label || c.id, c.title || '', c.revision, c.guideline, c.section, c.topic,
        a.status, a.assessed_revision, a.needsReview, a.risk_rating, a.owner, a.evidence_ref, a.notes, c.description,
      ].map(csvEscape).join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  async function evaluateSoaQuery(req, systemId, maxLimit) {
    const system = await findSystem(req, systemId);
    if (!system) return { error: 'System not found', status: 404 };

    const framework = parseFramework(req.query.framework);
    const loaded = loadFrameworkItems(framework, req.query.release, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore);
    if (loaded.error) return { error: loaded.error, status: 404 };

    const assessRows = await db.query(
      'SELECT * FROM grc_assessments WHERE system_id = ? AND framework = ?',
      [systemId, framework]
    );
    const assessMap = new Map();
    for (const a of assessRows) assessMap.set(a.control_id.toUpperCase(), a);

    const sysClass = normalizeClassification(system.classification);
    const scopeOnly = String(req.query.scope || '').toLowerCase() === 'system';
    const statusFilter = req.query.status ? String(req.query.status).trim() : '';
    const needsReviewOnly = String(req.query.needsReview || '').toLowerCase() === 'true';
    const guideline = (req.query.guideline || '').trim().toLowerCase();
    const exactGuideline = String(req.query.exactGuideline || '').toLowerCase() === 'true';
    const maturityFilter = req.query.maturity ? String(req.query.maturity).trim().toUpperCase() : '';
    const q = (req.query.q || '').trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const cap = maxLimit || 200;
    const limit = Math.max(1, Math.min(cap, parseInt(req.query.limit, 10) || 50));
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);

    const summary = { totalControls: 0, compliant: 0, partiallyCompliant: 0, nonCompliant: 0, notApplicable: 0, notAssessed: 0, needsReview: 0 };
    const guidelinesSet = new Set();
    const guidelineMap = new Map();
    const maturityStats = {
      ML1: { total: 0, compliant: 0, applicable: 0, nonCompliant: 0, notAssessed: 0 },
      ML2: { total: 0, compliant: 0, applicable: 0, nonCompliant: 0, notAssessed: 0 },
      ML3: { total: 0, compliant: 0, applicable: 0, nonCompliant: 0, notAssessed: 0 },
    };
    const rows = [];

    for (const c of loaded.items) {
      const applicableToSystem = !c.useSystemScope || !sysClass || c.applicability.some((a) => a.toUpperCase() === sysClass);
      if (scopeOnly && !applicableToSystem) continue;

      const a = assessMap.get(c.id);
      const status = a ? a.status : 'Not Assessed';
      const needsReview = Boolean(a && a.assessed_revision !== null && c.revision !== null && Number(c.revision) > Number(a.assessed_revision));

      summary.totalControls += 1;
      if (status === 'Compliant') summary.compliant += 1;
      else if (status === 'Partially Compliant') summary.partiallyCompliant += 1;
      else if (status === 'Non-Compliant') summary.nonCompliant += 1;
      else if (status === 'Not Applicable') summary.notApplicable += 1;
      else summary.notAssessed += 1;
      if (needsReview) summary.needsReview += 1;

      if (c.guideline) guidelinesSet.add(c.guideline);
      const gKey = c.guideline || 'Other';
      if (!guidelineMap.has(gKey)) guidelineMap.set(gKey, { name: gKey, total: 0, compliant: 0, applicable: 0 });
      const gRec = guidelineMap.get(gKey);
      gRec.total += 1;
      if (status === 'Compliant') gRec.compliant += 1;
      if (status !== 'Not Applicable') gRec.applicable += 1;

      for (const ml of c.maturityLevels || []) {
        const mlKey = String(ml || '').toUpperCase();
        if (maturityStats[mlKey]) {
          const mRec = maturityStats[mlKey];
          mRec.total += 1;
          if (status === 'Compliant') mRec.compliant += 1;
          if (status !== 'Not Applicable') mRec.applicable += 1;
          if (status === 'Non-Compliant') mRec.nonCompliant += 1;
          if (status === 'Not Assessed') mRec.notAssessed += 1;
        }
      }

      if (statusFilter && status !== statusFilter) continue;
      if (needsReviewOnly && !needsReview) continue;
      if (maturityFilter && !(c.maturityLevels || []).some((m) => String(m).toUpperCase() === maturityFilter)) continue;
      if (guideline) {
        const cg = c.guideline ? c.guideline.toLowerCase() : '';
        if (!cg || (exactGuideline ? cg !== guideline : cg.indexOf(guideline) === -1)) continue;
      }
      if (terms.length) {
        const hay = [c.id, c.label, c.title, c.guideline, c.section, c.topic, c.description, a ? a.notes : '', a ? a.owner : ''].filter(Boolean).join(' ').toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) continue;
      }

      rows.push({
        id: c.id, label: c.label, title: c.title, framework, revision: c.revision, updated: c.updated,
        guideline: c.guideline, section: c.section, topic: c.topic, applicability: c.applicability,
        maturityLevels: c.maturityLevels, applicableToSystem, description: c.description,
        assessment: {
          status, assessed_revision: a ? a.assessed_revision : null, needsReview,
          owner: a ? a.owner : null, risk_rating: a ? a.risk_rating : null,
          notes: a ? a.notes : null, evidence_ref: a ? a.evidence_ref : null, updated_at: a ? a.updated_at : null,
        },
      });
    }

    return {
      system,
      framework,
      release: loaded.release,
      summary,
      guidelines: Array.from(guidelinesSet),
      guidelineBreakdown: Array.from(guidelineMap.values()),
      maturitySummary: maturityStats,
      totalMatched: rows.length,
      limit,
      offset,
      rows,
    };
  }

  router.get('/systems/:systemId/soa', workspaceLimiter, requireAuth, requireWorkspace('viewer'), async (req, res) => {
    try {
      const systemId = parseInt(req.params.systemId, 10);
      if (isNaN(systemId)) return res.status(400).json({ error: 'Invalid systemId' });

      const result = await evaluateSoaQuery(req, systemId, 200);
      if (result.error) return res.status(result.status || 404).json({ error: result.error });

      res.json({
        system: result.system,
        framework: result.framework,
        release: result.release,
        summary: result.summary,
        guidelines: result.guidelines,
        guidelineBreakdown: result.guidelineBreakdown,
        maturitySummary: result.maturitySummary,
        totalMatched: result.totalMatched,
        limit: result.limit,
        offset: result.offset,
        results: result.rows.slice(result.offset, result.offset + result.limit),
      });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/systems/:systemId/soa/export.csv', workspaceLimiter, requireAuth, requireWorkspace('viewer'), async (req, res) => {
    try {
      const systemId = parseInt(req.params.systemId, 10);
      if (isNaN(systemId)) return res.status(400).json({ error: 'Invalid systemId' });

      const result = await evaluateSoaQuery(req, systemId, 5000);
      if (result.error) return res.status(result.status || 404).json({ error: result.error });

      const csv = buildSoaCsv(result.framework, result.rows.slice(0, 5000));
      const safeRel = String(result.release || 'latest').replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.framework.toLowerCase()}-soa-system-${systemId}-${safeRel}.csv"`);
      res.send(csv);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.put('/systems/:systemId/assessments/:controlId', workspaceLimiter, requireAuth, requireWorkspace('editor'), async (req, res) => {
    try {
      const systemId = parseInt(req.params.systemId, 10);
      if (isNaN(systemId)) return res.status(400).json({ error: 'Invalid systemId' });

      if (!(await findSystem(req, systemId))) return res.status(404).json({ error: 'System not found' });

      const body = req.body || {};
      const framework = parseFramework(body.framework || req.query.framework);
      const found = findFrameworkControl(framework, body.release || req.query.release, req.params.controlId, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore);
      if (found.error) return res.status(404).json({ error: found.error });
      const control = found.control;

      const status = body.status || 'Not Assessed';
      if (VALID_STATUSES.indexOf(status) === -1) return res.status(400).json({ error: `Invalid status. Allowed: ${VALID_STATUSES.join(', ')}` });

      const riskRating = body.risk_rating ? String(body.risk_rating).trim() : null;
      if (riskRating !== null && VALID_RATINGS.indexOf(riskRating) === -1) return res.status(400).json({ error: `Invalid risk_rating. Allowed: ${VALID_RATINGS.join(', ')}` });

      const assessedRevision = body.assessed_revision !== undefined && body.assessed_revision !== null
        ? Number(body.assessed_revision)
        : (typeof control.revision === 'number' ? control.revision : null);

      await db.query(`
        INSERT INTO grc_assessments (system_id, framework, control_id, status, assessed_revision, owner, risk_rating, notes, evidence_ref, updated_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          status = VALUES(status), assessed_revision = VALUES(assessed_revision),
          owner = VALUES(owner), risk_rating = VALUES(risk_rating),
          notes = VALUES(notes), evidence_ref = VALUES(evidence_ref), updated_by = VALUES(updated_by)
      `, [
        systemId, framework, control.id, status, assessedRevision,
        body.owner ? String(body.owner).trim() : null, riskRating,
        body.notes ? String(body.notes) : null, body.evidence_ref ? String(body.evidence_ref).trim() : null,
        req.user.id,
      ]);

      const saved = await db.query(
        'SELECT * FROM grc_assessments WHERE system_id = ? AND framework = ? AND control_id = ?',
        [systemId, framework, control.id]
      );
      res.json(saved[0]);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  return router;
}

module.exports = { createGrcRouter };