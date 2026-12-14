(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const zta = {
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

  function renderZtaCards() {
    const el = document.getElementById('ztaOverview');
    if (!el) return;
    if (!zta.standards.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>NIST SP 800-207 Zero Trust Architecture Reference Model (click a card to filter)</span>
          <span class="meta-line">${zta.standard ? 'Filtered: ' + escapeHtml(zta.standard) + ' (click again to clear)' : 'Showing all ' + zta.standards.length + ' architectural domains'}</span>
        </div>
        <div class="e8-grid">
          ${zta.standards.map((s) => `
            <div class="e8-card ${zta.standard === s.code ? 'active' : ''}" data-zstd="${escapeHtml(s.code)}" title="${escapeHtml(s.summary || s.name)}">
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
        const code = card.dataset.zstd;
        zta.standard = zta.standard === code ? '' : code;
        zta.offset = 0;
        document.getElementById('ztaStandardFilter').value = zta.standard;
        updateCategoryOptions();
        renderZtaCards();
        renderZtaList();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('ztaLevelGroup');
    if (!levelsList || !levelsList.length) {
      el.innerHTML = '<span class="meta-line">No focus tags loaded.</span>';
      return;
    }
    el.innerHTML = levelsList.map((lvl) => {
      if (zta.levels[lvl] === undefined) zta.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-zlvl="${escapeHtml(lvl)}" ${zta.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      zta.levels[e.target.dataset.zlvl] = e.target.checked;
      zta.offset = 0;
      renderZtaList();
    }));
  }

  function updateCategoryOptions() {
    const meta = zta.releases.find((r) => r.release === zta.release);
    const cats = (meta && meta.categories ? meta.categories : []).filter(
      (c) => !zta.standard || c.standard === zta.standard
    );
    const cSel = document.getElementById('ztaCategoryFilter');
    if (!cats.some((c) => c.category === zta.category)) zta.category = '';
    cSel.innerHTML = '<option value="">All Categories</option>' + cats.map((c) =>
      `<option value="${escapeHtml(c.category)}">${escapeHtml(c.category)} (${c.count})</option>`
    ).join('');
    cSel.value = zta.category;
  }

  async function loadZtaData() {
    document.getElementById('ztaList').innerHTML = '<div class="empty">Loading NIST SP 800-207 Zero Trust Architecture model...</div>';
    zta.offset = 0;

    const data = await fetchJson(`/v1/zta/controls?release=${encodeURIComponent(zta.release)}&limit=200`);
    zta.items = data.results || [];

    const meta = zta.releases.find((r) => r.release === zta.release);
    zta.standards = meta && meta.standards ? meta.standards : [];
    document.getElementById('ztaDetails').textContent = meta
      ? `Items: ${meta.totalControls} | Sections: ${zta.standards.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('ztaStandardFilter');
    const prevStd = zta.standard;
    sSel.innerHTML = '<option value="">All ZTA Sections</option>' + zta.standards.map((s) =>
      `<option value="${escapeHtml(s.code)}">${escapeHtml(s.name)} (${s.count})</option>`
    ).join('');
    sSel.value = zta.standards.some((s) => s.code === prevStd) ? prevStd : '';
    zta.standard = sSel.value;

    updateCategoryOptions();
    renderLevelFilters(meta ? meta.levels : []);
    renderZtaCards();
    renderZtaList();
  }

  function renderZtaList() {
    document.getElementById('ztaExportBtn').href =
      `${API_BASE}/v1/zta/export.csv?release=${encodeURIComponent(zta.release)}&standard=${encodeURIComponent(zta.standard)}&category=${encodeURIComponent(zta.category)}&q=${encodeURIComponent(zta.search)}`;

    const activeLevels = Object.keys(zta.levels).filter((l) => zta.levels[l]);
    const terms = zta.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = zta.items.filter((c) => {
      if (zta.standard && c.standard !== zta.standard) return false;
      if (zta.category && c.category !== zta.category) return false;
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
    const listEl = document.getElementById('ztaList');
    const pagerEl = document.getElementById('ztaPager');
    applyAlphaBar({
      listEl,
      barId: 'ztaAlphaBar',
      totalUnfiltered: zta.items.length,
      itemsForCounts: baseFiltered,
      selected: zta.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        zta.alpha = nextAlpha;
        zta.offset = 0;
        renderZtaList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, zta.alpha, getAlphaText);

    const total = filtered.length;
    if (zta.offset >= total) zta.offset = 0;
    const pageSlice = filtered.slice(zta.offset, zta.offset + zta.limit);

    const startNum = total > 0 ? zta.offset + 1 : 0;
    const endNum = zta.offset + pageSlice.length;
    document.getElementById('ztaMatchCount').innerHTML = total > 0
      ? `Showing <b>${startNum}&ndash;${endNum}</b> of <b>${total}</b> matching NIST SP 800-207 items`
      : 'Showing <b>0</b> matching NIST SP 800-207 items';

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No NIST SP 800-207 items match the selected filters.</div>';
      renderPagination(pagerEl, { total: 0 });
      return;
    }

    listEl.innerHTML = pageSlice.map((c, idx) => {
      const lvlBadges = (c.levels || []).map((l) => `<span class="badge original">${escapeHtml(l)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, zta.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Design &amp; Audit Guidance</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, zta.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${zta.offset + idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/zta/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(zta.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.standard)}</span>
            <span class="badge nochange">${escapeHtml(c.category)}</span>
            ${lvlBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.standardName)}${c.section ? ' &rsaquo; ' + escapeHtml(c.section) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, zta.search)}</div>
          <div class="stmt-text">${highlightText(c.description, zta.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    renderPagination(pagerEl, {
      total,
      limit: zta.limit,
      offset: zta.offset,
      itemLabel: 'ZTA items',
      onChange: (nextOffset, nextLimit) => {
        zta.offset = nextOffset;
        zta.limit = nextLimit;
        renderZtaList();
      },
    });
  }

  function bindListenersOnce() {
    if (zta.listenersBound) return;
    zta.listenersBound = true;

    document.getElementById('ztaRelease').addEventListener('change', (e) => {
      zta.release = e.target.value;
      loadZtaData();
    });
    document.getElementById('ztaStandardFilter').addEventListener('change', (e) => {
      zta.standard = e.target.value;
      zta.offset = 0;
      updateCategoryOptions();
      renderZtaCards();
      renderZtaList();
    });
    document.getElementById('ztaCategoryFilter').addEventListener('change', (e) => {
      zta.category = e.target.value;
      zta.offset = 0;
      renderZtaList();
    });
    document.getElementById('ztaSearch').addEventListener('input', (e) => {
      zta.search = e.target.value;
      zta.offset = 0;
      renderZtaList();
    });
  }

  window.initZtaTab = async function () {
    if (zta.initialized) return;
    zta.initialized = true;
    bindListenersOnce();

    const apiLink = document.getElementById('ztaApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/zta/controls" target="_blank">NIST SP 800-207 JSON API</a>`;

    try {
      const relData = await fetchJson('/v1/zta/releases');
      zta.releases = relData.releases || [];
      if (!zta.releases.length) {
        document.getElementById('ztaMatchCount').textContent = 'No NIST SP 800-207 datasets found';
        document.getElementById('ztaList').innerHTML = '<div class="empty">No NIST SP 800-207 dataset JSON files found in data/zta/.</div>';
        return;
      }

      const rSel = document.getElementById('ztaRelease');
      rSel.innerHTML = zta.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      zta.release = relData.latest || zta.releases[0].release;
      rSel.value = zta.release;

      await loadZtaData();
    } catch (err) {
      zta.initialized = false;
      document.getElementById('ztaMatchCount').textContent = 'Failed to load NIST SP 800-207';
      document.getElementById('ztaList').innerHTML =
        `<div class="empty">Failed to load NIST SP 800-207 API (${escapeHtml(err.message)}). If you recently added NIST 800-207, make sure the Node server has been restarted so <code>/v1/zta/releases</code> is active.</div>`;
    }
  };
})();
