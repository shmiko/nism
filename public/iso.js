(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const iso = {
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

  function renderThemeCards() {
    const el = document.getElementById('isoOverview');
    if (!el) return;
    if (!iso.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>ISO/IEC 27001 &amp; ISO/IEC 27002 groups (click a card to filter)</span>
          <span class="meta-line">${iso.standard ? 'Filtered: ' + escapeHtml(iso.standard) + ' (click again to clear)' : 'Showing all 5 groups'}</span>
        </div>
        <p class="meta-line" style="margin:0 0 8px;">Clauses and controls are listed by number only, because ISO holds the copyright in the text. Use them with your own copy, available from <a href="https://www.iso.org/standard/27001" target="_blank" rel="noopener noreferrer">iso.org</a>.</p>
        <div class="e8-grid">
          ${iso.standards.map((s) => `
            <div class="e8-card ${iso.standard === s.code ? 'active' : ''}" data-istd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;gap:6px;font-weight:700;font-size:0.86rem;">
                <span>${escapeHtml(s.code)}</span>
                <span style="font-variant-numeric:tabular-nums;white-space:nowrap;">${s.count} items</span>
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
        const code = card.dataset.istd;
        iso.standard = iso.standard === code ? '' : code;
        iso.offset = 0;
        document.getElementById('isoStandardFilter').value = iso.standard;
        updateCategoryOptions();
        renderThemeCards();
        renderIsoList();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('isoLevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No attribute tags loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (iso.levels[lvl] === undefined) iso.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-ilvl="${escapeHtml(lvl)}" ${iso.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      iso.levels[e.target.dataset.ilvl] = e.target.checked;
      iso.offset = 0;
      renderIsoList();
    }));
  }

  function updateCategoryOptions() {
    const meta = iso.releases.find((r) => r.release === iso.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !iso.standard || c.standard === iso.standard
    );
    const cSel = document.getElementById('isoCategoryFilter');
    if (!cats.some((c) => c.category === iso.category)) iso.category = '';
    cSel.innerHTML = '<option value="">All Clauses / Themes</option>' + cats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)} (${c.count})</option>`
    ).join('');
    cSel.value = iso.category;
  }

  async function loadIsoData() {
    document.getElementById('isoList').innerHTML = '<div class="empty">Loading ISO 27001 &amp; ISO 27002 controls...</div>';
    iso.offset = 0;

    const data = await fetchJson(`/v1/iso/controls?release=${encodeURIComponent(iso.release)}&limit=200`);
    iso.items = data.results || [];

    const meta = iso.releases.find((r) => r.release === iso.release);
    iso.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('isoDetails').textContent = meta
      ? `Controls/Clauses: ${meta.totalControls} | Groups: ${iso.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('isoStandardFilter');
    const prevStd = iso.standard;
    sSel.innerHTML = '<option value="">All Standards &amp; Themes</option>' + iso.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.name)} (${s.count})</option>`
    ).join('');
    sSel.value = iso.standards.some((s) => s.code === prevStd) ? prevStd : '';
    iso.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderThemeCards();
    renderIsoList();
  }

  function renderIsoList() {
    document.getElementById('isoExportBtn').href =
      `${API_BASE}/v1/iso/export.csv?release=${encodeURIComponent(iso.release)}&standard=${encodeURIComponent(iso.standard)}&category=${encodeURIComponent(iso.category)}&q=${encodeURIComponent(iso.search)}`;

    const activeLevels = Object.keys(iso.levels).filter((l) => iso.levels[l]);
    const terms = iso.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = iso.items.filter((c) => {
      if (iso.standard && c.standard !== iso.standard) return false;
      if (iso.category && c.category !== iso.category) return false;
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
    const listEl = document.getElementById('isoList');
    const pagerEl = document.getElementById('isoPager');
    applyAlphaBar({
      listEl,
      barId: 'isoAlphaBar',
      totalUnfiltered: iso.items.length,
      itemsForCounts: baseFiltered,
      selected: iso.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        iso.alpha = nextAlpha;
        iso.offset = 0;
        renderIsoList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, iso.alpha, getAlphaText);

    const total = filtered.length;
    if (iso.offset >= total) iso.offset = 0;
    const pageSlice = filtered.slice(iso.offset, iso.offset + iso.limit);

    const startNum = total > 0 ? iso.offset + 1 : 0;
    const endNum = iso.offset + pageSlice.length;
    document.getElementById('isoMatchCount').innerHTML = total > 0
      ? `Showing <b>${startNum}&ndash;${endNum}</b> of <b>${total}</b> matching ISO controls &amp; clauses`
      : 'Showing <b>0</b> matching ISO controls &amp; clauses';

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No ISO 27001/27002 controls match the selected filters.</div>';
      renderPagination(pagerEl, { total: 0 });
      return;
    }

    listEl.innerHTML = pageSlice.map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, iso.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Audit Evidence &amp; Implementation Guidance</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, iso.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${iso.offset + idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/iso/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(iso.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, iso.search)}</div>
          <div class="stmt-text">${highlightText(c.description, iso.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    renderPagination(pagerEl, {
      total,
      limit: iso.limit,
      offset: iso.offset,
      itemLabel: 'ISO items',
      onChange: (nextOffset, nextLimit) => {
        iso.offset = nextOffset;
        iso.limit = nextLimit;
        renderIsoList();
      },
    });
  }

  function bindListenersOnce() {
    if (iso.listenersBound) return;
    iso.listenersBound = true;

    document.getElementById('isoRelease').addEventListener('change', (e) => {
      iso.release = e.target.value;
      loadIsoData();
    });
    document.getElementById('isoStandardFilter').addEventListener('change', (e) => {
      iso.standard = e.target.value;
      iso.offset = 0;
      updateCategoryOptions();
      renderThemeCards();
      renderIsoList();
    });
    document.getElementById('isoCategoryFilter').addEventListener('change', (e) => {
      iso.category = e.target.value;
      iso.offset = 0;
      renderIsoList();
    });
    document.getElementById('isoSearch').addEventListener('input', (e) => {
      iso.search = e.target.value;
      iso.offset = 0;
      renderIsoList();
    });
  }

  window.initIsoTab = async function () {
    if (iso.initialized) return;
    iso.initialized = true;
    bindListenersOnce();

    const apiLink = document.getElementById('isoApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/iso/controls" target="_blank">ISO 27001/27002 JSON API</a>`;

    try {
      const relData = await fetchJson('/v1/iso/releases');
      iso.releases = relData.releases || [];
      if (!iso.releases.length) {
        document.getElementById('isoMatchCount').textContent = 'No ISO datasets found';
        document.getElementById('isoList').innerHTML = '<div class="empty">No ISO dataset JSON files found in data/iso/.</div>';
        return;
      }

      const rSel = document.getElementById('isoRelease');
      rSel.innerHTML = iso.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      iso.release = relData.latest || iso.releases[0].release;
      rSel.value = iso.release;

      await loadIsoData();
    } catch (err) {
      iso.initialized = false;
      document.getElementById('isoMatchCount').textContent = 'Failed to load ISO';
      document.getElementById('isoList').innerHTML =
        `<div class="empty">Failed to load ISO API (${escapeHtml(err.message)}). If you recently added ISO, make sure the Node server has been restarted so <code>/v1/iso/releases</code> is active.</div>`;
    }
  };
})();
