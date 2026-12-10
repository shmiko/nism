(function () {
  const { escapeHtml, highlightText, fetchJson } = window.NismHelpers;
  const STATUSES = ['Not Assessed', 'Compliant', 'Partially Compliant', 'Non-Compliant', 'Not Applicable'];
  const RATINGS = ['', 'Low', 'Medium', 'High', 'Extreme'];

  const soa = {
    listenersBound: false, systems: [], systemId: '', framework: 'ISM',
    release: '', releasesCache: {}, items: [], summary: null, maturityFilter: '', renderLimit: 100,
  };

  function statusClass(s) {
    return String(s || 'Not Assessed').toLowerCase().replace(/\s+/g, '-');
  }

  function renderStats() {
    const s = soa.summary;
    const el = document.getElementById('soaStats');
    if (!s) { el.innerHTML = ''; return; }
    const cards = [
      ['Total Scoped', s.totalControls, ''], ['Compliant', s.compliant, '#116329'],
      ['Partial', s.partiallyCompliant, '#7d4e00'], ['Non-Compliant', s.nonCompliant, '#a40e26'],
      ['Not Applicable', s.notApplicable, '#0550ae'], ['Not Assessed', s.notAssessed, '#57606a'],
      ['Needs Review', s.needsReview, s.needsReview > 0 ? '#bf8700' : '#57606a'],
    ];
    el.innerHTML = cards.map((c) =>
      `<div class="stat-card"><div class="stat-val" style="color:${c[2] || 'inherit'}">${c[1]}</div><div class="stat-lbl">${c[0]}</div></div>`
    ).join('');
  }

  async function loadSystems() {
    const data = await fetchJson('/v1/systems');
    soa.systems = data.systems || [];
    const sel = document.getElementById('soaSystem');
    sel.innerHTML = soa.systems.map((sys) =>
      `<option value="${sys.id}">${escapeHtml(sys.name)} (${escapeHtml(sys.classification)})</option>`
    ).join('');
    const preferred = window.currentSoaSystemId && soa.systems.find((sys) => String(sys.id) === String(window.currentSoaSystemId));
    soa.systemId = preferred ? String(preferred.id) : (soa.systems.length ? String(soa.systems[0].id) : '');
    sel.value = soa.systemId;
    window.currentSoaSystemId = soa.systemId;
  }

  async function loadReleasesForFramework() {
    if (!soa.releasesCache[soa.framework]) {
        const endpoints = {
        'PSPF': '/v1/pspf/releases',
        'NIST': '/v1/nist/releases',
        'E8': '/v1/e8/releases',
        'DISP': '/v1/disp/releases',
        'FIPS': '/v1/fips/releases',
        'AESCSF': '/v1/aescsf/releases',
        'NATO': '/v1/nato/releases',
        'ISM': '/v1/releases'
      };
      const endpoint = endpoints[soa.framework] || '/v1/releases';
      const data = await fetchJson(endpoint);
      soa.releasesCache[soa.framework] = data.releases || [];
    }
    const list = soa.releasesCache[soa.framework];
    const rSel = document.getElementById('soaRelease');
    rSel.innerHTML = list.map((r) => `<option value="${escapeHtml(r.release)}">${escapeHtml(r.displayName || r.title || r.release)}</option>`).join('');
    soa.release = rSel.value || '';
  }

  async function loadSoa() {
      window.currentSoaSystemId = soa.systemId;
    if (!soa.systemId || !soa.release) {
      document.getElementById('soaList').innerHTML = '<div class="empty">Create a system above to start assessing controls.</div>';
      return;
    }
    document.getElementById('soaList').innerHTML = '<div class="empty">Loading SoA...</div>';
    document.getElementById('soaMatchCount').textContent = `Loading ${soa.framework}...`;
    soa.renderLimit = 100;
    const scopeOnly = document.getElementById('soaScopeOnly').checked ? 'system' : 'all';
    const data = await fetchJson(
      `/v1/systems/${encodeURIComponent(soa.systemId)}/soa?framework=${encodeURIComponent(soa.framework)}&release=${encodeURIComponent(soa.release)}&scope=${scopeOnly}&limit=5000`
    );
    window.currentSoaFramework = soa.framework;
    if (window.trackCatalogView) {
      const catKey = soa.framework === 'E8'
        ? (soa.release === '2024' ? 'E8' : 'ASD_ESSENTIALS')
        : soa.framework;
      window.trackCatalogView({ catalog: catKey });
    }
    if (window.initRaidForSystem) window.initRaidForSystem(soa.systemId, soa.framework);
    soa.items = data.results || [];
    soa.summary = data.summary;

    const gSel = document.getElementById('soaGuidelineFilter');
    const prev = gSel.value;
    const gSet = Array.from(new Set(soa.items.map((i) => i.guideline).filter(Boolean)));
    const labelMap = {
      PSPF: 'All Domains',
      AESCSF: 'All Domains',
      NIST: 'All Families',
      E8: 'All Strategies',
      FIPS: 'All Standards',
      NATO: 'All NATO Standards',
      DISP: 'All Pillars',
    };
    const label = labelMap[soa.framework] || 'All Guidelines';
    gSel.innerHTML = `<option value="">${label}</option>` + gSet.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
    gSel.value = gSet.includes(prev) ? prev : '';

    renderStats();
    if (window.renderSoaDashboard) window.renderSoaDashboard(soa);
    renderSoaList();
  }

  function getFiltered() {
    const st = document.getElementById('soaStatusFilter').value;
    const gl = document.getElementById('soaGuidelineFilter').value;
    const nr = document.getElementById('soaNeedsReview').checked;
    const q = document.getElementById('soaSearch').value.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];

    return soa.items.filter((item) => {
      if (st && item.assessment.status !== st) return false;
      if (gl && item.guideline !== gl) return false;
      if (soa.maturityFilter && !(item.maturityLevels || []).includes(soa.maturityFilter)) return false;
      if (nr && !item.assessment.needsReview) return false;
      if (terms.length) {
        const hay = [item.id, item.label, item.title, item.guideline, item.section, item.topic, item.description, item.assessment.owner, item.assessment.notes].filter(Boolean).join(' ').toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });
  }

  function renderSoaList() {
    const q = document.getElementById('soaSearch').value;
    const filtered = getFiltered();
    document.getElementById('soaMatchCount').innerHTML = `Showing <b>${Math.min(filtered.length, soa.renderLimit)}</b> of <b>${filtered.length}</b> ${soa.framework} items`;

    const listEl = document.getElementById('soaList');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No items match these filters.</div>';
      document.getElementById('soaShowAllBtn').style.display = 'none';
      return;
    }

    listEl.innerHTML = filtered.slice(0, soa.renderLimit).map((c) => {
      const a = c.assessment;
      const sc = statusClass(a.status);
      const revBadge = a.needsReview ? `<span class="badge review">Needs Review (Assessed Rev ${escapeHtml(a.assessed_revision)} &rarr; ${escapeHtml(c.revision)})</span>` : '';
      const mlBadges = (c.maturityLevels || []).map((m) => `<span class="badge ml">${escapeHtml(m)}</span>`).join(' ');
      const crumb = [c.guideline, c.section, c.topic].filter(Boolean).map(escapeHtml).join(' &rsaquo; ');
      const titleLine = c.title ? `<div style="font-weight:700;margin-bottom:4px;">${highlightText(c.title, q)}</div>` : '';

      return `
        <div class="control-card ${sc}" data-ctrl="${escapeHtml(c.id)}">
          <div class="card-top">
            <span class="ctrl-id">${escapeHtml(c.label || c.id)}</span>
            <span class="badge ${sc}" data-badge>${escapeHtml(a.status)}</span>
            ${revBadge} ${mlBadges}
            <span class="meta-line">Rev: ${escapeHtml(c.revision ?? '-')} &bull; Scope: ${escapeHtml((c.applicability || []).join(', '))}</span>
          </div>
          <div class="breadcrumb">${crumb}</div>
          ${titleLine}
          <div class="stmt-text">${highlightText(c.description, q)}</div>
          <div class="map-strip" data-map-fw="${soa.framework}" data-map-id="${escapeHtml(c.id)}"></div>
          <div class="soa-form">
            <div class="soa-field"><label>Status</label>
              <select class="f-status">${STATUSES.map((s) => `<option value="${s}" ${a.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
            </div>
            <div class="soa-field"><label>Risk Rating</label>
              <select class="f-risk">${RATINGS.map((r) => `<option value="${r}" ${(a.risk_rating || '') === r ? 'selected' : ''}>${r || 'None'}</option>`).join('')}</select>
            </div>
            <div class="soa-field"><label>Owner</label><input type="text" class="f-owner" value="${escapeHtml(a.owner || '')}" placeholder="e.g. Platform Team" /></div>
            <div class="soa-field"><label>Evidence Reference</label><input type="text" class="f-evidence" value="${escapeHtml(a.evidence_ref || '')}" placeholder="Ticket / URL / Doc ID" /></div>
            <div class="soa-field full"><label>Implementation / Justification Notes</label><textarea rows="2" class="f-notes">${escapeHtml(a.notes || '')}</textarea></div>
            <div class="full"><button class="btn primary save-soa-btn" data-id="${escapeHtml(c.id)}">Save Assessment</button><span class="save-msg"></span></div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.save-soa-btn').forEach((btn) => btn.addEventListener('click', saveAssessment));
    const showBtn = document.getElementById('soaShowAllBtn');
    showBtn.style.display = filtered.length > soa.renderLimit ? 'inline-block' : 'none';
    showBtn.textContent = `Show all ${filtered.length} matching items`;
    if (window.hydrateSoaMappings) window.hydrateSoaMappings();
    if (window.refreshRaidCardBadges) window.refreshRaidCardBadges();
  }

  async function saveAssessment(e) {
    const btn = e.target;
    const card = btn.closest('.control-card');
    const id = btn.dataset.id;
    const msg = card.querySelector('.save-msg');
    msg.textContent = 'Saving...';
    msg.style.color = '#656d76';

    const payload = {
      framework: soa.framework, release: soa.release,
      status: card.querySelector('.f-status').value,
      risk_rating: card.querySelector('.f-risk').value || null,
      owner: card.querySelector('.f-owner').value.trim() || null,
      evidence_ref: card.querySelector('.f-evidence').value.trim() || null,
      notes: card.querySelector('.f-notes').value || null,
    };

    try {
      const saved = await fetchJson(`/v1/systems/${encodeURIComponent(soa.systemId)}/assessments/${encodeURIComponent(id)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const item = soa.items.find((i) => i.id === id);
      if (item) {
        item.assessment = {
          status: saved.status, assessed_revision: saved.assessed_revision, needsReview: false,
          owner: saved.owner, risk_rating: saved.risk_rating, notes: saved.notes,
          evidence_ref: saved.evidence_ref, updated_at: saved.updated_at,
        };
      }
      const sc = statusClass(saved.status);
      card.className = 'control-card ' + sc;
      const badge = card.querySelector('[data-badge]');
      badge.className = 'badge ' + sc;
      badge.textContent = saved.status;
      msg.textContent = 'Saved!';
      msg.style.color = '#116329';

      const scopeOnly = document.getElementById('soaScopeOnly').checked ? 'system' : 'all';
      const fresh = await fetchJson(`/v1/systems/${encodeURIComponent(soa.systemId)}/soa?framework=${encodeURIComponent(soa.framework)}&release=${encodeURIComponent(soa.release)}&scope=${scopeOnly}&limit=1`);
      soa.summary = fresh.summary;
      renderStats();
      if (window.renderSoaDashboard) window.renderSoaDashboard(soa);
    } catch (err) {
      msg.textContent = 'Error: ' + err.message;
      msg.style.color = '#a40e26';
    }
  }

  function exportSoaCsv() {
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
    const rows = getFiltered();
    const lines = ['Framework,ID,Label,Title,Revision,FamilyOrGuideline,Section,Topic,Status,AssessedRevision,NeedsReview,RiskRating,Owner,EvidenceRef,Notes,Description'];
    rows.forEach((c) => {
      const a = c.assessment;
      lines.push([soa.framework, c.id, c.label || c.id, c.title || '', c.revision, c.guideline, c.section, c.topic, a.status, a.assessed_revision, a.needsReview, a.risk_rating, a.owner, a.evidence_ref, a.notes, c.description].map(esc).join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${soa.framework.toLowerCase()}-soa-system-${soa.systemId}-${soa.release}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function bindListenersOnce() {
    if (soa.listenersBound) return;
    soa.listenersBound = true;
    document.getElementById('soaSystem').addEventListener('change', (e) => { soa.systemId = e.target.value; loadSoa(); });
    document.getElementById('soaFramework').addEventListener('change', async (e) => {
      soa.framework = e.target.value;
      soa.maturityFilter = '';
      await loadReleasesForFramework();
      await loadSoa();
    });
    document.getElementById('soaRelease').addEventListener('change', (e) => { soa.release = e.target.value; loadSoa(); });
    document.getElementById('soaScopeOnly').addEventListener('change', loadSoa);
    ['soaStatusFilter', 'soaGuidelineFilter', 'soaNeedsReview'].forEach((id) => document.getElementById(id).addEventListener('change', renderSoaList));
    document.getElementById('soaSearch').addEventListener('input', () => { soa.renderLimit = 100; renderSoaList(); });
    document.getElementById('soaShowAllBtn').addEventListener('click', () => { soa.renderLimit = 5000; renderSoaList(); });
    document.getElementById('soaExportBtn').addEventListener('click', exportSoaCsv);

    document.getElementById('toggleNewSysBtn').addEventListener('click', () => {
      const box = document.getElementById('newSysBox');
      box.style.display = box.style.display === 'none' ? 'flex' : 'none';
    });
    document.getElementById('createSysBtn').addEventListener('click', async () => {
      const name = document.getElementById('newSysName').value.trim();
      if (!name) return;
      const created = await fetchJson('/v1/systems', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, classification: document.getElementById('newSysClass').value, description: document.getElementById('newSysDesc').value.trim() }),
      });
      soa.systemId = String(created.id);
      document.getElementById('newSysName').value = '';
      document.getElementById('newSysDesc').value = '';
      document.getElementById('newSysBox').style.display = 'none';
      await loadSystems();
      await loadSoa();
    });
  }

  window.toggleSoaMaturityFilter = function (ml) {
    soa.maturityFilter = soa.maturityFilter === ml ? '' : ml;
    if (window.renderSoaDashboard) window.renderSoaDashboard(soa);
    renderSoaList();
  };

  async function applyPendingSoaTarget() {
    const target = window.pendingSoaTarget;
    if (!target || !soa.systemId) return;
    window.pendingSoaTarget = null;

    const targetFw = String(target.framework || 'ISM').toUpperCase();
    const fwSel = document.getElementById('soaFramework');
    const relSel = document.getElementById('soaRelease');

    let needReload = false;
    if (fwSel && soa.framework !== targetFw) {
      soa.framework = targetFw;
      fwSel.value = targetFw;
      soa.maturityFilter = '';
      await loadReleasesForFramework();
      needReload = true;
    }

    if (target.release && relSel && Array.from(relSel.options).some((o) => o.value === target.release)) {
      if (soa.release !== target.release) {
        soa.release = target.release;
        relSel.value = target.release;
        needReload = true;
      }
    }

    // Clear checklist filters so the targeted control isn't hidden
    document.getElementById('soaStatusFilter').value = '';
    document.getElementById('soaGuidelineFilter').value = '';
    document.getElementById('soaNeedsReview').checked = false;
    soa.maturityFilter = '';

    if (needReload) {
      await loadSoa();
    }

    if (target.controlId) {
      const want = String(target.controlId).trim().toUpperCase();
      const existsInCurrent = soa.items.some((it) =>
        String(it.id || '').toUpperCase() === want || String(it.label || '').toUpperCase() === want
      );
      const scopeCb = document.getElementById('soaScopeOnly');
      if (!existsInCurrent && scopeCb && scopeCb.checked) {
        scopeCb.checked = false;
        await loadSoa();
      }
      const searchEl = document.getElementById('soaSearch');
      if (searchEl) {
        searchEl.value = target.controlId;
        soa.renderLimit = 100;
        renderSoaList();
      }
      const firstCard = document.querySelector('#soaList .control-card');
      if (firstCard) {
        firstCard.classList.add('soa-highlight-pulse');
        firstCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => firstCard.classList.remove('soa-highlight-pulse'), 2200);
      }
    }
  }

  window.openControlInSoa = function (target) {
    window.pendingSoaTarget = target || null;
    if (window.switchGrcTab) {
      window.switchGrcTab('soa');
    }
  };

  window.loadSoaWorkspace = async function () {
    bindListenersOnce();
    await loadSystems();
    await loadReleasesForFramework();
    await loadSoa();
    await applyPendingSoaTarget();
  };

  window.resetSoaWorkspace = function () {
    soa.systems = [];
    soa.systemId = '';
    soa.items = [];
    soa.summary = null;
    soa.maturityFilter = '';
    document.getElementById('soaList').innerHTML = '';
    document.getElementById('soaStats').innerHTML = '';
    const dash = document.getElementById('soaDashboard');
    if (window.clearRaidUi) window.clearRaidUi();
    if (dash) dash.innerHTML = '';
  };
})();