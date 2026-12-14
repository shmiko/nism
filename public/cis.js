(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const cis = {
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

  function renderCisCards() {
    const el = document.getElementById('cisOverview');
    if (!el) return;
    if (!cis.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>CIS Controls v8 (click a control to filter safeguards)</span>
          <span class="meta-line">${cis.standard ? 'Filtered: ' + escapeHtml(cis.standard) + ' (click again to clear)' : 'Showing all ' + cis.standards.length + ' controls'}</span>
        </div>
        <div class="e8-grid">
          ${cis.standards.map((s) => `
            <div class="e8-card ${cis.standard === s.code ? 'active' : ''}" data-cstd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;gap:6px;font-weight:700;font-size:0.86rem;">
                <span>${escapeHtml(s.code)}</span>
                <span style="font-variant-numeric:tabular-nums;white-space:nowrap;">${Number(s.count)} safeguards</span>
              </div>
              <div style="font-weight:600;font-size:0.8rem;margin-top:3px;color:var(--text);">${escapeHtml(s.name.replace(/^CIS Control \d+:\s*/i, ''))}</div>
              <div class="meta-line" style="margin-top:3px;line-height:1.35;">${escapeHtml(s.summary || '')}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    el.querySelectorAll('.e8-card').forEach((card) => {
      card.addEventListener('click', () => {
        const code = card.dataset.cstd;
        cis.standard = cis.standard === code ? '' : code;
        cis.offset = 0;
        document.getElementById('cisStandardFilter').value = cis.standard;
        updateCategoryOptions();
        renderCisCards();
        renderCisList();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('cisLevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No implementation groups loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (cis.levels[lvl] === undefined) cis.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-clvl="${escapeHtml(lvl)}" ${cis.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      cis.levels[e.target.dataset.clvl] = e.target.checked;
      cis.offset = 0;
      renderCisList();
    }));
  }

  function updateCategoryOptions() {
    const meta = cis.releases.find((r) => r.release === cis.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !cis.standard || c.standard === cis.standard
    );
    const seen = new Set();
    const uniqueCats = [];
    cats.forEach((c) => {
      if (!seen.has(c.category)) {
        seen.add(c.category);
        uniqueCats.push(c);
      }
    });
    const cSel = document.getElementById('cisCategoryFilter');
    if (!uniqueCats.some((c) => c.category === cis.category)) cis.category = '';
    cSel.innerHTML = '<option value="">All Asset Types &amp; Functions</option>' + uniqueCats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)}</option>`
    ).join('');
    cSel.value = cis.category;
  }

  async function loadCisData() {
    document.getElementById('cisList').innerHTML = '<div class="empty">Loading CIS Controls v8 safeguards...</div>';
    cis.offset = 0;

    const data = await fetchJson(`/v1/cis/controls?release=${encodeURIComponent(cis.release)}&limit=500`);
    cis.items = data.results || [];

    const meta = cis.releases.find((r) => r.release === cis.release);
    cis.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('cisDetails').textContent = meta
      ? `Safeguards: ${meta.totalControls} | Controls: ${cis.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('cisStandardFilter');
    const prevStd = cis.standard;
    sSel.innerHTML = '<option value="">All 18 CIS Controls</option>' + cis.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.name)} (${Number(s.count)})</option>`
    ).join('');
    sSel.value = cis.standards.some((s) => s.code === prevStd) ? prevStd : '';
    cis.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderCisCards();
    renderCisList();
  }

  function renderCisList() {
    document.getElementById('cisExportBtn').href =
      `${API_BASE}/v1/cis/export.csv?release=${encodeURIComponent(cis.release)}&standard=${encodeURIComponent(cis.standard)}&category=${encodeURIComponent(cis.category)}&q=${encodeURIComponent(cis.search)}`;

    const activeLevels = Object.keys(cis.levels).filter((l) => cis.levels[l]);
    const terms = cis.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = cis.items.filter((c) => {
      if (cis.standard && c.standard !== cis.standard) return false;
      if (cis.category && c.category !== cis.category) return false;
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
    const listEl = document.getElementById('cisList');
    const pagerEl = document.getElementById('cisPager');
    applyAlphaBar({
      listEl,
      barId: 'cisAlphaBar',
      totalUnfiltered: cis.items.length,
      itemsForCounts: baseFiltered,
      selected: cis.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        cis.alpha = nextAlpha;
        cis.offset = 0;
        renderCisList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, cis.alpha, getAlphaText);

    const total = filtered.length;
    if (cis.offset >= total) cis.offset = 0;
    const pageSlice = filtered.slice(cis.offset, cis.offset + cis.limit);

    const startNum = total > 0 ? cis.offset + 1 : 0;
    const endNum = cis.offset + pageSlice.length;
    document.getElementById('cisMatchCount').innerHTML = total > 0
      ? `Showing <b>${Number(startNum)}&ndash;${Number(endNum)}</b> of <b>${Number(total)}</b> matching CIS Controls v8 safeguards`
      : 'Showing <b>0</b> matching CIS Controls v8 safeguards';

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No CIS Controls v8 safeguards match the selected filters.</div>';
      renderPagination(pagerEl, { total: 0 });
      return;
    }

    listEl.innerHTML = pageSlice.map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, cis.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Implementation &amp; Audit Guidance</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, cis.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${Number(cis.offset + idx + 1)}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/cis/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(cis.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, cis.search)}</div>
          <div class="stmt-text">${highlightText(c.description, cis.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    renderPagination(pagerEl, {
      total,
      limit: cis.limit,
      offset: cis.offset,
      itemLabel: 'CIS safeguards',
      onChange: (nextOffset, nextLimit) => {
        cis.offset = nextOffset;
        cis.limit = nextLimit;
        renderCisList();
      },
    });
  }

  function bindListenersOnce() {
    if (cis.listenersBound) return;
    cis.listenersBound = true;

    document.getElementById('cisRelease').addEventListener('change', (e) => {
      cis.release = e.target.value;
      loadCisData();
    });
    document.getElementById('cisStandardFilter').addEventListener('change', (e) => {
      cis.standard = e.target.value;
      cis.offset = 0;
      updateCategoryOptions();
      renderCisCards();
      renderCisList();
    });
    document.getElementById('cisCategoryFilter').addEventListener('change', (e) => {
      cis.category = e.target.value;
      cis.offset = 0;
      renderCisList();
    });
    document.getElementById('cisSearch').addEventListener('input', (e) => {
      cis.search = e.target.value;
      cis.offset = 0;
      renderCisList();
    });
  }

  window.initCisTab = async function () {
    if (cis.initialized) return;
    cis.initialized = true;
    bindListenersOnce();

    const apiLink = document.getElementById('cisApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/cis/controls" target="_blank">CIS Controls JSON API</a>`;

    try {
      const relData = await fetchJson('/v1/cis/releases');
      cis.releases = relData.releases || [];
      if (!cis.releases.length) {
        document.getElementById('cisMatchCount').textContent = 'No CIS Controls datasets found';
        document.getElementById('cisList').innerHTML = '<div class="empty">No CIS Controls dataset JSON files found in data/cis/.</div>';
        return;
      }

      const rSel = document.getElementById('cisRelease');
      rSel.innerHTML = cis.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      cis.release = relData.latest || cis.releases[0].release;
      rSel.value = cis.release;

      await loadCisData();
    } catch (err) {
      cis.initialized = false;
      document.getElementById('cisMatchCount').textContent = 'Failed to load CIS Controls v8';
      document.getElementById('cisList').innerHTML =
        `<div class="empty">Failed to load the CIS Controls v8 API (${escapeHtml(err.message)}). Make sure the Node server has been restarted so <code>/v1/cis/releases</code> is active.</div>`;
    }
  };
})();
