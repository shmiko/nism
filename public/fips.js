(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const fips = {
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
    const el = document.getElementById('fipsOverview');
    if (!el) return;
    if (!fips.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>FIPS Standards Overview (click a card to filter)</span>
          <span class="meta-line">${fips.standard ? 'Filtered: ' + escapeHtml(fips.standard) + ' (click again to clear)' : 'Showing all standards'}</span>
        </div>
        <div class="e8-grid">
          ${fips.standards.map((s) => `
            <div class="e8-card ${fips.standard === s.code ? 'active' : ''}" data-fstd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.86rem;">
                <span>${escapeHtml(s.code)}</span>
                <span>${s.count} items</span>
              </div>
              <div class="meta-line" style="margin-top:4px;line-height:1.35;">${escapeHtml(s.summary || s.name)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    el.querySelectorAll('.e8-card').forEach((card) => {
      card.addEventListener('click', () => {
        const code = card.dataset.fstd;
        fips.standard = fips.standard === code ? '' : code;
        document.getElementById('fipsStandardFilter').value = fips.standard;
        updateCategoryOptions();
        renderStandardCards();
        renderFipsList();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('fipsLevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No level tags loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (fips.levels[lvl] === undefined) fips.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-flvl="${escapeHtml(lvl)}" ${fips.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      fips.levels[e.target.dataset.flvl] = e.target.checked;
      renderFipsList();
    }));
  }

  function updateCategoryOptions() {
    const meta = fips.releases.find((r) => r.release === fips.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !fips.standard || c.standard === fips.standard
    );
    const cSel = document.getElementById('fipsCategoryFilter');
    if (!cats.some((c) => c.category === fips.category)) fips.category = '';
    cSel.innerHTML = '<option value="">All Categories</option>' + cats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)} (${c.count})</option>`
    ).join('');
    cSel.value = fips.category;
  }

  async function loadFipsData() {
    document.getElementById('fipsList').innerHTML = '<div class="empty">Loading FIPS requirements...</div>';
    fips.renderLimit = 200;

    const data = await fetchJson(`/v1/fips/controls?release=${encodeURIComponent(fips.release)}&limit=2000`);
    fips.items = data.results || [];

    const meta = fips.releases.find((r) => r.release === fips.release);
    fips.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('fipsDetails').textContent = meta
      ? `Requirements: ${meta.totalControls} | Standards: ${fips.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('fipsStandardFilter');
    const prevStd = fips.standard;
    sSel.innerHTML = '<option value="">All FIPS Standards</option>' + fips.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.code)} (${s.count})</option>`
    ).join('');
    sSel.value = fips.standards.some((s) => s.code === prevStd) ? prevStd : '';
    fips.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderStandardCards();
    renderFipsList();
  }

  function renderFipsList() {
    document.getElementById('fipsExportBtn').href =
      `${API_BASE}/v1/fips/export.csv?release=${encodeURIComponent(fips.release)}&standard=${encodeURIComponent(fips.standard)}&category=${encodeURIComponent(fips.category)}&q=${encodeURIComponent(fips.search)}`;

    const activeLevels = Object.keys(fips.levels).filter((l) => fips.levels[l]);
    const terms = fips.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = fips.items.filter((c) => {
      if (fips.standard && c.standard !== fips.standard) return false;
      if (fips.category && c.category !== fips.category) return false;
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
    const listEl = document.getElementById('fipsList');
    applyAlphaBar({
      listEl,
      barId: 'fipsAlphaBar',
      totalUnfiltered: fips.items.length,
      itemsForCounts: baseFiltered,
      selected: fips.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        fips.alpha = nextAlpha;
        fips.renderLimit = 200;
        renderFipsList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, fips.alpha, getAlphaText);

    document.getElementById('fipsMatchCount').innerHTML =
      `Showing <b>${Math.min(filtered.length, fips.renderLimit)}</b> of <b>${filtered.length}</b> matching FIPS items`;

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No FIPS requirements match the selected filters.</div>';
      document.getElementById('fipsShowAllBtn').style.display = 'none';
      return;
    }

    listEl.innerHTML = filtered.slice(0, fips.renderLimit).map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, fips.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Specifics &amp; Implementation Guidance</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, fips.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/fips/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(fips.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, fips.search)}</div>
          <div class="stmt-text">${highlightText(c.description, fips.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    const showBtn = document.getElementById('fipsShowAllBtn');
    showBtn.style.display = filtered.length > fips.renderLimit ? 'inline-block' : 'none';
    showBtn.textContent = `Show all ${filtered.length} matching FIPS items`;
  }

  function bindListenersOnce() {
    if (fips.listenersBound) return;
    fips.listenersBound = true;

    document.getElementById('fipsRelease').addEventListener('change', (e) => {
      fips.release = e.target.value;
      loadFipsData();
    });
    document.getElementById('fipsStandardFilter').addEventListener('change', (e) => {
      fips.standard = e.target.value;
      updateCategoryOptions();
      renderStandardCards();
      renderFipsList();
    });
    document.getElementById('fipsCategoryFilter').addEventListener('change', (e) => {
      fips.category = e.target.value;
      renderFipsList();
    });
    document.getElementById('fipsSearch').addEventListener('input', (e) => {
      fips.search = e.target.value;
      fips.renderLimit = 200;
      renderFipsList();
    });
    document.getElementById('fipsShowAllBtn').addEventListener('click', () => {
      fips.renderLimit = 5000;
      renderFipsList();
    });
  }

  window.initFipsTab = async function () {
    if (fips.initialized) return;
    fips.initialized = true;
    bindListenersOnce();

    const apiLink = document.getElementById('fipsApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/fips/controls" target="_blank">FIPS JSON API</a>`;

    try {
      const relData = await fetchJson('/v1/fips/releases');
      fips.releases = relData.releases || [];
      if (!fips.releases.length) {
        document.getElementById('fipsMatchCount').textContent = 'No FIPS datasets found';
        document.getElementById('fipsList').innerHTML = '<div class="empty">No FIPS dataset JSON files found in data/fips/.</div>';
        return;
      }

      const rSel = document.getElementById('fipsRelease');
      rSel.innerHTML = fips.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      fips.release = relData.latest || fips.releases[0].release;
      rSel.value = fips.release;

      await loadFipsData();
    } catch (err) {
      fips.initialized = false;
      document.getElementById('fipsMatchCount').textContent = 'Failed to load FIPS';
      document.getElementById('fipsList').innerHTML =
        `<div class="empty">Failed to load FIPS API (${escapeHtml(err.message)}). If you recently added FIPS, make sure the Node server has been restarted so <code>/v1/fips/releases</code> is active.</div>`;
    }
  };
})();
