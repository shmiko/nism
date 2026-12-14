// Page start-up for /ui (was inline in index2.html): links, tabs, then the feature scripts.
document.addEventListener('DOMContentLoaded', function () {
  var apiBase = window.API_BASE || '';

  // 1. Set navigation & intro links safely
  var logo = document.getElementById('brandLogo');
  if (logo) logo.src = apiBase + '/ui-assets/grccommand.svg';

  var brandLink = document.getElementById('brandHomeLink');
  if (brandLink) {
    brandLink.addEventListener('click', function (e) {
      e.preventDefault();
      if (window.switchGrcTab) window.switchGrcTab('home');
    });
  }

  var apiLink = document.getElementById('navApiLink');
  if (apiLink) apiLink.href = apiBase + '/api';

  var droneLink = document.getElementById('navDroneLink');
  if (droneLink) droneLink.href = apiBase + '/drone';

  var oscalLink = document.getElementById('navOscalLink');
  if (oscalLink) oscalLink.href = apiBase + '/oscal/';

  var classicLink = document.getElementById('v1UiLink');
  if (classicLink) classicLink.href = apiBase + '/ui-classic';

  if (document.getElementById('introApiBtn')) document.getElementById('introApiBtn').href = apiBase + '/api';
  if (document.getElementById('introApiDocsBtn')) document.getElementById('introApiDocsBtn').href = apiBase + '/api';
  if (document.getElementById('introDroneBtn')) document.getElementById('introDroneBtn').href = apiBase + '/drone';
  if (document.getElementById('introHeroDroneBtn')) document.getElementById('introHeroDroneBtn').href = apiBase + '/drone';
  if (document.getElementById('snapOscalBtn')) document.getElementById('snapOscalBtn').href = apiBase + '/oscal/';

  var snapTaxBtn = document.getElementById('snapOpenAllTaxBtn');
  if (snapTaxBtn) {
    snapTaxBtn.addEventListener('click', function () {
      if (window.openFrameworksMegaMenu) window.openFrameworksMegaMenu();
      else if (window.openGlobalSearch) window.openGlobalSearch();
    });
  }

  var snapCatTabs = document.getElementById('snapFwCatTabs');
  var snapFwFilter = document.getElementById('snapFwFilter');
  var snapFwGrid = document.getElementById('snapFwGrid');
  var snapFwEmpty = document.getElementById('snapFwEmpty');
  var activeSnapCat = 'all';

  function applySnapDirectoryFilter() {
    if (!snapFwGrid) return;
    var q = (snapFwFilter ? snapFwFilter.value : '').trim().toLowerCase();
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];
    var cards = snapFwGrid.querySelectorAll('.snap-fw-card');
    var visible = 0;
    cards.forEach(function (card) {
      var cats = String(card.dataset.fwcat || '').split(/\s+/).filter(Boolean);
      var catOk = activeSnapCat === 'all' || cats.indexOf(activeSnapCat) !== -1;
      var hay = ((card.dataset.fwsearch || '') + ' ' + (card.textContent || '')).toLowerCase();
      var textOk = !terms.length || terms.every(function (t) { return hay.indexOf(t) !== -1; });
      var show = catOk && textOk;
      card.style.display = show ? '' : 'none';
      if (show) visible += 1;
    });
    if (snapFwEmpty) snapFwEmpty.style.display = visible === 0 ? '' : 'none';
  }

  if (snapCatTabs) {
    snapCatTabs.querySelectorAll('[data-fwcat]').forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        activeSnapCat = tabBtn.dataset.fwcat || 'all';
        snapCatTabs.querySelectorAll('[data-fwcat]').forEach(function (btn) {
          var isOn = btn === tabBtn;
          btn.classList.toggle('is-active', isOn);
          btn.setAttribute('aria-selected', isOn ? 'true' : 'false');
        });
        applySnapDirectoryFilter();
      });
    });
  }
  if (snapFwFilter) {
    snapFwFilter.addEventListener('input', applySnapDirectoryFilter);
  }

  // 2. Built-in DISP explorer (Essential Eight & AESCSF use e8.js & aescsf.js)
  var fwState = {
    disp: { loaded: false, bound: false, items: [], pillar: '', levels: {}, search: '', alpha: '' }
  };

  function renderDispList() {
    var H = window.NismHelpers;
    var st = fwState.disp;
    var activeLvls = Object.keys(st.levels).filter(function (k) { return st.levels[k]; });
    var terms = st.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var baseFiltered = st.items.filter(function (r) {
      if (st.pillar && r.pillarName !== st.pillar) return false;
      if (activeLvls.length && !activeLvls.includes(r.level)) return false;
      if (terms.length) {
        var hay = [r.id, r.pillarCode, r.pillarName, r.level, r.title, r.description].filter(Boolean).join(' ').toLowerCase();
        if (!terms.every(function (t) { return hay.indexOf(t) !== -1; })) return false;
      }
      return true;
    });
    var getAlphaText = function (r) { return r.title || r.description || r.id; };
    var listEl = document.getElementById('dispList');
    if (H && H.applyAlphaBar) {
      H.applyAlphaBar({
        listEl: listEl,
        barId: 'dispAlphaBar',
        totalUnfiltered: st.items.length,
        itemsForCounts: baseFiltered,
        selected: st.alpha,
        getText: getAlphaText,
        onSelect: function (nextAlpha) { st.alpha = nextAlpha; renderDispList(); },
      });
    }
    var filtered = H && H.filterByAlpha ? H.filterByAlpha(baseFiltered, st.alpha, getAlphaText) : baseFiltered;
    document.getElementById('dispMatchCount').innerHTML = 'Showing <b>' + filtered.length + '</b> of <b>' + st.items.length + '</b> DISP requirements';
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No DISP requirements match the selected filters.</div>';
      return;
    }
    listEl.innerHTML = filtered.map(function (r, idx) {
      return '<div class="control-card nochange">' +
        '<div class="card-top">' +
          '<span class="ctrl-idx">#' + (idx + 1) + '</span>' +
          '<span class="ctrl-id">' + H.escapeHtml(r.id) + '</span>' +
          '<span class="badge ml">' + H.escapeHtml(r.level) + '</span>' +
          '<span class="badge original">' + H.escapeHtml(r.pillarName) + '</span>' +
        '</div>' +
        '<div style="font-weight:700;margin-bottom:4px;">' + H.highlightText(r.title, st.search) + '</div>' +
        '<div class="stmt-text">' + H.highlightText(r.description, st.search) + '</div>' +
      '</div>';
    }).join('');
  }

  async function initDispTab() {
    var st = fwState.disp;
    if (!st.bound) {
      st.bound = true;
      document.getElementById('dispPillarFilter').addEventListener('change', function (e) { st.pillar = e.target.value; renderDispList(); });
      document.getElementById('dispSearch').addEventListener('input', function (e) { st.search = e.target.value; renderDispList(); });
      document.querySelectorAll('#dispLevelGroup input').forEach(function (cb) {
        cb.addEventListener('change', function (e) { st.levels[e.target.dataset.displvl] = e.target.checked; renderDispList(); });
      });
    }
    if (st.loaded) return;
    st.loaded = true;
    var apiEl = document.getElementById('dispApiLink');
    if (apiEl) apiEl.innerHTML = '<a href="' + apiBase + '/v1/disp/requirements" target="_blank">DISP JSON API</a>';
    try {
      var data = await window.NismHelpers.fetchJson('/v1/disp/requirements');
      st.items = data.results || data.requirements || [];
      document.getElementById('dispDetails').textContent = 'Release: ' + (data.release || '2024') + ' | Total Requirements: ' + st.items.length;
      var pillars = Array.from(new Set(st.items.map(function (r) { return r.pillarName; }).filter(Boolean)));
      document.getElementById('dispPillarFilter').innerHTML = '<option value="">All Pillars</option>' +
        pillars.map(function (p) { return '<option value="' + window.NismHelpers.escapeHtml(p) + '">' + window.NismHelpers.escapeHtml(p) + '</option>'; }).join('');
      renderDispList();
    } catch (err) {
      st.loaded = false;
      document.getElementById('dispMatchCount').textContent = 'Failed to load DISP';
      document.getElementById('dispList').innerHTML = '<div class="empty">Error loading DISP (' + window.NismHelpers.escapeHtml(err.message) + '). Make sure the Node server has been restarted with the latest app.js.</div>';
    }
  }

  // 3. Unified tab switching logic
  function initTabContent(tabName) {
    if (tabName === 'home') {
      if (window.initHomeReadiness) window.initHomeReadiness();
      if (window.refreshHeroLiveCatalogs) window.refreshHeroLiveCatalogs();
      return;
    }
    if (tabName === 'soa' && window.initAuthAndSoa) window.initAuthAndSoa();
    else if (tabName === 'pspf' && window.initPspfTab) window.initPspfTab();
    else if (tabName === 'nist' && window.initNistTab) window.initNistTab();
    else if (tabName === 'e8' && window.initE8Tab) window.initE8Tab();
    else if (tabName === 'disp') initDispTab();
    else if (tabName === 'fips' && window.initFipsTab) window.initFipsTab();
    else if (tabName === 'aescsf' && window.initAescsfTab) window.initAescsfTab();
    else if (tabName === 'nato' && window.initNatoTab) window.initNatoTab();
    else if (tabName === 'mitre' && window.initMitreTab) window.initMitreTab();
    else if (tabName === 'irap' && window.initIrapTab) window.initIrapTab();
    else if (tabName === 'soc2' && window.initSoc2Tab) window.initSoc2Tab();
    else if (tabName === 'cps234' && window.initCps234Tab) window.initCps234Tab();
    else if (tabName === 'iso' && window.initIsoTab) window.initIsoTab();
    else if (tabName === 'zta' && window.initZtaTab) window.initZtaTab();
    else if (tabName === 'asvs' && window.initAsvsTab) window.initAsvsTab();
    else if (tabName === 'cis' && window.initCisTab) window.initCisTab();
    else if (tabName === 'glossary' && window.initGlossaryTab) window.initGlossaryTab();
    else if (tabName === 'reports' && window.initReportsTab) window.initReportsTab();

    if (window.trackCatalogView && tabName !== 'e8' && tabName !== 'soa' && tabName !== 'reports') {
      window.trackCatalogView({ tab: tabName });
    }
  }

  var topNavEl = document.querySelector('.top-nav');
  var navMenuToggle = document.getElementById('navMenuToggle');
  var navActiveLabel = document.getElementById('navActiveLabel');

  function setMobileNavOpen(open) {
    if (!topNavEl || !navMenuToggle) return;
    topNavEl.classList.toggle('nav-open', Boolean(open));
    navMenuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  if (navMenuToggle && topNavEl) {
    navMenuToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setMobileNavOpen(!topNavEl.classList.contains('nav-open'));
    });
    document.addEventListener('click', function (e) {
      if (topNavEl.classList.contains('nav-open') && !topNavEl.contains(e.target)) {
        setMobileNavOpen(false);
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && topNavEl.classList.contains('nav-open')) {
        setMobileNavOpen(false);
        navMenuToggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1024 && topNavEl.classList.contains('nav-open')) {
        setMobileNavOpen(false);
      }
    });
  }

  var TAB_ALIASES = { ism: 'explorer', posture: 'home', snapshot: 'home', overview: 'home' };
  var TAB_LABELS = {
    home: 'Snapshot',
    explorer: 'ISM',
    pspf: 'PSPF',
    nist: 'NIST 800-53',
    e8: 'ASD Essentials/E8',
    disp: 'DISP',
    fips: 'FIPS',
    aescsf: 'AESCSF',
    nato: 'NATO Standards',
    mitre: 'MITRE ATT&CK',
    irap: 'IRAP',
    soc2: 'SOC 2',
    cps234: 'APRA CPS 234',
    iso: 'ISO 27001 / 27002',
    zta: 'NIST 800-207 (ZTA)',
    asvs: 'OWASP ASVS 5.0',
    cis: 'CIS Controls v8',
    glossary: 'Glossary',
    soa: 'GRC Workspace',
    reports: 'Reports'
  };
  var BASE_TITLE = 'GRC Command Center';
  var currentActiveTab = 'home';

  function resolveTabFromHash(rawHash) {
    var clean = String(rawHash || '').replace(/^#\/?/, '').trim().toLowerCase();
    if (!clean) return 'home';
    clean = TAB_ALIASES[clean] || clean;
    return TAB_LABELS[clean] ? clean : null;
  }

  function applyTabState(tabName, opts) {
    opts = opts || {};
    var panel = document.getElementById('tab-' + tabName);
    if (!panel || !TAB_LABELS[tabName]) return false;
    currentActiveTab = tabName;
    var btn = document.querySelector('.tab-btn[data-tab="' + tabName + '"]');
    document.querySelectorAll('.tab-btn[data-tab]').forEach(function (b) { b.classList.remove('active'); });
    document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
    if (btn) btn.classList.add('active');
    panel.classList.add('active');
    var labelText = TAB_LABELS[tabName];
    if (navActiveLabel) navActiveLabel.textContent = labelText;
    document.title = tabName === 'home' ? BASE_TITLE : (labelText + ' — ' + BASE_TITLE);
    setMobileNavOpen(false);
    if (window.syncMegaMenuActive) window.syncMegaMenuActive(tabName);
    if (opts.updateHash !== false) {
      var targetHash = '#' + tabName;
      if (window.location.hash !== targetHash) {
        if (window.history && window.history.pushState) {
          window.history.pushState({ tab: tabName }, '', targetHash);
        } else {
          window.location.hash = targetHash;
        }
      }
    }
    return true;
  }

  window.switchGrcTab = function (tabName, opts) {
    if (!applyTabState(tabName, opts)) return;
    initTabContent(tabName);
    if (!opts || opts.scroll !== false) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  function handleHistoryNav() {
    var target = resolveTabFromHash(window.location.hash) || 'home';
    if (currentActiveTab === target) return;
    window.switchGrcTab(target, { updateHash: false, scroll: false });
  }

  window.addEventListener('popstate', handleHistoryNav);
  window.addEventListener('hashchange', handleHistoryNav);

  // Apply initial URL hash immediately (e.g. /ui#e8 or /ui#soa) before scripts finish loading
  var initialHashTab = resolveTabFromHash(window.location.hash);
  if (initialHashTab && initialHashTab !== 'home') {
    applyTabState(initialHashTab, { updateHash: false });
  }

  document.querySelectorAll('.tab-btn[data-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      window.switchGrcTab(btn.dataset.tab);
    });
  });

  document.querySelectorAll('[data-go-tab]').forEach(function (el) {
    el.addEventListener('click', function () {
      window.switchGrcTab(el.dataset.goTab);
    });
  });

  // 4. Collapsible sidebar filters on smaller screens (<= 1024px)
  document.querySelectorAll('.side-panel').forEach(function (panel) {
    if (panel.querySelector('.mobile-filter-toggle')) return;
    var firstTitle = panel.querySelector('.dash-card-title');
    var label = panel.closest('#tab-soa')
      ? 'System, Scope & Filters'
      : (firstTitle ? firstTitle.textContent.trim() + ' & Filters' : 'Filters & Options');
    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'mobile-filter-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    // The label comes from the page's own text, so it is added as text, not HTML.
    var labelEl = document.createElement('span');
    labelEl.textContent = '\u2630 ' + label;
    var stateEl = document.createElement('span');
    stateEl.className = 'mft-state';
    stateEl.textContent = 'Show \u25BE';
    toggle.append(labelEl, stateEl);
    toggle.addEventListener('click', function () {
      var isOpen = panel.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      stateEl.textContent = isOpen ? 'Hide \u25B4' : 'Show \u25BE';
    });
    panel.insertBefore(toggle, panel.firstChild);
  });

  // 5. Load script files sequentially (always advance idx to avoid infinite loops)
  var files = [
    'explorer.js', 'alphaFilter.js', 'megaMenu.js', 'globalSearch.js', 'filterReset.js', 'cardActions.js', 'homeReadiness.js', 'vendor/qrcode.js', 'authUi.js', 'soaDashboard.js', 'mappingsUi.js',
    'raidUi.js', 'soa.js', 'e8.js', 'pspf.js', 'nist.js', 'fips.js', 'aescsf.js', 'nato.js', 'mitre.js', 'irap.js', 'soc2.js', 'cps234.js', 'iso.js', 'zta.js', 'asvs.js', 'cis.js', 'glossary.js', 'reports.js', 'guideWizard.js'
  ];
  var loadedFiles = 0;

  function onScriptSettled() {
    loadedFiles += 1;
    if (loadedFiles === files.length) {
      if (window.syncMegaMenuActive) window.syncMegaMenuActive(currentActiveTab);
      initTabContent(currentActiveTab);
    }
  }

  // Preserve dependency order while allowing the browser to fetch scripts in parallel.
  files.forEach(function (file) {
    var script = document.createElement('script');
    script.async = false;
    script.src = apiBase + '/ui-assets/' + file + '?v=84';
    script.onload = onScriptSettled;
    script.onerror = onScriptSettled;
    document.body.appendChild(script);
  });
});
