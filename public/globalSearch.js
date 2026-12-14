(function () {
  const { escapeHtml, highlightText, fetchJson } = window.NismHelpers;

  const TAB_FILTER_CONFIG = {
    explorer: {
      searchId: 'searchInput',
      selectIds: ['guidelineSelect'],
      enableStatusNochange: 'statusRow',
    },
    pspf: {
      searchId: 'pspfSearch',
      selectIds: ['pspfSectionFilter'],
      enableStatusNochange: 'pspfStatusRow',
    },
    nist: {
      searchId: 'nistSearch',
      selectIds: ['nistFamilyFilter'],
      ensureCheckbox: 'nistEnhCheck',
    },
    e8: {
      searchId: 'e8Search',
      selectIds: ['e8ChapterFilter', 'e8StrategyFilter'],
      releaseBarId: 'e8ModeBar',
    },
    disp: {
      searchId: 'dispSearch',
      selectIds: ['dispPillarFilter'],
    },
    fips: {
      searchId: 'fipsSearch',
      selectIds: ['fipsStandardFilter', 'fipsCategoryFilter'],
    },
    aescsf: {
      searchId: 'aescsfSearch',
      selectIds: ['aescsfDomainFilter', 'aescsfTypeFilter'],
    },
    nato: {
      searchId: 'natoSearch',
      selectIds: ['natoStandardFilter', 'natoCategoryFilter'],
    },
    mitre: {
      searchId: 'mitreSearch',
      selectIds: ['mitreStandardFilter', 'mitreCategoryFilter'],
    },
    irap: {
      searchId: 'irapSearch',
      selectIds: ['irapStandardFilter', 'irapCategoryFilter'],
    },
    soc2: {
      searchId: 'soc2Search',
      selectIds: ['soc2StandardFilter', 'soc2CategoryFilter'],
    },
    cps234: {
      searchId: 'cps234Search',
      selectIds: ['cps234StandardFilter', 'cps234CategoryFilter'],
    },
    iso: {
      searchId: 'isoSearch',
      selectIds: ['isoStandardFilter', 'isoCategoryFilter'],
    },
    zta: {
      searchId: 'ztaSearch',
      selectIds: ['ztaStandardFilter', 'ztaCategoryFilter'],
    },
    asvs: {
      searchId: 'asvsSearch',
      selectIds: ['asvsStandardFilter', 'asvsCategoryFilter'],
    },
    cis: {
      searchId: 'cisSearch',
      selectIds: ['cisStandardFilter', 'cisCategoryFilter'],
    },
  };

  const state = {
    isOpen: false,
    query: '',
    framework: 'ALL',
    loading: false,
    data: null,
    error: '',
    timer: null,
    reqSeq: 0,
    catalogMeta: null,
    showAllCatalogs: false,
    lastTrackedAt: {},
  };

  let modalEl = null;
  let returnFocusEl = null;
  let modalInput = null;
  let modalSummary = null;
  let modalFilters = null;
  let modalResults = null;

  function catalogSummaryText() {
    const meta = state.catalogMeta;
    if (!meta || !meta.catalogs || !meta.catalogs.length) {
      return 'Search across all live frameworks, standards & policies simultaneously';
    }
    const countSuffix = Number(meta.totalControls) > 0 ? ` (${Number(meta.totalControls).toLocaleString()} controls)` : '';
    return `Searching ${meta.totalCatalogs} LIVE catalogs${countSuffix}: ${meta.catalogs.map((c) => c.label).join(', ')}`;
  }

  function ensureModal() {
    if (modalEl) return;
    modalEl = document.createElement('div');
    modalEl.id = 'globalSearchModal';
    modalEl.className = 'gs-backdrop';
    modalEl.setAttribute('aria-hidden', 'true');
    modalEl.setAttribute('inert', '');
    modalEl.innerHTML = `
      <div class="gs-dialog" role="dialog" aria-modal="true" aria-labelledby="gsTitle">
        <div class="gs-header">
          <div class="gs-title-row">
            <div>
              <h2 id="gsTitle" class="gs-title">Cross-Framework Search</h2>
              <div id="gsModalSub" class="gs-sub">${escapeHtml(catalogSummaryText())}</div>
            </div>
            <button type="button" id="gsCloseBtn" class="btn" aria-label="Close search">&times; Close <kbd class="gs-kbd">Esc</kbd></button>
          </div>
          <div class="gs-input-wrap">
            <svg class="gs-input-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input type="text" id="gsModalInput" class="gs-input" placeholder='Try "MFA", "ISM-1507", "AC-2", "AES-256", "patching", "OT"...' autocomplete="off" />
            <button type="button" id="gsClearBtn" class="gs-clear-btn" style="display:none;" aria-label="Clear search">&times;</button>
          </div>
          <div id="gsFilters" class="gs-filters"></div>
        </div>
        <div id="gsSummary" class="gs-summary">Type a keyword or control ID to search across all LIVE frameworks, standards &amp; policies.</div>
        <div id="gsResults" class="gs-results"></div>
      </div>
    `;
    document.body.appendChild(modalEl);

    modalInput = document.getElementById('gsModalInput');
    modalSummary = document.getElementById('gsSummary');
    modalFilters = document.getElementById('gsFilters');
    modalResults = document.getElementById('gsResults');

    document.getElementById('gsCloseBtn').addEventListener('click', closeSearchModal);
    document.getElementById('gsClearBtn').addEventListener('click', () => {
      state.query = '';
      state.framework = 'ALL';
      state.data = null;
      modalInput.value = '';
      document.getElementById('gsClearBtn').style.display = 'none';
      renderSearchBody();
      modalInput.focus();
    });

    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) closeSearchModal();
    });

    modalInput.addEventListener('input', (e) => {
      state.query = e.target.value;
      document.getElementById('gsClearBtn').style.display = state.query ? 'inline-flex' : 'none';
      scheduleSearch();
    });

    renderSearchBody();
  }

  function scheduleSearch() {
    if (state.timer) clearTimeout(state.timer);
    if (!state.query.trim()) {
      state.data = null;
      state.error = '';
      state.loading = false;
      renderSearchBody();
      return;
    }
    state.loading = true;
    renderSearchBody();
    state.timer = setTimeout(runSearch, 160);
  }

  async function runSearch() {
    const q = state.query.trim();
    if (!q) return;
    const seq = ++state.reqSeq;
    state.loading = true;
    state.error = '';
    try {
      const url = `/v1/search?q=${encodeURIComponent(q)}&framework=${encodeURIComponent(state.framework)}&limit=100`;
      const data = await fetchJson(url);
      if (seq !== state.reqSeq) return;
      state.data = data;
      state.loading = false;
      renderSearchBody();
    } catch (err) {
      if (seq !== state.reqSeq) return;
      state.loading = false;
      state.error = err.message || 'Search failed';
      renderSearchBody();
    }
  }

  function trimSnippet(text, query) {
    const str = String(text || '').replace(/\s+/g, ' ').trim();
    if (!str) return '';
    if (str.length <= 240) return str;
    const terms = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    let idx = -1;
    const lower = str.toLowerCase();
    for (const t of terms) {
      const pos = lower.indexOf(t);
      if (pos !== -1 && (idx === -1 || pos < idx)) idx = pos;
    }
    if (idx <= 80) return str.slice(0, 240) + '...';
    const start = Math.max(0, idx - 70);
    return (start > 0 ? '...' : '') + str.slice(start, start + 240) + (start + 240 < str.length ? '...' : '');
  }

  function renderFrameworkPills() {
    if (!modalFilters) return;
    if (!state.data || !state.query.trim()) {
      modalFilters.innerHTML = '';
      return;
    }
    const total = state.data.totalMatches || 0;
    const fws = (state.data.frameworks || []).filter((f) => f.count > 0 || f.key === state.framework);
    const pills = [
      `<button type="button" class="gs-chip ${state.framework === 'ALL' ? 'active' : ''}" data-gsfw="ALL">All Frameworks <span>${total}</span></button>`,
    ].concat(
      fws.map((f) =>
        `<button type="button" class="gs-chip ${state.framework === f.key ? 'active' : ''}" data-gsfw="${escapeHtml(f.key)}">${escapeHtml(f.label)} <span>${f.count}</span></button>`
      )
    );
    modalFilters.innerHTML = pills.join('');
    modalFilters.querySelectorAll('.gs-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextFw = btn.dataset.gsfw;
        if (nextFw === state.framework) return;
        state.framework = nextFw;
        if (nextFw && nextFw !== 'ALL') {
          trackCatalogView({ catalog: nextFw });
        }
        runSearch();
      });
    });
  }

  function renderQuickSuggestions() {
    const prompts = ['MFA', 'encryption', 'logging', 'patching', 'incident', 'OT', 'ISM-1507', 'AC-2'];
    return `
      <div class="gs-empty-state">
        <div class="gs-empty-title">Search across all frameworks at once</div>
        <div class="gs-empty-sub">Enter a topic, standard reference, or control ID—or click a quick topic below:</div>
        <div class="gs-suggestions">
          ${prompts.map((p) => `<button type="button" class="gs-suggest-btn" data-gssug="${escapeHtml(p)}">${escapeHtml(p)}</button>`).join('')}
        </div>
      </div>
    `;
  }

  function renderSearchBody() {
    if (!modalEl) return;
    renderFrameworkPills();

    const q = state.query.trim();
    if (!q) {
      modalSummary.textContent = catalogSummaryText() + '.';
      modalResults.innerHTML = renderQuickSuggestions();
      modalResults.querySelectorAll('[data-gssug]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.query = btn.dataset.gssug;
          state.framework = 'ALL';
          modalInput.value = state.query;
          document.getElementById('gsClearBtn').style.display = 'inline-flex';
          runSearch();
        });
      });
      return;
    }

    if (state.loading && !state.data) {
      modalSummary.textContent = 'Searching across all frameworks...';
      modalResults.innerHTML = '<div class="empty">Searching frameworks...</div>';
      return;
    }

    if (state.error) {
      modalSummary.textContent = 'Search error';
      modalResults.innerHTML = `<div class="empty">Error: ${escapeHtml(state.error)}</div>`;
      return;
    }

    const data = state.data;
    if (!data) return;
    const results = data.results || [];
    const total = data.totalMatches || 0;
    modalSummary.innerHTML = state.loading
      ? 'Updating results...'
      : `Found <b>${total}</b> matching item${total === 1 ? '' : 's'} across frameworks` +
        (results.length < total && state.framework === 'ALL' ? ` (showing top ${results.length}; click a framework pill above to view all matches)` : '');

    if (!results.length) {
      modalResults.innerHTML = `<div class="empty">No controls matched "<b>${escapeHtml(q)}</b>"${state.framework !== 'ALL' ? ' in ' + escapeHtml(state.framework) : ''}.</div>`;
      return;
    }

    modalResults.innerHTML = results.map((r, idx) => {
      const crumb = [r.guideline, r.section, r.topic].filter(Boolean).join(' › ');
      const badges = (r.badges || []).slice(0, 4).map((b) => `<span class="badge nochange">${escapeHtml(b)}</span>`).join(' ');
      const snippet = trimSnippet(r.description || r.guidance || '', q);
      return `
        <article class="gs-result-card">
          <div class="gs-result-top">
            <span class="gs-fw-badge gs-fw-${escapeHtml(r.framework.toLowerCase())}">${escapeHtml(r.frameworkLabel)}</span>
            <button type="button" class="gs-id-link" data-gs-open="${idx}" title="Open in ${escapeHtml(r.frameworkLabel)}">${highlightText(r.id, q)}</button>
            ${badges}
            <div class="gs-result-actions">
              <button type="button" class="btn gs-copy-btn" data-gs-copy="${escapeHtml(r.id)}">Copy ID</button>
              <button type="button" class="btn gs-soa-btn" data-gs-soa="${idx}" title="Open directly in GRC Workspace (SoA)">Assess in SoA</button>
              <button type="button" class="btn primary gs-open-btn" data-gs-open="${idx}">Open &rarr;</button>
            </div>
          </div>
          ${r.title ? `<div class="gs-result-title">${highlightText(r.title, q)}</div>` : ''}
          ${crumb ? `<div class="breadcrumb" style="margin-bottom:4px;">${highlightText(crumb, q)}</div>` : ''}
          ${snippet ? `<div class="gs-result-desc">${highlightText(snippet, q)}</div>` : ''}
        </article>
      `;
    }).join('');

    modalResults.querySelectorAll('[data-gs-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = results[parseInt(btn.dataset.gsOpen, 10)];
        if (item) jumpToControl(item);
      });
    });

    modalResults.querySelectorAll('[data-gs-soa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = results[parseInt(btn.dataset.gsSoa, 10)];
        if (!item) return;
        closeSearchModal();
        const soaFw = item.framework === 'ASD_ESSENTIALS' ? 'E8' : item.framework;
        if (window.openControlInSoa) {
          window.openControlInSoa({
            framework: soaFw,
            release: item.release || null,
            controlId: item.id,
          });
        }
      });
    });

    modalResults.querySelectorAll('[data-gs-copy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const text = btn.dataset.gsCopy;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(() => {});
        }
        const orig = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = orig; }, 1200);
      });
    });
  }

  function applyTargetFilter(item, attempt) {
    const cfg = TAB_FILTER_CONFIG[item.tab];
    if (!cfg) return;

    // Wait briefly if E8 mode bar hasn't populated yet on first tab open
    if (cfg.releaseBarId && item.release) {
      const bar = document.getElementById(cfg.releaseBarId);
      const targetBtn = bar ? bar.querySelector(`button[data-e8rel="${item.release}"]`) : null;
      if (!targetBtn && (attempt || 0) < 15) {
        setTimeout(() => applyTargetFilter(item, (attempt || 0) + 1), 100);
        return;
      }
      if (targetBtn && !targetBtn.classList.contains('primary')) {
        targetBtn.click();
        setTimeout(() => applyTargetFilter(item, 99), 180);
        return;
      }
    }

    if (cfg.selectIds) {
      cfg.selectIds.forEach((sid) => {
        const sel = document.getElementById(sid);
        if (sel && sel.value) {
          sel.value = '';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    }

    if (cfg.ensureCheckbox && String(item.id).includes('(')) {
      const cb = document.getElementById(cfg.ensureCheckbox);
      if (cb && !cb.checked) {
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    if (cfg.enableStatusNochange) {
      const row = document.getElementById(cfg.enableStatusNochange);
      const nochangeOff = row ? row.querySelector('.pill-toggle.nochange.off') : null;
      if (nochangeOff) nochangeOff.click();
    }

    const searchInput = document.getElementById(cfg.searchId);
    if (searchInput) {
      searchInput.value = item.id;
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function jumpToControl(item) {
    closeSearchModal();
    if (item && item.framework) {
      trackCatalogView({ catalog: item.framework, tab: item.tab, release: item.release });
    }
    if (window.switchGrcTab) {
      window.switchGrcTab(item.tab);
    }
    setTimeout(() => applyTargetFilter(item, 0), 80);
  }

  function openSearchModal(initialQuery, initialFramework) {
    ensureModal();
    state.isOpen = true;
    const opener = document.activeElement;
    returnFocusEl = (opener && opener !== document.body && !modalEl.contains(opener)) ? opener : null;
    modalEl.classList.add('is-open');
    modalEl.removeAttribute('inert');
    modalEl.setAttribute('aria-hidden', 'false');
    if (typeof initialQuery === 'string' && initialQuery.trim()) {
      state.query = initialQuery.trim();
      state.framework = initialFramework || 'ALL';
      modalInput.value = state.query;
      document.getElementById('gsClearBtn').style.display = 'inline-flex';
      runSearch();
    } else {
      state.framework = initialFramework || 'ALL';
      renderSearchBody();
    }
    setTimeout(() => {
      if (modalInput) {
        modalInput.focus();
        modalInput.select();
      }
    }, 30);
  }

  function closeSearchModal() {
    if (!modalEl) return;
    state.isOpen = false;
    modalEl.classList.remove('is-open');
    // Move focus out before hiding, so a focused element is never inside an
    // aria-hidden subtree; inert also keeps hidden controls out of tab order.
    const active = document.activeElement;
    if (active && modalEl.contains(active)) {
      if (returnFocusEl && document.contains(returnFocusEl)) returnFocusEl.focus({ preventScroll: true });
      else active.blur();
    }
    returnFocusEl = null;
    modalEl.setAttribute('inert', '');
    modalEl.setAttribute('aria-hidden', 'true');
  }

  // Bind header trigger, Snapshot hero search, and keyboard shortcuts
  function bindTriggers() {
    const navTrigger = document.getElementById('globalSearchTrigger');
    if (navTrigger) {
      navTrigger.addEventListener('click', () => openSearchModal());
    }

    const heroForm = document.getElementById('heroGlobalSearchForm');
    const heroInput = document.getElementById('heroGlobalSearchInput');
    if (heroForm && heroInput) {
      heroForm.addEventListener('submit', (e) => {
        e.preventDefault();
        openSearchModal(heroInput.value || '');
      });
    }

    document.querySelectorAll('[data-hero-search]').forEach((btn) => {
      btn.addEventListener('click', () => openSearchModal(btn.dataset.heroSearch));
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (state.isOpen) closeSearchModal();
        else openSearchModal();
        return;
      }
      if (e.key === 'Escape' && state.isOpen) {
        e.preventDefault();
        closeSearchModal();
        return;
      }
      if (e.key === '/' && !state.isOpen) {
        const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          e.preventDefault();
          openSearchModal();
        }
      }
    });
  }

  const FALLBACK_CATALOG_META = {
    totalCatalogs: 16,
    totalControls: null,
    catalogs: [
      { key: 'ISM', label: 'ISM', kind: 'Framework', tab: 'explorer', release: null, count: null, addedOrder: 1, viewCount: 0 },
      { key: 'PSPF', label: 'PSPF', kind: 'Policy', tab: 'pspf', release: null, count: null, addedOrder: 2, viewCount: 0 },
      { key: 'NIST', label: 'NIST 800-53', kind: 'Standard', tab: 'nist', release: null, count: null, addedOrder: 3, viewCount: 0 },
      { key: 'E8', label: 'Essential Eight (2024)', kind: 'Framework', tab: 'e8', release: '2024', count: null, addedOrder: 4, viewCount: 0 },
      { key: 'DISP', label: 'DISP', kind: 'Policy', tab: 'disp', release: null, count: null, addedOrder: 5, viewCount: 0 },
      { key: 'FIPS', label: 'FIPS', kind: 'Standard', tab: 'fips', release: null, count: null, addedOrder: 6, viewCount: 0 },
      { key: 'AESCSF', label: 'AESCSF v2', kind: 'Framework', tab: 'aescsf', release: null, count: null, addedOrder: 7, viewCount: 0 },
      { key: 'ASD_ESSENTIALS', label: 'ASD Essentials (2026)', kind: 'Framework', tab: 'e8', release: '2026-essentials', count: null, addedOrder: 8, viewCount: 0 },
      { key: 'NATO', label: 'NATO Standards', kind: 'Standard', tab: 'nato', release: null, count: null, addedOrder: 9, viewCount: 0 },
      { key: 'MITRE', label: 'MITRE ATT&CK', kind: 'Framework', tab: 'mitre', release: null, count: null, addedOrder: 10, viewCount: 0 },
      { key: 'IRAP', label: 'IRAP', kind: 'Framework', tab: 'irap', release: null, count: null, addedOrder: 11, viewCount: 0 },
      { key: 'SOC2', label: 'SOC 2', kind: 'Standard', tab: 'soc2', release: null, count: null, addedOrder: 12, viewCount: 0 },
      { key: 'CPS234', label: 'APRA CPS 234', kind: 'Standard', tab: 'cps234', release: null, count: null, addedOrder: 13, viewCount: 0 },
      { key: 'ISO', label: 'ISO 27001 / 27002', kind: 'Standard', tab: 'iso', release: null, count: null, addedOrder: 14, viewCount: 0 },
      { key: 'ZTA', label: 'NIST 800-207 (ZTA)', kind: 'Standard', tab: 'zta', release: null, count: null, addedOrder: 15, viewCount: 0 },
      { key: 'ASVS', label: 'OWASP ASVS 5.0', kind: 'Standard', tab: 'asvs', release: null, count: null, addedOrder: 16, viewCount: 0 },
      { key: 'CIS', label: 'CIS Controls v8', kind: 'Framework', tab: 'cis', release: null, count: null, addedOrder: 17, viewCount: 0 },
    ],
  };

  function resolveCatalogKey(opts) {
    if (!opts || typeof opts !== 'object') return '';
    if (opts.catalog) return String(opts.catalog).trim().toUpperCase();
    const tab = String(opts.tab || '').trim().toLowerCase();
    const rel = String(opts.release || '').trim().toLowerCase();
    const TAB_TO_KEY = {
      explorer: 'ISM',
      pspf: 'PSPF',
      nist: 'NIST',
      disp: 'DISP',
      fips: 'FIPS',
      aescsf: 'AESCSF',
      nato: 'NATO',
      mitre: 'MITRE',
      irap: 'IRAP',
      soc2: 'SOC2',
      cps234: 'CPS234',
      iso: 'ISO',
      zta: 'ZTA',
      asvs: 'ASVS',
      cis: 'CIS',
    };
    if (tab === 'e8') {
      return rel === '2024' ? 'E8' : 'ASD_ESSENTIALS';
    }
    return TAB_TO_KEY[tab] || '';
  }

  function formatAddedShort(val) {
    if (!val) return 'Recent';
    const str = String(val).trim();
    const ts = Date.parse(str.includes('T') ? str : str.replace(' ', 'T') + 'Z');
    if (!Number.isFinite(ts)) return 'Recent';
    const d = new Date(ts);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `Added ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }

  function formatViewLabel(n) {
    const num = Number(n) || 0;
    return `${num.toLocaleString()} ${num === 1 ? 'view' : 'views'}`;
  }

  function getHighlights(meta) {
    const catalogs = Array.isArray(meta && meta.catalogs) ? meta.catalogs : [];
    const recent = Array.isArray(meta && meta.recent) && meta.recent.length
      ? meta.recent.slice(0, 3)
      : catalogs.slice().sort((a, b) => (b.addedOrder || 0) - (a.addedOrder || 0)).slice(0, 3);
    const recentKeys = new Set(recent.map((c) => c.key));
    const popularPool = catalogs.filter((c) => !recentKeys.has(c.key));
    const popular = Array.isArray(meta && meta.popular) && meta.popular.length
      ? meta.popular.slice(0, 3)
      : (popularPool.length ? popularPool : catalogs)
        .slice()
        .sort((a, b) => ((b.viewCount || 0) - (a.viewCount || 0)) || ((b.count || 0) - (a.count || 0)))
        .slice(0, 3);
    return { recent, popular };
  }

  function renderCatalogTile(c, subLabel) {
    const kind = c.kind || 'Framework';
    const tileCount = c.count != null ? Number(c.count).toLocaleString() : 'Live';
    const relAttr = c.release ? ` data-live-release="${escapeHtml(c.release)}"` : '';
    return `
      <button type="button" class="hero-cat-tile" data-live-fw="${escapeHtml(c.key)}" data-live-tab="${escapeHtml(c.tab)}"${relAttr} title="Open ${escapeHtml(c.label)} or filter hero query within it">
        <span class="hero-cat-main">
          <span class="hero-cat-name">${escapeHtml(c.label)}</span>
          <span class="hero-cat-stat">${escapeHtml(subLabel)} &middot; ${escapeHtml(kind)}</span>
        </span>
        <span class="hero-cat-right">
          <span class="hero-cat-count">${escapeHtml(tileCount)}</span>
          <span class="snap-row-arrow" aria-hidden="true">&rarr;</span>
        </span>
      </button>
    `;
  }

  async function trackCatalogView(opts) {
    const key = resolveCatalogKey(opts);
    if (!key) return;
    const now = Date.now();
    if (state.lastTrackedAt[key] && (now - state.lastTrackedAt[key]) < 2500) {
      return;
    }
    state.lastTrackedAt[key] = now;

    try {
      const res = await fetch((window.API_BASE || '') + '/v1/search/catalogs/view', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ catalog: key }),
      });
      if (res.ok) {
        const updated = await res.json().catch(() => null);
        if (updated && state.catalogMeta && Array.isArray(state.catalogMeta.catalogs)) {
          const item = state.catalogMeta.catalogs.find((c) => c.key === key);
          if (item) {
            item.viewCount = Number(updated.viewCount) || ((Number(item.viewCount) || 0) + 1);
            item.lastViewedAt = updated.lastViewedAt || item.lastViewedAt;
          }
          const { recent, popular } = getHighlights(Object.assign({}, state.catalogMeta, { recent: null, popular: null }));
          state.catalogMeta.recent = recent;
          state.catalogMeta.popular = popular;
          renderHeroLiveScope(state.catalogMeta);
        }
      }
    } catch (_err) {
      // Ignore view-tracking network failures silently
    }
  }

  function renderHeroLiveScope(meta) {
    if (!meta || !Array.isArray(meta.catalogs)) return;
    const count = meta.totalCatalogs || meta.catalogs.length;
    const hasTotals = Number(meta.totalControls) > 0;
    const totalCtrls = hasTotals ? Number(meta.totalControls).toLocaleString() : '—';

    const kindCounts = { Framework: 0, Standard: 0, Policy: 0 };
    const byKey = {};
    meta.catalogs.forEach((c) => {
      const k = c.kind || 'Framework';
      kindCounts[k] = (kindCounts[k] || 0) + 1;
      byKey[c.key] = c;
    });
    const breakdown = [
      kindCounts.Framework ? `${kindCounts.Framework} Frameworks` : '',
      kindCounts.Standard ? `${kindCounts.Standard} Standards` : '',
      kindCounts.Policy ? `${kindCounts.Policy} Policies` : '',
    ].filter(Boolean).join(' · ');

    const inputEl = document.getElementById('heroGlobalSearchInput');
    if (inputEl) {
      inputEl.placeholder = hasTotals
        ? `Search ${count} live catalogs (${totalCtrls} controls) — e.g. "MFA", "ISM-1507", "AC-2"...`
        : `Search ${count} live catalogs — e.g. "MFA", "ISM-1507", "AC-2"...`;
    }
    const submitBtn = document.getElementById('heroGlobalSearchBtn');
    if (submitBtn) {
      submitBtn.textContent = 'Search';
    }

    const navTrigger = document.getElementById('globalSearchTrigger');
    if (navTrigger) {
      const tip = hasTotals
        ? `Search across ${count} live catalogs (${totalCtrls} controls) — Ctrl+K or /`
        : `Search across ${count} live catalogs — Ctrl+K or /`;
      navTrigger.title = tip;
      navTrigger.setAttribute('aria-label', tip);
    }

    document.querySelectorAll('[data-fw-count-key]').forEach((el) => {
      const cat = byKey[el.dataset.fwCountKey];
      if (cat && cat.count != null) {
        const unit = cat.key === 'MITRE' ? 'techniques' : 'controls';
        el.textContent = `${Number(cat.count).toLocaleString()} ${unit}`;
      }
    });
    document.querySelectorAll('[data-fw-count-pair]').forEach((el) => {
      const keys = String(el.dataset.fwCountPair || '').split(',').map((k) => k.trim()).filter(Boolean);
      const sum = keys.reduce((acc, k) => acc + (byKey[k] && byKey[k].count != null ? Number(byKey[k].count) : 0), 0);
      if (sum > 0) el.textContent = `${sum.toLocaleString()} controls`;
    });

    const modalSub = document.getElementById('gsModalSub');
    if (modalSub) modalSub.textContent = catalogSummaryText();

    const scopeHost = document.getElementById('heroLiveSearchScope');
    if (scopeHost) {
      const { recent, popular } = getHighlights(meta);
      const showAll = state.showAllCatalogs || meta.catalogs.length <= 6;
      scopeHost.classList.toggle('is-expanded', showAll);

      if (showAll) {
        scopeHost.innerHTML = `
          <div class="snap-panel-card">
            <div class="snap-panel-head">
              <span class="snap-panel-title">All Live Catalogs (${Number(count)})</span>
              <span class="snap-panel-note">${escapeHtml(breakdown)}</span>
            </div>
            <div class="hero-catalog-grid">
              ${meta.catalogs.map((c) => renderCatalogTile(c, formatViewLabel(c.viewCount))).join('')}
            </div>
            ${meta.catalogs.length > 6 ? `
              <div class="snap-panel-foot">
                <button type="button" class="hero-tax-link" id="heroToggleAllBtn">Show Highlights (6)</button>
              </div>
            ` : ''}
          </div>
        `;
      } else {
        scopeHost.innerHTML = `
          <div class="snap-panel-card">
            <div class="snap-panel-head">
              <span class="snap-panel-title">Recently Added</span>
              <span class="snap-panel-note">Latest ${Number(recent.length)}</span>
            </div>
            <div class="hero-highlight-list">
              ${recent.map((c) => renderCatalogTile(c, formatAddedShort(c.addedAt))).join('')}
            </div>
            <div class="snap-panel-foot">
              <button type="button" class="hero-tax-link" id="heroToggleAllBtn">View All (${Number(count)})</button>
            </div>
          </div>
          <div class="snap-panel-card">
            <div class="snap-panel-head">
              <span class="snap-panel-title">Most Viewed</span>
              <span class="snap-panel-note">Top ${Number(popular.length)}</span>
            </div>
            <div class="hero-highlight-list">
              ${popular.map((c) => renderCatalogTile(c, formatViewLabel(c.viewCount))).join('')}
            </div>
            <div class="snap-panel-foot">
              <span class="snap-panel-note">Ctrl+K searches all catalogs</span>
            </div>
          </div>
        `;
      }

      scopeHost.querySelectorAll('[data-live-fw]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const fwKey = btn.dataset.liveFw;
          const tab = btn.dataset.liveTab;
          const rel = btn.dataset.liveRelease || '';
          trackCatalogView({ catalog: fwKey, tab, release: rel });
          const heroVal = (document.getElementById('heroGlobalSearchInput') || {}).value || '';
          if (heroVal.trim()) {
            openSearchModal(heroVal, fwKey);
          } else if (window.switchGrcTab && tab) {
            if (tab === 'e8' && rel && window.setE8Release) {
              window.setE8Release(rel);
            }
            window.switchGrcTab(tab);
          }
        });
      });
      const toggleBtn = document.getElementById('heroToggleAllBtn');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
          state.showAllCatalogs = !state.showAllCatalogs;
          renderHeroLiveScope(state.catalogMeta || meta);
        });
      }
    }
  }

  async function loadSearchCatalogs(silent) {
    try {
      const res = await fetch((window.API_BASE || '') + '/v1/search/catalogs');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const meta = await res.json();
      state.catalogMeta = meta;
      renderHeroLiveScope(meta);
    } catch (_e) {
      if (!silent) {
        state.catalogMeta = FALLBACK_CATALOG_META;
        renderHeroLiveScope(FALLBACK_CATALOG_META);
      }
    }
  }

  window.openGlobalSearch = openSearchModal;
  window.trackCatalogView = trackCatalogView;
  window.refreshHeroLiveCatalogs = () => loadSearchCatalogs(true);
  bindTriggers();
  loadSearchCatalogs(false);
})();
