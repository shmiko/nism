(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson } = window.NismHelpers;

  const e8 = {
    initialized: false,
    releases: [],
    release: '',
    items: [],
    strategies: [],
    strategy: '',
    levels: { ML1: false, ML2: false, ML3: false },
    search: '',
    renderLimit: 200,
  };

  function renderStrategyCards() {
    const el = document.getElementById('e8Overview');
    if (!el) return;
    if (!e8.strategies.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>ASD Essential Eight Strategies (click a card to filter)</span>
          <span class="meta-line">${e8.strategy ? 'Filtered: ' + escapeHtml(e8.strategy) + ' (click again to clear)' : 'Showing all 8 mitigation strategies'}</span>
        </div>
        <div class="e8-grid">
          ${e8.strategies.map((s) => `
            <div class="e8-card ${e8.strategy === s.id ? 'active' : ''}" data-e8strat="${escapeHtml(s.id)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.86rem;gap:6px;">
                <span>${escapeHtml(s.name)}</span>
                <span style="white-space:nowrap;">${s.count}</span>
              </div>
              <div class="meta-line" style="margin-top:4px;line-height:1.35;">${escapeHtml(s.summary || s.id)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    el.querySelectorAll('.e8-card').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.e8strat;
        e8.strategy = e8.strategy === id ? '' : id;
        document.getElementById('e8StrategyFilter').value = e8.strategy;
        renderStrategyCards();
        renderE8List();
      });
    });
  }

  function renderLevelFilters(levelsList) {
    const el = document.getElementById('e8LevelGroup');
    const levels = levelsList && levelsList.length ? levelsList : ['ML1', 'ML2', 'ML3'];
    el.innerHTML = levels.map((lvl) => {
      if (e8.levels[lvl] === undefined) e8.levels[lvl] = false;
      return `<label class="check-chip"><input type="checkbox" data-e8lvl="${escapeHtml(lvl)}" ${e8.levels[lvl] ? 'checked' : ''}> ${escapeHtml(lvl)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      e8.levels[e.target.dataset.e8lvl] = e.target.checked;
      renderE8List();
    }));
  }

  async function loadE8Data() {
    document.getElementById('e8List').innerHTML = '<div class="empty">Loading Essential Eight controls...</div>';
    e8.renderLimit = 200;

    const data = await fetchJson(`/v1/e8/controls?release=${encodeURIComponent(e8.release)}&limit=2000`);
    e8.items = data.results || [];

    const meta = e8.releases.find((r) => r.release === e8.release);
    e8.strategies = meta && meta.strategies ? meta.strategies : [];
    document.getElementById('e8Details').textContent = meta
      ? `Requirements: ${meta.totalControls} | Strategies: ${e8.strategies.length} | File: ${meta.filename}`
      : '';

    const sSel = document.getElementById('e8StrategyFilter');
    const prevStrat = e8.strategy;
    sSel.innerHTML = '<option value="">All 8 Strategies</option>' + e8.strategies.map((s) =>
      `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${s.count})</option>`
    ).join('');
    sSel.value = e8.strategies.some((s) => s.id === prevStrat) ? prevStrat : '';
    e8.strategy = sSel.value;

    renderLevelFilters(meta ? meta.levels : []);
    renderStrategyCards();
    renderE8List();
  }

  function renderE8List() {
    const activeLevels = Object.keys(e8.levels).filter((l) => e8.levels[l]);
    const singleLevel = activeLevels.length === 1 ? activeLevels[0] : '';
    document.getElementById('e8ExportBtn').href =
      `${API_BASE}/v1/e8/export.csv?release=${encodeURIComponent(e8.release)}&strategy=${encodeURIComponent(e8.strategy)}&level=${encodeURIComponent(singleLevel)}&q=${encodeURIComponent(e8.search)}`;

    const terms = e8.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const filtered = e8.items.filter((c) => {
      if (e8.strategy && c.strategyId !== e8.strategy) return false;
      if (activeLevels.length && !activeLevels.includes(c.level)) return false;
      if (terms.length) {
        const hay = [c.id, c.strategyId, c.strategyName, c.level, c.title, c.description, c.guidance, c.references]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });

    document.getElementById('e8MatchCount').innerHTML =
      `Showing <b>${Math.min(filtered.length, e8.renderLimit)}</b> of <b>${filtered.length}</b> matching Essential Eight requirements`;

    const listEl = document.getElementById('e8List');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No Essential Eight controls match the selected filters.</div>';
      document.getElementById('e8ShowAllBtn').style.display = 'none';
      return;
    }

    listEl.innerHTML = filtered.slice(0, e8.renderLimit).map((c, idx) => {
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, e8.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Implementation Guidance &amp; ISM References</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, e8.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/e8/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(e8.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ml">${escapeHtml(c.level)}</span>
            <span class="badge nochange">${escapeHtml(c.strategyId)}</span>
          </div>
          <div class="breadcrumb">${escapeHtml(c.strategyName)} &rsaquo; Maturity Level ${escapeHtml(c.level.replace('ML', ''))}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, e8.search)}</div>
          <div class="stmt-text">${highlightText(c.description, e8.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    const showBtn = document.getElementById('e8ShowAllBtn');
    showBtn.style.display = filtered.length > e8.renderLimit ? 'inline-block' : 'none';
    showBtn.textContent = `Show all ${filtered.length} matching Essential Eight controls`;
  }

  window.initE8Tab = async function () {
    if (e8.initialized) return;
    e8.initialized = true;

    const apiLink = document.getElementById('e8ApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/e8/controls" target="_blank">Essential Eight JSON API</a>`;

    const relData = await fetchJson('/v1/e8/releases');
    e8.releases = relData.releases || [];
    if (!e8.releases.length) {
      document.getElementById('e8List').innerHTML = '<div class="empty">No Essential Eight dataset JSON found in data/e8/.</div>';
      return;
    }

    const rSel = document.getElementById('e8Release');
    rSel.innerHTML = e8.releases.map((r) =>
      `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
    ).join('');
    e8.release = relData.latest || e8.releases[0].release;
    rSel.value = e8.release;

    rSel.addEventListener('change', (e) => { e8.release = e.target.value; loadE8Data(); });
    document.getElementById('e8StrategyFilter').addEventListener('change', (e) => {
      e8.strategy = e.target.value;
      renderStrategyCards();
      renderE8List();
    });
    document.getElementById('e8Search').addEventListener('input', (e) => {
      e8.search = e.target.value;
      e8.renderLimit = 200;
      renderE8List();
    });
    document.getElementById('e8ShowAllBtn').addEventListener('click', () => {
      e8.renderLimit = 5000;
      renderE8List();
    });

    await loadE8Data();
  };
})();
