(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const nato = {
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
    const el = document.getElementById('natoOverview');
    if (!el) return;
    if (!nato.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>NATO Standards, DCS &amp; Directives Overview (click a card to filter)</span>
          <span class="meta-line">${nato.standard ? 'Filtered: ' + escapeHtml(nato.standard) + ' (click again to clear)' : 'Showing all NATO pillars'}</span>
        </div>
        <div class="e8-grid">
          ${nato.standards.map((s) => `
            <div class="e8-card ${nato.standard === s.code ? 'active' : ''}" data-nstd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;gap:6px;font-weight:700;font-size:0.84rem;">
                <span>${escapeHtml(s.code)}</span>
                <span style="white-space:nowrap;">${s.count} items</span>
              </div>
              <div class="meta-line" style="margin-top:4px;line-height:1.35;">${escapeHtml(s.summary || s.name)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    el.querySelectorAll('.e8-card').forEach((card) => {
      card.addEventListener('click', () => {
        const code = card.dataset.nstd;
        nato.standard = nato.standard === code ? '' : code;
        document.getElementById('natoStandardFilter').value = nato.standard;
        updateCategoryOptions();
        renderStandardCards();
        renderNatoList();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('natoLevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No level tags loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (nato.levels[lvl] === undefined) nato.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-nlvl="${escapeHtml(lvl)}" ${nato.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      nato.levels[e.target.dataset.nlvl] = e.target.checked;
      renderNatoList();
    }));
  }

  function updateCategoryOptions() {
    const meta = nato.releases.find((r) => r.release === nato.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !nato.standard || c.standard === nato.standard
    );
    const cSel = document.getElementById('natoCategoryFilter');
    if (!cats.some((c) => c.category === nato.category)) nato.category = '';
    cSel.innerHTML = '<option value="">All Categories</option>' + cats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)} (${c.count})</option>`
    ).join('');
    cSel.value = nato.category;
  }

  async function loadNatoData() {
    document.getElementById('natoList').innerHTML = '<div class="empty">Loading NATO requirements...</div>';
    nato.renderLimit = 200;

    const data = await fetchJson(`/v1/nato/controls?release=${encodeURIComponent(nato.release)}&limit=2000`);
    nato.items = data.results || [];

    const meta = nato.releases.find((r) => r.release === nato.release);
    nato.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('natoDetails').textContent = meta
      ? `Requirements: ${meta.totalControls} | Pillars: ${nato.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('natoStandardFilter');
    const prevStd = nato.standard;
    sSel.innerHTML = '<option value="">All NATO Standards &amp; Directives</option>' + nato.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.code)} (${s.count})</option>`
    ).join('');
    sSel.value = nato.standards.some((s) => s.code === prevStd) ? prevStd : '';
    nato.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderStandardCards();
    renderNatoList();
  }

  function renderNatoList() {
    document.getElementById('natoExportBtn').href =
      `${API_BASE}/v1/nato/export.csv?release=${encodeURIComponent(nato.release)}&standard=${encodeURIComponent(nato.standard)}&category=${encodeURIComponent(nato.category)}&q=${encodeURIComponent(nato.search)}`;

    const activeLevels = Object.keys(nato.levels).filter((l) => nato.levels[l]);
    const terms = nato.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = nato.items.filter((c) => {
      if (nato.standard && c.standard !== nato.standard) return false;
      if (nato.category && c.category !== nato.category) return false;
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
    const listEl = document.getElementById('natoList');
    applyAlphaBar({
      listEl,
      barId: 'natoAlphaBar',
      totalUnfiltered: nato.items.length,
      itemsForCounts: baseFiltered,
      selected: nato.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        nato.alpha = nextAlpha;
        nato.renderLimit = 200;
        renderNatoList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, nato.alpha, getAlphaText);

    document.getElementById('natoMatchCount').innerHTML =
      `Showing <b>${Math.min(filtered.length, nato.renderLimit)}</b> of <b>${filtered.length}</b> matching NATO requirements`;

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No NATO requirements match the selected filters.</div>';
      document.getElementById('natoShowAllBtn').style.display = 'none';
      return;
    }

    listEl.innerHTML = filtered.slice(0, nato.renderLimit).map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, nato.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Specifics &amp; Implementation Guidance</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, nato.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/nato/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(nato.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, nato.search)}</div>
          <div class="stmt-text">${highlightText(c.description, nato.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    const showBtn = document.getElementById('natoShowAllBtn');
    showBtn.style.display = filtered.length > nato.renderLimit ? 'inline-block' : 'none';
    showBtn.textContent = `Show all ${filtered.length} matching NATO items`;
  }

  function bindListenersOnce() {
    if (nato.listenersBound) return;
    nato.listenersBound = true;

    document.getElementById('natoRelease').addEventListener('change', (e) => {
      nato.release = e.target.value;
      loadNatoData();
    });
    document.getElementById('natoStandardFilter').addEventListener('change', (e) => {
      nato.standard = e.target.value;
      updateCategoryOptions();
      renderStandardCards();
      renderNatoList();
    });
    document.getElementById('natoCategoryFilter').addEventListener('change', (e) => {
      nato.category = e.target.value;
      renderNatoList();
    });
    document.getElementById('natoSearch').addEventListener('input', (e) => {
      nato.search = e.target.value;
      renderNatoList();
    });
    document.getElementById('natoShowAllBtn').addEventListener('click', () => {
      nato.renderLimit = 5000;
      renderNatoList();
    });
  }

  window.initNatoTab = async function () {
    bindListenersOnce();
    if (nato.initialized) return;
    nato.initialized = true;

    document.getElementById('natoApiLink').innerHTML =
      `<a href="${API_BASE}/v1/nato/controls" target="_blank">NATO JSON API</a>`;

    try {
      const data = await fetchJson('/v1/nato/releases');
      nato.releases = data.releases || [];
      const rSel = document.getElementById('natoRelease');
      if (!nato.releases.length) {
        document.getElementById('natoMatchCount').textContent = 'No NATO data files found';
        document.getElementById('natoList').innerHTML =
          '<div class="empty">No NATO dataset files found in <code>data/nato/</code>.</div>';
        nato.initialized = false;
        return;
      }
      rSel.innerHTML = nato.releases.map((r) => `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title || r.release)}</option>`).join('');
      nato.release = data.latest || nato.releases[0].release;
      rSel.value = nato.release;
      await loadNatoData();
    } catch (err) {
      nato.initialized = false;
      document.getElementById('natoMatchCount').textContent = 'Failed to load NATO standards';
      document.getElementById('natoList').innerHTML =
        `<div class="empty">Error loading NATO standards (${escapeHtml(err.message)}).</div>`;
    }
  };
})();
