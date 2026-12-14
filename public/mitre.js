(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const mitre = {
    initialized: false,
    listenersBound: false,
    releases: [],
    release: '',
    items: [],
    standards: [],
    standard: '',
    category: '',
    levels: {},
    search: '',
    alpha: '',
    renderLimit: 200,
  };

  function renderStandardCards() {
    const el = document.getElementById('mitreOverview');
    if (!el) return;
    if (!mitre.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>MITRE ATT&CK Enterprise Tactics Overview (click a card to filter)</span>
          <span class="meta-line">${mitre.standard ? 'Filtered: ' + escapeHtml(mitre.standard) + ' (click again to clear)' : 'Showing all tactics'}</span>
        </div>
        <div class="e8-grid">
          ${mitre.standards.map((s) => `
            <div class="e8-card ${mitre.standard === s.code ? 'active' : ''}" data-mstd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;gap:6px;font-weight:700;font-size:0.84rem;">
                <span>${escapeHtml(s.code)}</span>
                <span style="white-space:nowrap;">${s.count} techniques</span>
              </div>
              <div class="meta-line" style="margin-top:4px;line-height:1.35;">${escapeHtml(s.summary || s.name)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    el.querySelectorAll('.e8-card').forEach((card) => {
      card.addEventListener('click', () => {
        const code = card.dataset.mstd;
        mitre.standard = mitre.standard === code ? '' : code;
        document.getElementById('mitreStandardFilter').value = mitre.standard;
        updateCategoryOptions();
        renderStandardCards();
        renderMitreList();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('mitreLevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No domain tags loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (mitre.levels[lvl] === undefined) mitre.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-mlvl="${escapeHtml(lvl)}" ${mitre.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      mitre.levels[e.target.dataset.mlvl] = e.target.checked;
      renderMitreList();
    }));
  }

  function updateCategoryOptions() {
    const meta = mitre.releases.find((r) => r.release === mitre.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !mitre.standard || c.standard === mitre.standard
    );
    const cSel = document.getElementById('mitreCategoryFilter');
    if (!cats.some((c) => c.category === mitre.category)) mitre.category = '';
    cSel.innerHTML = '<option value="">All Categories</option>' + cats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)} (${c.count})</option>`
    ).join('');
    cSel.value = mitre.category;
  }

  async function loadMitreData() {
    document.getElementById('mitreList').innerHTML = '<div class="empty">Loading MITRE ATT&CK techniques...</div>';
    mitre.renderLimit = 200;

    const data = await fetchJson(`/v1/mitre/controls?release=${encodeURIComponent(mitre.release)}&limit=2000`);
    mitre.items = data.results || [];

    const meta = mitre.releases.find((r) => r.release === mitre.release);
    mitre.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('mitreDetails').textContent = meta
      ? `Techniques: ${meta.totalControls} | Tactics: ${mitre.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('mitreStandardFilter');
    const prevStd = mitre.standard;
    sSel.innerHTML = '<option value="">All MITRE Tactics</option>' + mitre.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.code)} — ${escapeHtml(s.name)} (${s.count})</option>`
    ).join('');
    sSel.value = mitre.standards.some((s) => s.code === prevStd) ? prevStd : '';
    mitre.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderStandardCards();
    renderMitreList();
  }

  function renderMitreList() {
    document.getElementById('mitreExportBtn').href =
      `${API_BASE}/v1/mitre/export.csv?release=${encodeURIComponent(mitre.release)}&standard=${encodeURIComponent(mitre.standard)}&category=${encodeURIComponent(mitre.category)}&q=${encodeURIComponent(mitre.search)}`;

    const activeLevels = Object.keys(mitre.levels).filter((l) => mitre.levels[l]);
    const terms = mitre.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = mitre.items.filter((c) => {
      if (mitre.standard && c.standard !== mitre.standard) return false;
      if (mitre.category && c.category !== mitre.category) return false;
      if (activeLevels.length && !activeLevels.some((l) => (c.levels || []).includes(l))) return false;
      if (terms.length) {
        const hay = [c.id, c.standard, c.standardName, c.category, c.section, c.title, c.description, c.guidance, c.references]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });

    const getAlphaText = (c) => c.title || c.description || c.id;
    const listEl = document.getElementById('mitreList');
    applyAlphaBar({
      listEl,
      barId: 'mitreAlphaBar',
      totalUnfiltered: mitre.items.length,
      itemsForCounts: baseFiltered,
      selected: mitre.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        mitre.alpha = nextAlpha;
        mitre.renderLimit = 200;
        renderMitreList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, mitre.alpha, getAlphaText);

    document.getElementById('mitreMatchCount').innerHTML =
      `Showing <b>${Math.min(filtered.length, mitre.renderLimit)}</b> of <b>${filtered.length}</b> matching MITRE ATT&CK techniques`;

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No MITRE ATT&CK techniques match the selected filters.</div>';
      document.getElementById('mitreShowAllBtn').style.display = 'none';
      return;
    }

    listEl.innerHTML = filtered.slice(0, mitre.renderLimit).map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, mitre.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Mitigation &amp; Detection Guidance</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, mitre.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/mitre/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(mitre.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, mitre.search)}</div>
          <div class="stmt-text">${highlightText(c.description, mitre.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    const showBtn = document.getElementById('mitreShowAllBtn');
    showBtn.style.display = filtered.length > mitre.renderLimit ? 'inline-block' : 'none';
    showBtn.textContent = `Show all ${filtered.length} matching MITRE techniques`;
  }

  function bindListenersOnce() {
    if (mitre.listenersBound) return;
    mitre.listenersBound = true;

    document.getElementById('mitreRelease').addEventListener('change', (e) => {
      mitre.release = e.target.value;
      loadMitreData();
    });
    document.getElementById('mitreStandardFilter').addEventListener('change', (e) => {
      mitre.standard = e.target.value;
      updateCategoryOptions();
      renderStandardCards();
      renderMitreList();
    });
    document.getElementById('mitreCategoryFilter').addEventListener('change', (e) => {
      mitre.category = e.target.value;
      renderMitreList();
    });
    document.getElementById('mitreSearch').addEventListener('input', (e) => {
      mitre.search = e.target.value;
      renderMitreList();
    });
    document.getElementById('mitreShowAllBtn').addEventListener('click', () => {
      mitre.renderLimit = 5000;
      renderMitreList();
    });
  }

  window.initMitreTab = async function () {
    bindListenersOnce();
    if (mitre.initialized) return;
    mitre.initialized = true;

    document.getElementById('mitreApiLink').innerHTML =
      `<a href="${API_BASE}/v1/mitre/controls" target="_blank">MITRE JSON API</a>`;

    try {
      const data = await fetchJson('/v1/mitre/releases');
      mitre.releases = data.releases || [];
      const rSel = document.getElementById('mitreRelease');
      if (!mitre.releases.length) {
        document.getElementById('mitreMatchCount').textContent = 'No MITRE data files found';
        document.getElementById('mitreList').innerHTML =
          '<div class="empty">No MITRE dataset files found in <code>data/mitre/</code>.</div>';
        mitre.initialized = false;
        return;
      }
      rSel.innerHTML = mitre.releases.map((r) => `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title || r.release)}</option>`).join('');
      mitre.release = data.latest || mitre.releases[0].release;
      rSel.value = mitre.release;
      await loadMitreData();
    } catch (err) {
      mitre.initialized = false;
      document.getElementById('mitreMatchCount').textContent = 'Failed to load MITRE ATT&CK';
      document.getElementById('mitreList').innerHTML =
        `<div class="empty">Error loading MITRE ATT&CK (${escapeHtml(err.message)}).</div>`;
    }
  };
})();
