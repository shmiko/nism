(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const soc2 = {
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

  function renderSeriesCards() {
    const el = document.getElementById('soc2Overview');
    if (!el) return;
    if (!soc2.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>SOC 2 Trust Services Criteria Series (click a card to filter)</span>
          <span class="meta-line">${soc2.standard ? 'Filtered: ' + escapeHtml(soc2.standard) + ' (click again to clear)' : 'Showing all TSC series'}</span>
        </div>
        <div class="e8-grid">
          ${soc2.standards.map((s) => `
            <div class="e8-card ${soc2.standard === s.code ? 'active' : ''}" data-sstd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;gap:6px;font-weight:700;font-size:0.86rem;">
                <span>${escapeHtml(s.code)}</span>
                <span style="font-variant-numeric:tabular-nums;white-space:nowrap;">${s.count} criteria</span>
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
        const code = card.dataset.sstd;
        soc2.standard = soc2.standard === code ? '' : code;
        soc2.offset = 0;
        document.getElementById('soc2StandardFilter').value = soc2.standard;
        updateCategoryOptions();
        renderSeriesCards();
        renderSoc2List();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('soc2LevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No Trust Services Categories loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (soc2.levels[lvl] === undefined) soc2.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-slvl="${escapeHtml(lvl)}" ${soc2.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      soc2.levels[e.target.dataset.slvl] = e.target.checked;
      soc2.offset = 0;
      renderSoc2List();
    }));
  }

  function updateCategoryOptions() {
    const meta = soc2.releases.find((r) => r.release === soc2.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !soc2.standard || c.standard === soc2.standard
    );
    const cSel = document.getElementById('soc2CategoryFilter');
    if (!cats.some((c) => c.category === soc2.category)) soc2.category = '';
    cSel.innerHTML = '<option value="">All Focus Areas</option>' + cats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)} (${c.count})</option>`
    ).join('');
    cSel.value = soc2.category;
  }

  async function loadSoc2Data() {
    document.getElementById('soc2List').innerHTML = '<div class="empty">Loading SOC 2 Trust Services Criteria...</div>';
    soc2.offset = 0;

    const data = await fetchJson(`/v1/soc2/controls?release=${encodeURIComponent(soc2.release)}&limit=200`);
    soc2.items = data.results || [];

    const meta = soc2.releases.find((r) => r.release === soc2.release);
    soc2.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('soc2Details').textContent = meta
      ? `Criteria: ${meta.totalControls} | Series: ${soc2.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('soc2StandardFilter');
    const prevStd = soc2.standard;
    sSel.innerHTML = '<option value="">All TSC Series</option>' + soc2.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.name)} (${s.count})</option>`
    ).join('');
    sSel.value = soc2.standards.some((s) => s.code === prevStd) ? prevStd : '';
    soc2.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderSeriesCards();
    renderSoc2List();
  }

  function renderSoc2List() {
    document.getElementById('soc2ExportBtn').href =
      `${API_BASE}/v1/soc2/export.csv?release=${encodeURIComponent(soc2.release)}&standard=${encodeURIComponent(soc2.standard)}&category=${encodeURIComponent(soc2.category)}&q=${encodeURIComponent(soc2.search)}`;

    const activeLevels = Object.keys(soc2.levels).filter((l) => soc2.levels[l]);
    const terms = soc2.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = soc2.items.filter((c) => {
      if (soc2.standard && c.standard !== soc2.standard) return false;
      if (soc2.category && c.category !== soc2.category) return false;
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
    const listEl = document.getElementById('soc2List');
    const pagerEl = document.getElementById('soc2Pager');
    applyAlphaBar({
      listEl,
      barId: 'soc2AlphaBar',
      totalUnfiltered: soc2.items.length,
      itemsForCounts: baseFiltered,
      selected: soc2.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        soc2.alpha = nextAlpha;
        soc2.offset = 0;
        renderSoc2List();
      },
    });

    const filtered = filterByAlpha(baseFiltered, soc2.alpha, getAlphaText);

    const total = filtered.length;
    if (soc2.offset >= total) soc2.offset = 0;
    const pageSlice = filtered.slice(soc2.offset, soc2.offset + soc2.limit);

    const startNum = total > 0 ? soc2.offset + 1 : 0;
    const endNum = soc2.offset + pageSlice.length;
    document.getElementById('soc2MatchCount').innerHTML = total > 0
      ? `Showing <b>${startNum}&ndash;${endNum}</b> of <b>${total}</b> matching SOC 2 criteria`
      : 'Showing <b>0</b> matching SOC 2 criteria';

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No SOC 2 criteria match the selected filters.</div>';
      renderPagination(pagerEl, { total: 0 });
      return;
    }

    listEl.innerHTML = pageSlice.map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, soc2.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Audit Evidence &amp; Points of Focus</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, soc2.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${soc2.offset + idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/soc2/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(soc2.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, soc2.search)}</div>
          <div class="stmt-text">${highlightText(c.description, soc2.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    renderPagination(pagerEl, {
      total,
      limit: soc2.limit,
      offset: soc2.offset,
      itemLabel: 'SOC 2 criteria',
      onChange: (nextOffset, nextLimit) => {
        soc2.offset = nextOffset;
        soc2.limit = nextLimit;
        renderSoc2List();
      },
    });
  }

  function bindListenersOnce() {
    if (soc2.listenersBound) return;
    soc2.listenersBound = true;

    document.getElementById('soc2Release').addEventListener('change', (e) => {
      soc2.release = e.target.value;
      loadSoc2Data();
    });
    document.getElementById('soc2StandardFilter').addEventListener('change', (e) => {
      soc2.standard = e.target.value;
      soc2.offset = 0;
      updateCategoryOptions();
      renderSeriesCards();
      renderSoc2List();
    });
    document.getElementById('soc2CategoryFilter').addEventListener('change', (e) => {
      soc2.category = e.target.value;
      soc2.offset = 0;
      renderSoc2List();
    });
    document.getElementById('soc2Search').addEventListener('input', (e) => {
      soc2.search = e.target.value;
      soc2.offset = 0;
      renderSoc2List();
    });
  }

  window.initSoc2Tab = async function () {
    if (soc2.initialized) return;
    soc2.initialized = true;
    bindListenersOnce();

    const apiLink = document.getElementById('soc2ApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/soc2/controls" target="_blank">SOC 2 JSON API</a>`;

    try {
      const relData = await fetchJson('/v1/soc2/releases');
      soc2.releases = relData.releases || [];
      if (!soc2.releases.length) {
        document.getElementById('soc2MatchCount').textContent = 'No SOC 2 datasets found';
        document.getElementById('soc2List').innerHTML = '<div class="empty">No SOC 2 dataset JSON files found in data/soc2/.</div>';
        return;
      }

      const rSel = document.getElementById('soc2Release');
      rSel.innerHTML = soc2.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      soc2.release = relData.latest || soc2.releases[0].release;
      rSel.value = soc2.release;

      await loadSoc2Data();
    } catch (err) {
      soc2.initialized = false;
      document.getElementById('soc2MatchCount').textContent = 'Failed to load SOC 2';
      document.getElementById('soc2List').innerHTML =
        `<div class="empty">Failed to load SOC 2 API (${escapeHtml(err.message)}). If you recently added SOC 2, make sure the Node server has been restarted so <code>/v1/soc2/releases</code> is active.</div>`;
    }
  };
})();
