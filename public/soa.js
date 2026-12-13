(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination } = window.NismHelpers;
  const STATUSES = ['Not Assessed', 'Compliant', 'Partially Compliant', 'Non-Compliant', 'Not Applicable'];
  const RATINGS = ['', 'Low', 'Medium', 'High', 'Extreme'];

  const soa = {
    listenersBound: false,
    systems: [],
    systemId: '',
    framework: 'ISM',
    release: '',
    releasesCache: {},
    items: [],
    summary: null,
    maturitySummary: null,
    guidelineBreakdown: null,
    maturityFilter: '',
    limit: 50,
    offset: 0,
    totalMatched: 0,
    controller: null,
    searchTimer: null,
    filterTimer: null,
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

  function buildSoaQueryParams(opts) {
    const o = opts || {};
    const scopeOnly = document.getElementById('soaScopeOnly').checked ? 'system' : 'all';
    const st = document.getElementById('soaStatusFilter').value;
    const gl = document.getElementById('soaGuidelineFilter').value;
    const nr = document.getElementById('soaNeedsReview').checked;
    const q = document.getElementById('soaSearch').value.trim();

    const params = new URLSearchParams();
    params.set('framework', soa.framework);
    params.set('release', soa.release);
    params.set('scope', scopeOnly);
    if (!o.forExport) {
      params.set('limit', String(o.limit !== undefined ? o.limit : soa.limit));
      params.set('offset', String(o.offset !== undefined ? o.offset : soa.offset));
    }
    if (st) params.set('status', st);
    if (gl) {
      params.set('guideline', gl);
      params.set('exactGuideline', 'true');
    }
    if (soa.maturityFilter) params.set('maturity', soa.maturityFilter);
    if (nr) params.set('needsReview', 'true');
    if (q) params.set('q', q);
    return params;
  }

  function scheduleReload(resetOffset) {
    if (resetOffset) soa.offset = 0;
    if (soa.filterTimer) clearTimeout(soa.filterTimer);
    soa.filterTimer = setTimeout(() => {
      loadSoa().catch((err) => {
        if (err && err.name === 'AbortError') return;
        document.getElementById('soaList').innerHTML = `<div class="empty">Error loading SoA: ${escapeHtml(err.message)}</div>`;
      });
    }, 30);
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
        'IRAP': '/v1/irap/releases',
        'SOC2': '/v1/soc2/releases',
        'CPS234': '/v1/cps234/releases',
        'ISO': '/v1/iso/releases',
        'ZTA': '/v1/zta/releases',
        'ASVS': '/v1/asvs/releases',
        'CIS': '/v1/cis/releases',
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
      renderPagination(document.getElementById('soaPager'), { total: 0 });
      return;
    }

    if (soa.controller) soa.controller.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    soa.controller = controller;
    const reqOpts = controller ? { signal: controller.signal } : {};

    document.getElementById('soaList').innerHTML = '<div class="empty">Loading SoA...</div>';
    document.getElementById('soaMatchCount').textContent = `Loading ${soa.framework}...`;

    const params = buildSoaQueryParams();
    const data = await fetchJson(`/v1/systems/${encodeURIComponent(soa.systemId)}/soa?${params.toString()}`, reqOpts);
    if (soa.controller !== controller) return;

    window.currentSoaFramework = soa.framework;
    if (window.trackCatalogView) {
      const catKey = soa.framework === 'E8'
        ? (soa.release === '2024' ? 'E8' : 'ASD_ESSENTIALS')
        : soa.framework;
      window.trackCatalogView({ catalog: catKey });
    }
    if (window.initRaidForSystem) window.initRaidForSystem(soa.systemId, soa.framework);

    soa.items = data.results || [];
    soa.summary = data.summary || null;
    soa.maturitySummary = data.maturitySummary || null;
    soa.guidelineBreakdown = data.guidelineBreakdown || null;
    soa.totalMatched = Number(data.totalMatched) || 0;

    const gSel = document.getElementById('soaGuidelineFilter');
    const prev = gSel.value;
    const gSet = Array.isArray(data.guidelines) && data.guidelines.length
      ? data.guidelines
      : Array.from(new Set(soa.items.map((i) => i.guideline).filter(Boolean)));
    const labelMap = {
      PSPF: 'All Domains',
      AESCSF: 'All Domains',
      NIST: 'All Families',
      E8: 'All Strategies',
      FIPS: 'All Standards',
      NATO: 'All NATO Standards',
      IRAP: 'All IRAP Stages',
      SOC2: 'All TSC Series',
      CPS234: 'All CPS 234 Parts',
      ISO: 'All Themes / Clauses',
      DISP: 'All Pillars',
    };
    const label = labelMap[soa.framework] || 'All Guidelines';
    gSel.innerHTML = `<option value="">${escapeHtml(label)}</option>` + gSet.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
    gSel.value = gSet.includes(prev) ? prev : '';

    renderStats();
    if (window.renderSoaDashboard) window.renderSoaDashboard(soa);
    renderSoaList();
  }

  function renderSoaList() {
    const q = document.getElementById('soaSearch').value;
    const total = soa.totalMatched;
    const shownCount = soa.items.length;
    const startNum = total > 0 ? soa.offset + 1 : 0;
    const endNum = soa.offset + shownCount;

    document.getElementById('soaMatchCount').innerHTML = total > 0
      ? `Showing <b>${startNum.toLocaleString()}&ndash;${endNum.toLocaleString()}</b> of <b>${total.toLocaleString()}</b> ${escapeHtml(soa.framework)} items`
      : `Showing <b>0</b> ${escapeHtml(soa.framework)} items`;

    const listEl = document.getElementById('soaList');
    const pagerEl = document.getElementById('soaPager');

    if (!soa.items.length) {
      listEl.innerHTML = '<div class="empty">No items match these filters.</div>';
      renderPagination(pagerEl, { total: 0 });
      return;
    }

    listEl.innerHTML = soa.items.map((c) => {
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
          <div class="map-strip" data-map-fw="${escapeHtml(soa.framework)}" data-map-id="${escapeHtml(c.id)}"></div>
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

    renderPagination(pagerEl, {
      total,
      limit: soa.limit,
      offset: soa.offset,
      itemLabel: `${soa.framework} items`,
      onPageChange: (nextOffset) => {
        soa.offset = nextOffset;
        loadSoa().then(() => window.scrollTo({ top: 0, behavior: 'smooth' })).catch(() => {});
      },
      onLimitChange: (nextLimit) => {
        soa.limit = nextLimit;
        soa.offset = 0;
        loadSoa().catch(() => {});
      },
    });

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
      soa.maturitySummary = fresh.maturitySummary || soa.maturitySummary;
      soa.guidelineBreakdown = fresh.guidelineBreakdown || soa.guidelineBreakdown;
      renderStats();
      if (window.renderSoaDashboard) window.renderSoaDashboard(soa);
    } catch (err) {
      msg.textContent = 'Error: ' + err.message;
      msg.style.color = '#a40e26';
    }
  }

  async function exportSoaCsv() {
    if (!soa.systemId || !soa.release) return;
    const btn = document.getElementById('soaExportBtn');
    const origLabel = btn ? btn.textContent : 'Export SoA CSV';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Exporting...';
    }
    try {
      const params = buildSoaQueryParams({ forExport: true });
      const headers = { 'X-NISM-Session': 'cookie' };
      const token = localStorage.getItem('nism_signed_in');

      const res = await fetch(`${API_BASE}/v1/systems/${encodeURIComponent(soa.systemId)}/soa/export.csv?${params.toString()}`, { headers, credentials: 'same-origin' });
      if (res.status === 401 && token) {
        localStorage.removeItem('nism_signed_in');
        window.dispatchEvent(new CustomEvent('nism:session-expired'));
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || ('HTTP ' + res.status));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${soa.framework.toLowerCase()}-soa-system-${soa.systemId}-${soa.release}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      document.getElementById('soaMatchCount').textContent = 'Export error: ' + err.message;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = origLabel;
      }
    }
  }

  function bindListenersOnce() {
    if (soa.listenersBound) return;
    soa.listenersBound = true;
    document.getElementById('soaSystem').addEventListener('change', (e) => {
      soa.systemId = e.target.value;
      soa.offset = 0;
      loadSoa();
    });
    document.getElementById('soaFramework').addEventListener('change', async (e) => {
      soa.framework = e.target.value;
      soa.maturityFilter = '';
      soa.offset = 0;
      await loadReleasesForFramework();
      await loadSoa();
    });
    document.getElementById('soaRelease').addEventListener('change', (e) => {
      soa.release = e.target.value;
      soa.offset = 0;
      loadSoa();
    });
    document.getElementById('soaScopeOnly').addEventListener('change', () => scheduleReload(true));
    ['soaStatusFilter', 'soaGuidelineFilter', 'soaNeedsReview'].forEach((id) =>
      document.getElementById(id).addEventListener('change', () => scheduleReload(true))
    );
    document.getElementById('soaSearch').addEventListener('input', () => {
      soa.offset = 0;
      if (soa.searchTimer) clearTimeout(soa.searchTimer);
      soa.searchTimer = setTimeout(() => {
        loadSoa().catch(() => {});
      }, 220);
    });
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
      soa.offset = 0;
      document.getElementById('newSysName').value = '';
      document.getElementById('newSysDesc').value = '';
      document.getElementById('newSysBox').style.display = 'none';
      await loadSystems();
      await loadSoa();
    });
  }

  window.toggleSoaMaturityFilter = function (ml) {
    soa.maturityFilter = soa.maturityFilter === ml ? '' : ml;
    soa.offset = 0;
    loadSoa().catch(() => {});
  };

  async function applyPendingSoaTarget() {
    const target = window.pendingSoaTarget;
    if (!target || !soa.systemId) return;
    window.pendingSoaTarget = null;

    const targetFw = String(target.framework || 'ISM').toUpperCase();
    const fwSel = document.getElementById('soaFramework');
    const relSel = document.getElementById('soaRelease');

    if (fwSel && soa.framework !== targetFw) {
      soa.framework = targetFw;
      fwSel.value = targetFw;
      soa.maturityFilter = '';
      await loadReleasesForFramework();
    }

    if (target.release && relSel && Array.from(relSel.options).some((o) => o.value === target.release)) {
      if (soa.release !== target.release) {
        soa.release = target.release;
        relSel.value = target.release;
      }
    }

    // Clear checklist filters so the targeted control isn't hidden
    document.getElementById('soaStatusFilter').value = '';
    document.getElementById('soaGuidelineFilter').value = '';
    document.getElementById('soaNeedsReview').checked = false;
    soa.maturityFilter = '';
    soa.offset = 0;

    const searchEl = document.getElementById('soaSearch');
    if (searchEl && target.controlId) {
      searchEl.value = target.controlId;
    }

    await loadSoa();

    if (target.controlId && soa.totalMatched === 0) {
      const scopeCb = document.getElementById('soaScopeOnly');
      if (scopeCb && scopeCb.checked) {
        scopeCb.checked = false;
        await loadSoa();
      }
    }

    const firstCard = document.querySelector('#soaList .control-card');
    if (firstCard) {
      firstCard.classList.add('soa-highlight-pulse');
      firstCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => firstCard.classList.remove('soa-highlight-pulse'), 2200);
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
    if (window.pendingSoaTarget) {
      await applyPendingSoaTarget();
    } else {
      await loadSoa();
    }
  };

  window.resetSoaWorkspace = function () {
    soa.systems = [];
    soa.systemId = '';
    soa.items = [];
    soa.summary = null;
    soa.maturitySummary = null;
    soa.guidelineBreakdown = null;
    soa.maturityFilter = '';
    soa.offset = 0;
    soa.totalMatched = 0;
    document.getElementById('soaList').innerHTML = '';
    document.getElementById('soaStats').innerHTML = '';
    renderPagination(document.getElementById('soaPager'), { total: 0 });
    const dash = document.getElementById('soaDashboard');
    if (window.clearRaidUi) window.clearRaidUi();
    if (dash) dash.innerHTML = '';
  };
})();