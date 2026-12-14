(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const cps234 = {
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

  function renderPartCards() {
    const el = document.getElementById('cps234Overview');
    if (!el) return;
    if (!cps234.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>APRA CPS 234 Structure — Parts 1 to 10 (click a card to filter)</span>
          <span class="meta-line">${cps234.standard ? 'Filtered: ' + escapeHtml(cps234.standard) + ' (click again to clear)' : 'Showing all CPS 234 parts'}</span>
        </div>
        <div class="e8-grid">
          ${cps234.standards.map((s) => `
            <div class="e8-card ${cps234.standard === s.code ? 'active' : ''}" data-cstd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;gap:6px;font-weight:700;font-size:0.86rem;">
                <span>${escapeHtml(s.code)}</span>
                <span style="font-variant-numeric:tabular-nums;white-space:nowrap;">${s.count} paras</span>
              </div>
              <div style="font-weight:600;font-size:0.8rem;margin-top:3px;color:var(--text);">${escapeHtml(s.name)}</div>
              <div class="meta-line" style="margin-top:3px;line-height:1.35;">${escapeHtml(s.summary || '')}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    el.querySelectorAll('.e8-card').forEach((card) => {
      card.addEventListener('click', () => {
        const code = card.dataset.cstd;
        cps234.standard = cps234.standard === code ? '' : code;
        cps234.offset = 0;
        document.getElementById('cps234StandardFilter').value = cps234.standard;
        updateCategoryOptions();
        renderPartCards();
        renderCps234List();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('cps234LevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No obligation scopes loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (cps234.levels[lvl] === undefined) cps234.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-clvl="${escapeHtml(lvl)}" ${cps234.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      cps234.levels[e.target.dataset.clvl] = e.target.checked;
      cps234.offset = 0;
      renderCps234List();
    }));
  }

  function updateCategoryOptions() {
    const meta = cps234.releases.find((r) => r.release === cps234.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !cps234.standard || c.standard === cps234.standard
    );
    const cSel = document.getElementById('cps234CategoryFilter');
    if (!cats.some((c) => c.category === cps234.category)) cps234.category = '';
    cSel.innerHTML = '<option value="">All Focus Areas</option>' + cats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)} (${c.count})</option>`
    ).join('');
    cSel.value = cps234.category;
  }

  async function loadCps234Data() {
    document.getElementById('cps234List').innerHTML = '<div class="empty">Loading APRA CPS 234 obligations...</div>';
    cps234.offset = 0;

    const data = await fetchJson(`/v1/cps234/controls?release=${encodeURIComponent(cps234.release)}&limit=200`);
    cps234.items = data.results || [];

    const meta = cps234.releases.find((r) => r.release === cps234.release);
    cps234.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('cps234Details').textContent = meta
      ? `Paragraphs: ${meta.totalControls} | Parts: ${cps234.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('cps234StandardFilter');
    const prevStd = cps234.standard;
    sSel.innerHTML = '<option value="">All CPS 234 Parts</option>' + cps234.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.name)} (${s.count})</option>`
    ).join('');
    sSel.value = cps234.standards.some((s) => s.code === prevStd) ? prevStd : '';
    cps234.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderPartCards();
    renderCps234List();
  }

  function renderCps234List() {
    document.getElementById('cps234ExportBtn').href =
      `${API_BASE}/v1/cps234/export.csv?release=${encodeURIComponent(cps234.release)}&standard=${encodeURIComponent(cps234.standard)}&category=${encodeURIComponent(cps234.category)}&q=${encodeURIComponent(cps234.search)}`;

    const activeLevels = Object.keys(cps234.levels).filter((l) => cps234.levels[l]);
    const terms = cps234.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = cps234.items.filter((c) => {
      if (cps234.standard && c.standard !== cps234.standard) return false;
      if (cps234.category && c.category !== cps234.category) return false;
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
    const listEl = document.getElementById('cps234List');
    const pagerEl = document.getElementById('cps234Pager');
    applyAlphaBar({
      listEl,
      barId: 'cps234AlphaBar',
      totalUnfiltered: cps234.items.length,
      itemsForCounts: baseFiltered,
      selected: cps234.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        cps234.alpha = nextAlpha;
        cps234.offset = 0;
        renderCps234List();
      },
    });

    const filtered = filterByAlpha(baseFiltered, cps234.alpha, getAlphaText);

    const total = filtered.length;
    if (cps234.offset >= total) cps234.offset = 0;
    const pageSlice = filtered.slice(cps234.offset, cps234.offset + cps234.limit);

    const startNum = total > 0 ? cps234.offset + 1 : 0;
    const endNum = cps234.offset + pageSlice.length;
    document.getElementById('cps234MatchCount').innerHTML = total > 0
      ? `Showing <b>${startNum}&ndash;${endNum}</b> of <b>${total}</b> matching CPS 234 paragraphs`
      : 'Showing <b>0</b> matching CPS 234 paragraphs';

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No APRA CPS 234 obligations match the selected filters.</div>';
      renderPagination(pagerEl, { total: 0 });
      return;
    }

    listEl.innerHTML = pageSlice.map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, cps234.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">CPG 234 Guidance &amp; Tripartite Audit Evidence</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, cps234.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${cps234.offset + idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/cps234/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(cps234.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, cps234.search)}</div>
          <div class="stmt-text">${highlightText(c.description, cps234.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    renderPagination(pagerEl, {
      total,
      limit: cps234.limit,
      offset: cps234.offset,
      itemLabel: 'CPS 234 paragraphs',
      onChange: (nextOffset, nextLimit) => {
        cps234.offset = nextOffset;
        cps234.limit = nextLimit;
        renderCps234List();
      },
    });
  }

  function bindListenersOnce() {
    if (cps234.listenersBound) return;
    cps234.listenersBound = true;

    document.getElementById('cps234Release').addEventListener('change', (e) => {
      cps234.release = e.target.value;
      loadCps234Data();
    });
    document.getElementById('cps234StandardFilter').addEventListener('change', (e) => {
      cps234.standard = e.target.value;
      cps234.offset = 0;
      updateCategoryOptions();
      renderPartCards();
      renderCps234List();
    });
    document.getElementById('cps234CategoryFilter').addEventListener('change', (e) => {
      cps234.category = e.target.value;
      cps234.offset = 0;
      renderCps234List();
    });
    document.getElementById('cps234Search').addEventListener('input', (e) => {
      cps234.search = e.target.value;
      cps234.offset = 0;
      renderCps234List();
    });
  }

  window.initCps234Tab = async function () {
    if (cps234.initialized) return;
    cps234.initialized = true;
    bindListenersOnce();

    const apiLink = document.getElementById('cps234ApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/cps234/controls" target="_blank">CPS 234 JSON API</a>`;

    try {
      const relData = await fetchJson('/v1/cps234/releases');
      cps234.releases = relData.releases || [];
      if (!cps234.releases.length) {
        document.getElementById('cps234MatchCount').textContent = 'No APRA CPS 234 datasets found';
        document.getElementById('cps234List').innerHTML = '<div class="empty">No APRA CPS 234 dataset JSON files found in data/cps234/.</div>';
        return;
      }

      const rSel = document.getElementById('cps234Release');
      rSel.innerHTML = cps234.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      cps234.release = relData.latest || cps234.releases[0].release;
      rSel.value = cps234.release;

      await loadCps234Data();
    } catch (err) {
      cps234.initialized = false;
      document.getElementById('cps234MatchCount').textContent = 'Failed to load APRA CPS 234';
      document.getElementById('cps234List').innerHTML =
        `<div class="empty">Failed to load APRA CPS 234 API (${escapeHtml(err.message)}). If you recently added CPS 234, make sure the Node server has been restarted so <code>/v1/cps234/releases</code> is active.</div>`;
    }
  };
})();
