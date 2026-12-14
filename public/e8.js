(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const e8 = {
    initialized: false,
    releases: [],
    release: '',
    pendingRelease: '',
    isEssentials: false,
    items: [],
    strategies: [],
    chapters: [],
    chapter: '',
    strategy: '',
    functions: {},
    levels: {},
    search: '',
    alpha: '',
    renderLimit: 200,
  };

  function renderModeBar() {
    const bar = document.getElementById('e8ModeBar');
    if (!bar || !e8.releases.length) return;
    bar.innerHTML = e8.releases.map((r) => {
      const active = r.release === e8.release;
      const label = r.frameworkType === 'ASD_ESSENTIALS'
        ? 'ASD Essentials (Oct 2026) — Principles, Actions & Domains'
        : 'ASD Essential Eight (2024) — Maturity Levels (ML1–ML3)';
      return `<button type="button" class="btn ${active ? 'primary' : ''}" data-e8rel="${escapeHtml(r.release)}">${escapeHtml(label)}</button>`;
    }).join('');

    bar.querySelectorAll('button[data-e8rel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextRel = btn.dataset.e8rel;
        if (nextRel === e8.release) return;
        e8.release = nextRel;
        e8.strategy = '';
        e8.chapter = '';
        e8.functions = {};
        e8.levels = {};
        e8.alpha = '';
        document.getElementById('e8Release').value = nextRel;
        loadE8Data();
      });
    });
  }

  function renderOverviewCards() {
    const el = document.getElementById('e8Overview');
    if (!el) return;
    if (!e8.strategies.length) {
      el.innerHTML = '';
      return;
    }

    const heading = e8.isEssentials
      ? 'ASD Essentials — 8 Domains Across Priority Phases (click a domain to filter)'
      : 'ASD Essential Eight — 8 Mitigation Strategies (click a strategy to filter)';
    const filterInfo = e8.strategy
      ? 'Filtered: ' + escapeHtml(e8.strategy) + ' (click again to clear)'
      : (e8.isEssentials ? 'Showing all 8 capability & technical domains' : 'Showing all 8 mitigation strategies');

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>${heading}</span>
          <span class="meta-line">${filterInfo}</span>
        </div>
        <div class="e8-grid">
          ${e8.strategies.map((s) => `
            <div class="e8-card ${e8.strategy === s.id ? 'active' : ''}" data-e8strat="${escapeHtml(s.id)}" title="${escapeHtml(s.summary || s.name)}">
              <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.86rem;gap:6px;">
                <span>${escapeHtml(s.name)}</span>
                <span style="white-space:nowrap;">${s.count}${s.phase ? ' &bull; ' + escapeHtml(s.phase) : ''}</span>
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
        renderOverviewCards();
        renderE8List();
      });
    });
  }

  function renderCheckboxGroup(containerId, itemsList, stateMap, attrName) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!itemsList || !itemsList.length) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = itemsList.map((val) => {
      if (stateMap[val] === undefined) stateMap[val] = false;
      return `<label class="check-chip"><input type="checkbox" data-${attrName}="${escapeHtml(val)}" ${stateMap[val] ? 'checked' : ''}> ${escapeHtml(val)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      stateMap[e.target.getAttribute('data-' + attrName)] = e.target.checked;
      renderE8List();
    }));
  }

  async function loadE8Data() {
    document.getElementById('e8List').innerHTML = '<div class="empty">Loading ASD framework data...</div>';
    e8.renderLimit = 200;
    renderModeBar();

    const data = await fetchJson(`/v1/e8/controls?release=${encodeURIComponent(e8.release)}&limit=2000`);
    e8.items = data.results || [];

    const meta = e8.releases.find((r) => r.release === e8.release);
    e8.isEssentials = Boolean(meta && meta.frameworkType === 'ASD_ESSENTIALS');
    if (window.trackCatalogView) {
      window.trackCatalogView({ catalog: e8.isEssentials ? 'ASD_ESSENTIALS' : 'E8' });
    }
    e8.strategies = meta ? (e8.isEssentials ? (meta.domains || meta.strategies || []) : (meta.strategies || [])) : [];
    e8.chapters = meta && meta.chapters ? meta.chapters : [];

    document.getElementById('e8Details').textContent = meta
      ? `${e8.isEssentials ? 'Actions' : 'Requirements'}: ${meta.totalControls} | ${e8.isEssentials ? 'Domains' : 'Strategies'}: ${e8.strategies.length} | File: ${meta.filename}`
      : '';

    // Toggle ASD Essentials specific filters
    const chapRow = document.getElementById('e8ChapterRow');
    const funcWrap = document.getElementById('e8FunctionWrap');
    const lvlLabel = document.getElementById('e8LevelLabel');
    const apiLink = document.getElementById('e8ApiLink');
    if (apiLink) {
      apiLink.innerHTML = `<a href="${API_BASE}/v1/e8/controls?release=${encodeURIComponent(e8.release)}" target="_blank">${e8.isEssentials ? 'ASD Essentials JSON API' : 'Essential Eight JSON API'}</a>`;
    }

    if (chapRow) {
      chapRow.style.display = e8.isEssentials ? 'flex' : 'none';
      const cSel = document.getElementById('e8ChapterFilter');
      if (cSel && e8.isEssentials) {
        cSel.innerHTML = '<option value="">All Chapters (IT, OT, Cloud)</option>' + e8.chapters.map((ch) =>
          `<option value="${escapeHtml(ch.id)}">${escapeHtml(ch.name)} (${ch.count})</option>`
        ).join('');
        cSel.value = e8.chapters.some((c) => c.id === e8.chapter) ? e8.chapter : '';
        e8.chapter = cSel.value;
      }
    }

    if (funcWrap) {
      funcWrap.style.display = e8.isEssentials ? 'block' : 'none';
      if (e8.isEssentials) {
        renderCheckboxGroup('e8FunctionGroup', (meta && meta.functions) || ['Govern', 'Identify', 'Protect', 'Detect', 'Respond'], e8.functions, 'e8fn');
      }
    }

    if (lvlLabel) {
      lvlLabel.textContent = e8.isEssentials ? 'Priority Phase' : 'Maturity Level';
    }

    const sSel = document.getElementById('e8StrategyFilter');
    const prevStrat = e8.strategy;
    sSel.innerHTML = `<option value="">${e8.isEssentials ? 'All 8 Domains' : 'All 8 Strategies'}</option>` + e8.strategies.map((s) =>
      `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${s.count})</option>`
    ).join('');
    sSel.value = e8.strategies.some((s) => s.id === prevStrat) ? prevStrat : '';
    e8.strategy = sSel.value;

    const lvlChoices = e8.isEssentials
      ? ((meta && meta.phases) || ['Continuous', 'Phase 1', 'Phase 2', 'Phase 3'])
      : ((meta && meta.levels) || ['ML1', 'ML2', 'ML3']);
    renderCheckboxGroup('e8LevelGroup', lvlChoices, e8.levels, 'e8lvl');

    renderOverviewCards();
    renderE8List();
  }

  function renderE8List() {
    const activeLevels = Object.keys(e8.levels).filter((l) => e8.levels[l]);
    const activeFuncs = Object.keys(e8.functions).filter((f) => e8.functions[f]);
    const singleLevel = activeLevels.length === 1 ? activeLevels[0] : '';
    const singleFunc = activeFuncs.length === 1 ? activeFuncs[0] : '';

    document.getElementById('e8ExportBtn').href = e8.isEssentials
      ? `${API_BASE}/v1/e8/export.csv?release=${encodeURIComponent(e8.release)}&chapter=${encodeURIComponent(e8.chapter)}&domain=${encodeURIComponent(e8.strategy)}&func=${encodeURIComponent(singleFunc)}&phase=${encodeURIComponent(singleLevel)}&q=${encodeURIComponent(e8.search)}`
      : `${API_BASE}/v1/e8/export.csv?release=${encodeURIComponent(e8.release)}&strategy=${encodeURIComponent(e8.strategy)}&level=${encodeURIComponent(singleLevel)}&q=${encodeURIComponent(e8.search)}`;

    const terms = e8.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = e8.items.filter((c) => {
      if (e8.isEssentials) {
        if (e8.chapter && c.chapter !== e8.chapter) return false;
        if (e8.strategy && c.domain !== e8.strategy) return false;
        if (activeFuncs.length && !activeFuncs.includes(c.function)) return false;
        if (activeLevels.length && !activeLevels.includes(c.phase)) return false;
      } else {
        if (e8.strategy && c.strategyId !== e8.strategy) return false;
        if (activeLevels.length && !activeLevels.includes(c.level)) return false;
      }
      if (terms.length) {
        const hay = [
          c.id, c.chapter, c.domain, c.domainName, c.phase, c.function, c.principle,
          c.strategyId, c.strategyName, c.level, c.title, c.description, c.guidance, c.references,
        ].filter(Boolean).join(' ').toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });

    const getAlphaText = (c) => c.title || c.description || c.id;
    const listEl = document.getElementById('e8List');
    applyAlphaBar({
      listEl,
      barId: 'e8AlphaBar',
      totalUnfiltered: e8.items.length,
      itemsForCounts: baseFiltered,
      selected: e8.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        e8.alpha = nextAlpha;
        e8.renderLimit = 200;
        renderE8List();
      },
    });

    const filtered = filterByAlpha(baseFiltered, e8.alpha, getAlphaText);

    const itemNoun = e8.isEssentials ? 'ASD Essentials actions' : 'Essential Eight requirements';
    document.getElementById('e8MatchCount').innerHTML =
      `Showing <b>${Math.min(filtered.length, e8.renderLimit)}</b> of <b>${filtered.length}</b> matching ${itemNoun}`;

    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty">No ${itemNoun} match the selected filters.</div>`;
      document.getElementById('e8ShowAllBtn').style.display = 'none';
      return;
    }

    listEl.innerHTML = filtered.slice(0, e8.renderLimit).map((c, idx) => {
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, e8.search)}</div>`
        : '';

      if (e8.isEssentials) {
        const guidanceHtml = c.guidance
          ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Action Guidance &amp; ISM / Legacy E8 Alignment</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, e8.search)}</div>${refLine}<div class="meta-line" style="margin-top:4px;"><b>Effectiveness Scale:</b> Not Assessed &bull; Not Effective &bull; Partially Effective &bull; Fully Effective</div></details>`
          : refLine;

        return `
          <div class="control-card nochange">
            <div class="card-top">
              <span class="ctrl-idx">#${idx + 1}</span>
              <a class="ctrl-id" href="${API_BASE}/v1/e8/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(e8.release)}" target="_blank">${escapeHtml(c.id)}</a>
              <span class="badge ml">${escapeHtml(c.function)}</span>
              <span class="badge original">${escapeHtml(c.chapter)}</span>
              <span class="badge nochange">${escapeHtml(c.phase)}</span>
            </div>
            <div class="breadcrumb">${escapeHtml(c.domainName)}${c.principle ? ' &rsaquo; ' + escapeHtml(c.principle) : ''}</div>
            <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, e8.search)}</div>
            <div class="stmt-text">${highlightText(c.description, e8.search)}</div>
            ${guidanceHtml}
          </div>
        `;
      }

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
    showBtn.textContent = `Show all ${filtered.length} matching ${itemNoun}`;
  }

  window.initE8Tab = async function () {
    if (e8.initialized) return;
    e8.initialized = true;

    try {
      const relData = await fetchJson('/v1/e8/releases');
      e8.releases = relData.releases || [];
      if (!e8.releases.length) {
        document.getElementById('e8List').innerHTML = '<div class="empty">No E8 / ASD Essentials dataset JSON found in data/e8/.</div>';
        return;
      }

      const rSel = document.getElementById('e8Release');
      rSel.innerHTML = e8.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)}</option>`
      ).join('');
      const defaultRel = relData.latest || e8.releases[0].release;
      if (e8.pendingRelease && e8.releases.some((r) => r.release === e8.pendingRelease)) {
        e8.release = e8.pendingRelease;
      } else {
        e8.release = defaultRel;
      }
      e8.pendingRelease = '';
      rSel.value = e8.release;

      rSel.addEventListener('change', (e) => {
        e8.release = e.target.value;
        e8.strategy = '';
        e8.chapter = '';
        e8.functions = {};
        e8.levels = {};
        loadE8Data();
      });
      const chapSel = document.getElementById('e8ChapterFilter');
      if (chapSel) {
        chapSel.addEventListener('change', (e) => {
          e8.chapter = e.target.value;
          renderE8List();
        });
      }
      document.getElementById('e8StrategyFilter').addEventListener('change', (e) => {
        e8.strategy = e.target.value;
        renderOverviewCards();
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
    } catch (err) {
      e8.initialized = false;
      const listEl = document.getElementById('e8List');
      if (listEl) {
        listEl.innerHTML = `<div class="empty">Failed to load ASD Essentials / Essential Eight (${escapeHtml(err.message)}). Click the tab again to retry.</div>`;
      }
    }
  };

  window.setE8Release = function (targetRelease) {
    if (!targetRelease) return;
    if (!e8.releases.length) {
      e8.pendingRelease = targetRelease;
      return;
    }
    if (e8.release === targetRelease) return;
    if (!e8.releases.some((r) => r.release === targetRelease)) return;
    e8.pendingRelease = '';
    e8.release = targetRelease;
    e8.strategy = '';
    e8.chapter = '';
    e8.functions = {};
    e8.levels = {};
    const rSel = document.getElementById('e8Release');
    if (rSel) rSel.value = targetRelease;
    loadE8Data();
  };
})();
