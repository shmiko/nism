(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const asvs = {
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

  function renderAsvsCards() {
    const el = document.getElementById('asvsOverview');
    if (!el) return;
    if (!asvs.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>OWASP ASVS chapters (click a card to filter)</span>
          <span class="meta-line">${asvs.standard ? 'Filtered: ' + escapeHtml(asvs.standard) + ' (click again to clear)' : 'Showing all ' + asvs.standards.length + ' chapters'}</span>
        </div>
        <div class="e8-grid">
          ${asvs.standards.map((s) => `
            <div class="e8-card ${asvs.standard === s.code ? 'active' : ''}" data-astd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;gap:6px;font-weight:700;font-size:0.86rem;">
                <span>${escapeHtml(s.code)}</span>
                <span style="font-variant-numeric:tabular-nums;white-space:nowrap;">${s.count} reqs</span>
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
        const code = card.dataset.astd;
        asvs.standard = asvs.standard === code ? '' : code;
        asvs.offset = 0;
        document.getElementById('asvsStandardFilter').value = asvs.standard;
        updateCategoryOptions();
        renderAsvsCards();
        renderAsvsList();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('asvsLevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No levels loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (asvs.levels[lvl] === undefined) asvs.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-alvl="${escapeHtml(lvl)}" ${asvs.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      asvs.levels[e.target.dataset.alvl] = e.target.checked;
      asvs.offset = 0;
      renderAsvsList();
    }));
  }

  function updateCategoryOptions() {
    const meta = asvs.releases.find((r) => r.release === asvs.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !asvs.standard || c.standard === asvs.standard
    );
    const cSel = document.getElementById('asvsCategoryFilter');
    if (!cats.some((c) => c.category === asvs.category)) asvs.category = '';
    cSel.innerHTML = '<option value="">All Categories</option>' + cats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)} (${c.count})</option>`
    ).join('');
    cSel.value = asvs.category;
  }

  async function loadAsvsData() {
    document.getElementById('asvsList').innerHTML = '<div class="empty">Loading OWASP ASVS requirements...</div>';
    asvs.offset = 0;

    const data = await fetchJson(`/v1/asvs/controls?release=${encodeURIComponent(asvs.release)}&limit=500`);
    asvs.items = data.results || [];

    const meta = asvs.releases.find((r) => r.release === asvs.release);
    asvs.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('asvsDetails').textContent = meta
      ? `Requirements: ${meta.totalControls} | Chapters: ${asvs.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('asvsStandardFilter');
    const prevStd = asvs.standard;
    sSel.innerHTML = '<option value="">All ASVS Chapters</option>' + asvs.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.name)} (${s.count})</option>`
    ).join('');
    sSel.value = asvs.standards.some((s) => s.code === prevStd) ? prevStd : '';
    asvs.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderAsvsCards();
    renderAsvsList();
  }

  function renderAsvsList() {
    document.getElementById('asvsExportBtn').href =
      `${API_BASE}/v1/asvs/export.csv?release=${encodeURIComponent(asvs.release)}&standard=${encodeURIComponent(asvs.standard)}&category=${encodeURIComponent(asvs.category)}&q=${encodeURIComponent(asvs.search)}`;

    const activeLevels = Object.keys(asvs.levels).filter((l) => asvs.levels[l]);
    const terms = asvs.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = asvs.items.filter((c) => {
      if (asvs.standard && c.standard !== asvs.standard) return false;
      if (asvs.category && c.category !== asvs.category) return false;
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
    const listEl = document.getElementById('asvsList');
    const pagerEl = document.getElementById('asvsPager');
    applyAlphaBar({
      listEl,
      barId: 'asvsAlphaBar',
      totalUnfiltered: asvs.items.length,
      itemsForCounts: baseFiltered,
      selected: asvs.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        asvs.alpha = nextAlpha;
        asvs.offset = 0;
        renderAsvsList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, asvs.alpha, getAlphaText);

    const total = filtered.length;
    if (asvs.offset >= total) asvs.offset = 0;
    const pageSlice = filtered.slice(asvs.offset, asvs.offset + asvs.limit);

    const startNum = total > 0 ? asvs.offset + 1 : 0;
    const endNum = asvs.offset + pageSlice.length;
    document.getElementById('asvsMatchCount').innerHTML = total > 0
      ? `Showing <b>${startNum}&ndash;${endNum}</b> of <b>${total}</b> matching OWASP ASVS requirements`
      : 'Showing <b>0</b> matching OWASP ASVS requirements';

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No OWASP ASVS requirements match the selected filters.</div>';
      renderPagination(pagerEl, { total: 0 });
      return;
    }

    listEl.innerHTML = pageSlice.map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, asvs.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Design &amp; Audit Guidance</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, asvs.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${asvs.offset + idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/asvs/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(asvs.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, asvs.search)}</div>
          <div class="stmt-text">${highlightText(c.description, asvs.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    renderPagination(pagerEl, {
      total,
      limit: asvs.limit,
      offset: asvs.offset,
      itemLabel: 'ASVS requirements',
      onChange: (nextOffset, nextLimit) => {
        asvs.offset = nextOffset;
        asvs.limit = nextLimit;
        renderAsvsList();
      },
    });
  }

  function bindListenersOnce() {
    if (asvs.listenersBound) return;
    asvs.listenersBound = true;

    document.getElementById('asvsRelease').addEventListener('change', (e) => {
      asvs.release = e.target.value;
      loadAsvsData();
    });
    document.getElementById('asvsStandardFilter').addEventListener('change', (e) => {
      asvs.standard = e.target.value;
      asvs.offset = 0;
      updateCategoryOptions();
      renderAsvsCards();
      renderAsvsList();
    });
    document.getElementById('asvsCategoryFilter').addEventListener('change', (e) => {
      asvs.category = e.target.value;
      asvs.offset = 0;
      renderAsvsList();
    });
    document.getElementById('asvsSearch').addEventListener('input', (e) => {
      asvs.search = e.target.value;
      asvs.offset = 0;
      renderAsvsList();
    });
  }

  window.initAsvsTab = async function () {
    if (asvs.initialized) return;
    asvs.initialized = true;
    bindListenersOnce();

    const apiLink = document.getElementById('asvsApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/asvs/controls" target="_blank">OWASP ASVS JSON API</a>`;

    try {
      const relData = await fetchJson('/v1/asvs/releases');
      asvs.releases = relData.releases || [];
      if (!asvs.releases.length) {
        document.getElementById('asvsMatchCount').textContent = 'No OWASP ASVS datasets found';
        document.getElementById('asvsList').innerHTML = '<div class="empty">No OWASP ASVS dataset JSON files found in data/asvs/.</div>';
        return;
      }

      const rSel = document.getElementById('asvsRelease');
      rSel.innerHTML = asvs.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      asvs.release = relData.latest || asvs.releases[0].release;
      rSel.value = asvs.release;

      // ui?asvs=V6#asvs opens on one chapter (linked from the security/asvs page).
      const wanted = String(new URLSearchParams(window.location.search).get('asvs') || '').trim().toUpperCase();
      if (/^V\d{1,2}$/.test(wanted)) asvs.standard = wanted;

      await loadAsvsData();
    } catch (err) {
      asvs.initialized = false;
      document.getElementById('asvsMatchCount').textContent = 'Failed to load OWASP ASVS';
      document.getElementById('asvsList').innerHTML =
        `<div class="empty">Failed to load the OWASP ASVS API (${escapeHtml(err.message)}). If OWASP ASVS was added recently, make sure the Node server has been restarted so <code>/v1/asvs/releases</code> is active.</div>`;
    }
  };
})();
