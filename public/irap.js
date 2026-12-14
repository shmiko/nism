(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const irap = {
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
    limit: 50,
    offset: 0,
  };

  function renderStageCards() {
    const el = document.getElementById('irapOverview');
    if (!el) return;
    if (!irap.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>IRAP Assessment Lifecycle Stages (click a card to filter)</span>
          <span class="meta-line">${irap.standard ? 'Filtered: ' + escapeHtml(irap.standard) + ' (click again to clear)' : 'Showing all stages'}</span>
        </div>
        <div class="e8-grid">
          ${irap.standards.map((s) => `
            <div class="e8-card ${irap.standard === s.code ? 'active' : ''}" data-istd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;gap:6px;font-weight:700;font-size:0.86rem;">
                <span>${escapeHtml(s.code)}</span>
                <span style="font-variant-numeric:tabular-nums;white-space:nowrap;">${s.count} items</span>
              </div>
              <div style="font-weight:600;font-size:0.81rem;margin-top:3px;color:var(--text);">${escapeHtml(s.name)}</div>
              <div class="meta-line" style="margin-top:3px;line-height:1.35;">${escapeHtml(s.summary || '')}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    el.querySelectorAll('.e8-card').forEach((card) => {
      card.addEventListener('click', () => {
        const code = card.dataset.istd;
        irap.standard = irap.standard === code ? '' : code;
        irap.offset = 0;
        document.getElementById('irapStandardFilter').value = irap.standard;
        updateCategoryOptions();
        renderStageCards();
        renderIrapList();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('irapLevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No scope tags loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (irap.levels[lvl] === undefined) irap.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-ilvl="${escapeHtml(lvl)}" ${irap.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      irap.levels[e.target.dataset.ilvl] = e.target.checked;
      irap.offset = 0;
      renderIrapList();
    }));
  }

  function updateCategoryOptions() {
    const meta = irap.releases.find((r) => r.release === irap.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !irap.standard || c.standard === irap.standard
    );
    const cSel = document.getElementById('irapCategoryFilter');
    if (!cats.some((c) => c.category === irap.category)) irap.category = '';
    cSel.innerHTML = '<option value="">All Categories</option>' + cats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)} (${c.count})</option>`
    ).join('');
    cSel.value = irap.category;
  }

  async function loadIrapData() {
    document.getElementById('irapList').innerHTML = '<div class="empty">Loading IRAP assessment controls...</div>';
    irap.offset = 0;

    const data = await fetchJson(`/v1/irap/controls?release=${encodeURIComponent(irap.release)}&limit=200`);
    irap.items = data.results || [];

    const meta = irap.releases.find((r) => r.release === irap.release);
    irap.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('irapDetails').textContent = meta
      ? `Requirements: ${meta.totalControls} | Stages: ${irap.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('irapStandardFilter');
    const prevStd = irap.standard;
    sSel.innerHTML = '<option value="">All IRAP Stages</option>' + irap.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.code)} — ${escapeHtml(s.name)} (${s.count})</option>`
    ).join('');
    sSel.value = irap.standards.some((s) => s.code === prevStd) ? prevStd : '';
    irap.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderStageCards();
    renderIrapList();
  }

  function renderIrapList() {
    document.getElementById('irapExportBtn').href =
      `${API_BASE}/v1/irap/export.csv?release=${encodeURIComponent(irap.release)}&standard=${encodeURIComponent(irap.standard)}&category=${encodeURIComponent(irap.category)}&q=${encodeURIComponent(irap.search)}`;

    const activeLevels = Object.keys(irap.levels).filter((l) => irap.levels[l]);
    const terms = irap.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = irap.items.filter((c) => {
      if (irap.standard && c.standard !== irap.standard) return false;
      if (irap.category && c.category !== irap.category) return false;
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
    const listEl = document.getElementById('irapList');
    const pagerEl = document.getElementById('irapPager');
    applyAlphaBar({
      listEl,
      barId: 'irapAlphaBar',
      totalUnfiltered: irap.items.length,
      itemsForCounts: baseFiltered,
      selected: irap.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        irap.alpha = nextAlpha;
        irap.offset = 0;
        renderIrapList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, irap.alpha, getAlphaText);

    const total = filtered.length;
    if (irap.offset >= total) irap.offset = 0;
    const pageSlice = filtered.slice(irap.offset, irap.offset + irap.limit);

    const startNum = total > 0 ? irap.offset + 1 : 0;
    const endNum = irap.offset + pageSlice.length;
    document.getElementById('irapMatchCount').innerHTML = total > 0
      ? `Showing <b>${startNum}&ndash;${endNum}</b> of <b>${total}</b> matching IRAP items`
      : 'Showing <b>0</b> matching IRAP items';

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No IRAP requirements match the selected filters.</div>';
      renderPagination(pagerEl, { total: 0 });
      return;
    }

    listEl.innerHTML = pageSlice.map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, irap.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Assessor Guidance &amp; Evidence Notes</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, irap.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${irap.offset + idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/irap/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(irap.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, irap.search)}</div>
          <div class="stmt-text">${highlightText(c.description, irap.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    renderPagination(pagerEl, {
      total,
      limit: irap.limit,
      offset: irap.offset,
      itemLabel: 'IRAP requirements',
      onChange: (nextOffset, nextLimit) => {
        irap.offset = nextOffset;
        irap.limit = nextLimit;
        renderIrapList();
      },
    });
  }

  function bindListenersOnce() {
    if (irap.listenersBound) return;
    irap.listenersBound = true;

    document.getElementById('irapRelease').addEventListener('change', (e) => {
      irap.release = e.target.value;
      loadIrapData();
    });
    document.getElementById('irapStandardFilter').addEventListener('change', (e) => {
      irap.standard = e.target.value;
      irap.offset = 0;
      updateCategoryOptions();
      renderStageCards();
      renderIrapList();
    });
    document.getElementById('irapCategoryFilter').addEventListener('change', (e) => {
      irap.category = e.target.value;
      irap.offset = 0;
      renderIrapList();
    });
    document.getElementById('irapSearch').addEventListener('input', (e) => {
      irap.search = e.target.value;
      irap.offset = 0;
      renderIrapList();
    });
  }

  window.initIrapTab = async function () {
    if (irap.initialized) return;
    irap.initialized = true;
    bindListenersOnce();

    const apiLink = document.getElementById('irapApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/irap/controls" target="_blank">IRAP JSON API</a>`;

    try {
      const relData = await fetchJson('/v1/irap/releases');
      irap.releases = relData.releases || [];
      if (!irap.releases.length) {
        document.getElementById('irapMatchCount').textContent = 'No IRAP datasets found';
        document.getElementById('irapList').innerHTML = '<div class="empty">No IRAP dataset JSON files found in data/irap/.</div>';
        return;
      }

      const rSel = document.getElementById('irapRelease');
      rSel.innerHTML = irap.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      irap.release = relData.latest || irap.releases[0].release;
      rSel.value = irap.release;

      await loadIrapData();
    } catch (err) {
      irap.initialized = false;
      document.getElementById('irapMatchCount').textContent = 'Failed to load IRAP';
      document.getElementById('irapList').innerHTML =
        `<div class="empty">Failed to load IRAP API (${escapeHtml(err.message)}). If you recently added IRAP, make sure the Node server has been restarted so <code>/v1/irap/releases</code> is active.</div>`;
    }
  };
})();
