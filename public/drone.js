(function () {
  const { escapeHtml, fetchJson, initDroneAuth } = window.DroneHelpers;
  const STATUSES = ['Not Assessed', 'Compliant', 'Partially Compliant', 'Non-Compliant', 'Not Applicable'];
  const RATINGS = ['', 'Low', 'Medium', 'High', 'Extreme'];

  const dState = { bound: false, user: null, assets: [], droneId: '', drone: null, summary: null, items: [] };

  function statusClass(s) {
    return String(s || 'Not Assessed').toLowerCase().replace(/\s+/g, '-');
  }

  function renderStatsAndBar() {
    const s = dState.summary;
    const statsEl = document.getElementById('droneStats');
    const barEl = document.getElementById('droneProgressBar');
    if (!s) { statsEl.innerHTML = ''; barEl.innerHTML = ''; return; }

    const cards = [
      ['Total Controls', s.totalControls, ''], ['Compliant', s.compliant, '#116329'],
      ['Partial', s.partiallyCompliant, '#7d4e00'], ['Non-Compliant', s.nonCompliant, '#a40e26'],
      ['Not Applicable', s.notApplicable, '#0550ae'], ['Not Assessed', s.notAssessed, '#57606a'],
    ];
    statsEl.innerHTML = cards.map((c) =>
      `<div class="stat-card"><div class="stat-val" style="color:${c[2] || 'inherit'}">${c[1]}</div><div class="stat-lbl">${c[0]}</div></div>`
    ).join('');

    const applicable = s.totalControls - s.notApplicable;
    const compPct = applicable > 0 ? Math.round((s.compliant / applicable) * 100) : 0;
    const assPct = s.totalControls > 0 ? Math.round(((s.totalControls - s.notAssessed) / s.totalControls) * 100) : 0;
    const w = (n) => s.totalControls > 0 ? ((n / s.totalControls) * 100).toFixed(2) : 0;

    barEl.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>Aircraft Readiness: <b>${compPct}%</b> Compliant (excluding N/A) &bull; <b>${assPct}%</b> Assessed</span>
        </div>
        <div class="seg-bar">
          <div style="width:${w(s.compliant)}%;background:#1a7f37;"></div>
          <div style="width:${w(s.partiallyCompliant)}%;background:#bf8700;"></div>
          <div style="width:${w(s.nonCompliant)}%;background:#cf222e;"></div>
          <div style="width:${w(s.notApplicable)}%;background:#0969da;"></div>
          <div style="width:${w(s.notAssessed)}%;background:#d0d7de;"></div>
        </div>
      </div>
    `;
  }

  async function loadAssets() {
    const data = await fetchJson('/v1/drone/assets');
    dState.assets = data.assets || [];
    const sel = document.getElementById('droneSelect');
    sel.innerHTML = dState.assets.map((a) =>
      `<option value="${a.id}">${escapeHtml(a.name)}${a.registration_id ? ' (' + escapeHtml(a.registration_id) + ')' : ''}</option>`
    ).join('');
    if (!dState.droneId || !dState.assets.some((a) => String(a.id) === dState.droneId)) {
      dState.droneId = dState.assets.length ? String(dState.assets[0].id) : '';
    }
    sel.value = dState.droneId;
  }

  async function loadCompliance() {
    if (!dState.droneId) {
      dState.items = [];
      dState.summary = null;
      document.getElementById('droneSpecs').textContent = 'No aircraft added yet — click "+ Add Aircraft" above.';
      renderStatsAndBar();
      document.getElementById('droneList').innerHTML = '<div class="empty">Add a drone/UAS platform above to begin ISO 21384-3 &amp; cyber compliance assessments.</div>';
      document.getElementById('droneMatchCount').textContent = '';
      return;
    }

    document.getElementById('droneList').innerHTML = '<div class="empty">Loading compliance checklist...</div>';
    document.getElementById('droneMatchCount').textContent = 'Loading aircraft checklist...';
    try {
      const data = await fetchJson(`/v1/drone/assets/${encodeURIComponent(dState.droneId)}/compliance`);
      dState.drone = data.drone;
      dState.summary = data.summary;
      dState.items = data.results || [];

      const d = data.drone;
      document.getElementById('droneSpecs').textContent =
        `Reg: ${d.registration_id || '-'} | Model: ${d.manufacturer_model || '-'} | Op: ${d.op_category} | GCS: ${d.gcs_type || '-'} | C2: ${d.c2_encryption || '-'} | FW: ${d.firmware_version || '-'}`;

      const catSel = document.getElementById('dCatFilter');
      const prevCat = catSel.value;
      const cats = Array.from(new Set(dState.items.map((i) => i.category).filter(Boolean)));
      catSel.innerHTML = '<option value="">All Categories</option>' + cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
      catSel.value = cats.includes(prevCat) ? prevCat : '';

      renderStatsAndBar();
      renderList();
    } catch (err) {
      document.getElementById('droneMatchCount').textContent = 'Failed to load checklist';
      document.getElementById('droneList').innerHTML = `<div class="empty">Error loading compliance checklist: ${escapeHtml(err.message)}</div>`;
    }
  }

  function getFiltered() {
    const src = document.getElementById('dSourceFilter').value;
    const cat = document.getElementById('dCatFilter').value;
    const st = document.getElementById('dStatusFilter').value;
    const q = document.getElementById('dSearch').value.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];

    return dState.items.filter((c) => {
      if (src && c.source !== src) return false;
      if (cat && c.category !== cat) return false;
      if (st && c.assessment.status !== st) return false;
      if (terms.length) {
        const hay = [c.control_code, c.source, c.category, c.title, c.description, c.assessment.owner, c.assessment.notes].filter(Boolean).join(' ').toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });
  }

  function renderList() {
    const filtered = getFiltered();
    document.getElementById('droneMatchCount').innerHTML = `Showing <b>${filtered.length}</b> of <b>${dState.items.length}</b> controls`;
    const listEl = document.getElementById('droneList');
    if (!filtered.length) { listEl.innerHTML = '<div class="empty">No controls match these filters.</div>'; return; }

    listEl.innerHTML = filtered.map((c) => {
      const a = c.assessment;
      const sc = statusClass(a.status);
      const canDelete = (!c.isShared || (dState.user && dState.user.role === 'admin'));
      const delBtn = canDelete ? `<button class="btn del-dctrl-btn" data-cid="${c.id}" style="padding:2px 8px;font-size:0.76rem;color:#cf222e;">Delete Control</button>` : '';
      const guidHtml = c.guidance ? `<details style="margin-top:6px;"><summary style="cursor:pointer;font-size:0.83rem;color:var(--muted);font-weight:600;">Guidance / Verification</summary><div class="stmt-text" style="margin-top:4px;color:var(--muted);">${escapeHtml(c.guidance)}</div></details>` : '';

      return `
        <div class="control-card ${sc}">
          <div class="card-top">
            <span class="ctrl-id">${escapeHtml(c.control_code)}</span>
            <span class="badge ${sc}" data-badge>${escapeHtml(a.status)}</span>
            <span class="badge ml">${escapeHtml(c.source)}</span>
            <span class="badge original">${escapeHtml(c.category)}</span>
            ${delBtn}
          </div>
          <div style="font-weight:700;margin-bottom:4px;">${escapeHtml(c.title)}</div>
          <div class="stmt-text">${escapeHtml(c.description)}</div>
          ${guidHtml}
          <div class="soa-form">
            <div class="soa-field"><label>Status</label>
              <select class="f-status">${STATUSES.map((s) => `<option value="${s}" ${a.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
            </div>
            <div class="soa-field"><label>Risk Rating</label>
              <select class="f-risk">${RATINGS.map((r) => `<option value="${r}" ${(a.risk_rating || '') === r ? 'selected' : ''}>${r || 'None'}</option>`).join('')}</select>
            </div>
            <div class="soa-field"><label>Owner</label><input type="text" class="f-owner" value="${escapeHtml(a.owner || '')}" placeholder="e.g. Chief Pilot" /></div>
            <div class="soa-field"><label>Evidence Reference</label><input type="text" class="f-evidence" value="${escapeHtml(a.evidence_ref || '')}" placeholder="Flight Log / SOP / Doc" /></div>
            <div class="soa-field full"><label>Notes / Mitigations</label><textarea rows="2" class="f-notes">${escapeHtml(a.notes || '')}</textarea></div>
            <div class="full"><button class="btn primary save-da-btn" data-cid="${c.id}">Save Assessment</button><span class="save-msg"></span></div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.save-da-btn').forEach((btn) => btn.addEventListener('click', saveAssessment));
    listEl.querySelectorAll('.del-dctrl-btn').forEach((btn) => btn.addEventListener('click', async () => {
      if (!window.confirm('Delete this control from the Drone library?')) return;
      await fetchJson('/v1/drone/controls/' + btn.dataset.cid, { method: 'DELETE' });
      await loadCompliance();
    }));
  }

  async function saveAssessment(e) {
    const btn = e.target;
    const card = btn.closest('.control-card');
    const cid = Number(btn.dataset.cid);
    const msg = card.querySelector('.save-msg');
    msg.textContent = 'Saving...';

    try {
      const saved = await fetchJson(`/v1/drone/assets/${encodeURIComponent(dState.droneId)}/assessments/${cid}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: card.querySelector('.f-status').value,
          risk_rating: card.querySelector('.f-risk').value || null,
          owner: card.querySelector('.f-owner').value.trim() || null,
          evidence_ref: card.querySelector('.f-evidence').value.trim() || null,
          notes: card.querySelector('.f-notes').value || null,
        }),
      });
      const item = dState.items.find((i) => i.id === cid);
      if (item) {
        item.assessment = { status: saved.status, risk_rating: saved.risk_rating, owner: saved.owner, evidence_ref: saved.evidence_ref, notes: saved.notes };
      }
      const sc = statusClass(saved.status);
      card.className = 'control-card ' + sc;
      const badge = card.querySelector('[data-badge]');
      badge.className = 'badge ' + sc;
      badge.textContent = saved.status;
      msg.textContent = 'Saved!';
      msg.style.color = '#116329';

      const fresh = await fetchJson(`/v1/drone/assets/${encodeURIComponent(dState.droneId)}/compliance`);
      dState.summary = fresh.summary;
      renderStatsAndBar();
    } catch (err) {
      msg.textContent = 'Error: ' + err.message;
      msg.style.color = '#cf222e';
    }
  }

  function exportCsv() {
    if (!dState.drone) return;
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
    const lines = ['Aircraft,Registration,Code,Source,Category,Title,Status,RiskRating,Owner,EvidenceRef,Notes,Description'];
    getFiltered().forEach((c) => {
      const a = c.assessment;
      lines.push([dState.drone.name, dState.drone.registration_id, c.control_code, c.source, c.category, c.title, a.status, a.risk_rating, a.owner, a.evidence_ref, a.notes, c.description].map(esc).join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `drone-compliance-${dState.drone.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function bindOnce() {
    if (dState.bound) return;
    dState.bound = true;

    document.getElementById('droneSelect').addEventListener('change', (e) => { dState.droneId = e.target.value; loadCompliance(); });
    document.getElementById('toggleNewDroneBtn').addEventListener('click', () => {
      const b = document.getElementById('newDroneBox');
      b.style.display = b.style.display === 'none' ? 'block' : 'none';
    });
    document.getElementById('createDroneBtn').addEventListener('click', async () => {
      const name = document.getElementById('ndName').value.trim();
      if (!name) return;
      try {
        const created = await fetchJson('/v1/drone/assets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            registration_id: document.getElementById('ndReg').value.trim(),
            manufacturer_model: document.getElementById('ndModel').value.trim(),
            op_category: document.getElementById('ndOpCat').value,
            gcs_type: document.getElementById('ndGcs').value.trim(),
            c2_encryption: document.getElementById('ndC2').value.trim(),
            firmware_version: document.getElementById('ndFw').value.trim(),
          }),
        });
        dState.droneId = String(created.id);
        ['ndName', 'ndReg', 'ndModel', 'ndGcs', 'ndC2', 'ndFw'].forEach((id) => { document.getElementById(id).value = ''; });
        document.getElementById('newDroneBox').style.display = 'none';
        await loadAssets();
        await loadCompliance();
      } catch (err) {
        window.alert('Failed to save aircraft: ' + err.message);
      }
    });
    document.getElementById('deleteDroneBtn').addEventListener('click', async () => {
      if (!dState.droneId || !window.confirm('Delete this aircraft and all its assessments?')) return;
      try {
        await fetchJson('/v1/drone/assets/' + encodeURIComponent(dState.droneId), { method: 'DELETE' });
        dState.droneId = '';
        await loadAssets();
        await loadCompliance();
      } catch (err) {
        window.alert('Failed to delete aircraft: ' + err.message);
      }
    });
    ['dSourceFilter', 'dCatFilter', 'dStatusFilter'].forEach((id) => document.getElementById(id).addEventListener('change', renderList));
    document.getElementById('dSearch').addEventListener('input', renderList);
    document.getElementById('dExportBtn').addEventListener('click', exportCsv);
    window.bindDroneImporter(loadCompliance);
  }

  window.loadDroneWorkspace = async function (user) {
    dState.user = user;
    bindOnce();
    try {
      await loadAssets();
      await loadCompliance();
    } catch (err) {
      document.getElementById('droneMatchCount').textContent = 'Failed to load drone fleet';
      document.getElementById('droneList').innerHTML = `<div class="empty">Error loading drone fleet data: ${escapeHtml(err.message)}</div>`;
    }
  };

  window.resetDroneWorkspace = function () {
    dState.assets = [];
    dState.droneId = '';
    dState.items = [];
    dState.summary = null;
  };

  initDroneAuth();
})();