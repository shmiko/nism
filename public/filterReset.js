(function () {
  const PANEL_CONFIGS = [
    {
      panelSelector: '#tab-explorer .side-panel',
      textIds: ['searchInput'],
      selectIds: ['guidelineSelect'],
      checkboxGroups: [
        { containerId: 'markingGroup', defaultChecked: true },
        { containerId: 'maturityGroup', defaultChecked: false },
      ],
    },
    {
      panelSelector: '#tab-soa .side-panel',
      textIds: ['soaSearch'],
      selectIds: ['soaStatusFilter', 'soaGuidelineFilter'],
      checkboxIds: [{ id: 'soaNeedsReview', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-pspf .side-panel',
      textIds: ['pspfSearch'],
      selectIds: ['pspfSectionFilter'],
      checkboxGroups: [
        { containerId: 'pspfDomainGroup', defaultChecked: true },
        { containerId: 'pspfEntityGroup', defaultChecked: true },
        { containerId: 'pspfMarkingGroup', defaultChecked: true },
      ],
    },
    {
      panelSelector: '#tab-nist .side-panel',
      textIds: ['nistSearch'],
      selectIds: ['nistFamilyFilter'],
      checkboxGroups: [{ containerId: 'nistBaselineGroup', defaultChecked: false }],
      checkboxIds: [{ id: 'nistEnhCheck', defaultChecked: true }],
    },
    {
      panelSelector: '#tab-e8 .side-panel',
      textIds: ['e8Search'],
      selectIds: ['e8ChapterFilter', 'e8StrategyFilter'],
      checkboxGroups: [
        { containerId: 'e8FunctionGroup', defaultChecked: false },
        { containerId: 'e8LevelGroup', defaultChecked: false },
      ],
    },
    {
      panelSelector: '#tab-disp .side-panel',
      textIds: ['dispSearch'],
      selectIds: ['dispPillarFilter'],
      checkboxGroups: [{ containerId: 'dispLevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-fips .side-panel',
      textIds: ['fipsSearch'],
      selectIds: ['fipsStandardFilter', 'fipsCategoryFilter'],
      checkboxGroups: [{ containerId: 'fipsLevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-aescsf .side-panel',
      textIds: ['aescsfSearch'],
      selectIds: ['aescsfDomainFilter', 'aescsfTypeFilter'],
      checkboxGroups: [
        { containerId: 'aescsfMilGroup', defaultChecked: false },
        { containerId: 'aescsfProfileGroup', defaultChecked: false },
      ],
    },
    {
      panelSelector: '#tab-nato .side-panel',
      textIds: ['natoSearch'],
      selectIds: ['natoStandardFilter', 'natoCategoryFilter'],
      checkboxGroups: [{ containerId: 'natoLevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-irap .side-panel',
      textIds: ['irapSearch'],
      selectIds: ['irapStandardFilter', 'irapCategoryFilter'],
      checkboxGroups: [{ containerId: 'irapLevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-soc2 .side-panel',
      textIds: ['soc2Search'],
      selectIds: ['soc2StandardFilter', 'soc2CategoryFilter'],
      checkboxGroups: [{ containerId: 'soc2LevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-cps234 .side-panel',
      textIds: ['cps234Search'],
      selectIds: ['cps234StandardFilter', 'cps234CategoryFilter'],
      checkboxGroups: [{ containerId: 'cps234LevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-iso .side-panel',
      textIds: ['isoSearch'],
      selectIds: ['isoStandardFilter', 'isoCategoryFilter'],
      checkboxGroups: [{ containerId: 'isoLevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-zta .side-panel',
      textIds: ['ztaSearch'],
      selectIds: ['ztaStandardFilter', 'ztaCategoryFilter'],
      checkboxGroups: [{ containerId: 'ztaLevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-asvs .side-panel',
      textIds: ['asvsSearch'],
      selectIds: ['asvsStandardFilter', 'asvsCategoryFilter'],
      checkboxGroups: [{ containerId: 'asvsLevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#tab-cis .side-panel',
      textIds: ['cisSearch'],
      selectIds: ['cisStandardFilter', 'cisCategoryFilter'],
      checkboxGroups: [{ containerId: 'cisLevelGroup', defaultChecked: false }],
    },
    {
      panelSelector: '#droneWorkspace .side-panel',
      textIds: ['dSearch'],
      selectIds: ['dSourceFilter', 'dCatFilter', 'dStatusFilter'],
    },
  ];

  function countActiveFilters(cfg) {
    let count = 0;

    (cfg.textIds || []).forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.value && el.value.trim()) count += 1;
    });

    (cfg.selectIds || []).forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.value) count += 1;
    });

    (cfg.checkboxIds || []).forEach((item) => {
      const el = document.getElementById(item.id);
      if (el && el.checked !== item.defaultChecked) count += 1;
    });

    (cfg.checkboxGroups || []).forEach((grp) => {
      const box = document.getElementById(grp.containerId);
      if (!box) return;
      const inputs = box.querySelectorAll('input[type="checkbox"]');
      let groupDiffs = 0;
      inputs.forEach((cb) => {
        if (cb.checked !== grp.defaultChecked) groupDiffs += 1;
      });
      if (groupDiffs > 0) count += groupDiffs;
    });

    const panel = document.querySelector(cfg.panelSelector);
    const tab = panel && panel.closest ? panel.closest('.tab-panel') : null;
    if (tab) {
      tab.querySelectorAll('.alpha-filter-bar[data-alpha-active]').forEach((bar) => {
        if (bar.dataset.alphaActive) count += 1;
      });
    }

    return count;
  }

  function resetFilters(cfg) {
    (cfg.textIds || []).forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.value !== '') {
        el.value = '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    (cfg.selectIds || []).forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.value !== '') {
        el.value = '';
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    (cfg.checkboxIds || []).forEach((item) => {
      const el = document.getElementById(item.id);
      if (el && el.checked !== item.defaultChecked) {
        el.checked = item.defaultChecked;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    (cfg.checkboxGroups || []).forEach((grp) => {
      const box = document.getElementById(grp.containerId);
      if (!box) return;
      box.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        if (cb.checked !== grp.defaultChecked) {
          cb.checked = grp.defaultChecked;
          cb.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    });

    const panel = document.querySelector(cfg.panelSelector);
    const tab = panel && panel.closest ? panel.closest('.tab-panel') : null;
    if (tab) {
      tab.querySelectorAll('.alpha-filter-bar[data-alpha-active]').forEach((bar) => {
        if (bar.dataset.alphaActive) {
          bar.dispatchEvent(new CustomEvent('nism:reset-alpha', { bubbles: true }));
        }
      });
    }
  }

  function findFilterCardTitle(panel, cfg) {
    const firstId = (cfg.textIds && cfg.textIds[0]) || (cfg.selectIds && cfg.selectIds[0]);
    if (firstId) {
      const el = document.getElementById(firstId);
      const card = el ? el.closest('.dash-card') : null;
      const title = card ? card.querySelector('.dash-card-title') : null;
      if (title) return title;
    }
    const titles = panel.querySelectorAll('.dash-card-title');
    return titles.length > 1 ? titles[1] : titles[0];
  }

  function setupPanel(cfg) {
    const panel = document.querySelector(cfg.panelSelector);
    if (!panel || panel.dataset.filterResetBound === '1') return;
    panel.dataset.filterResetBound = '1';

    // 1. Add Reset button to desktop/expanded filter card header
    let cardResetBtn = null;
    const titleEl = findFilterCardTitle(panel, cfg);
    if (titleEl && !titleEl.querySelector('.filter-reset-btn')) {
      cardResetBtn = document.createElement('button');
      cardResetBtn.type = 'button';
      cardResetBtn.className = 'filter-reset-btn';
      cardResetBtn.disabled = true;
      cardResetBtn.textContent = 'Reset';
      cardResetBtn.title = 'Clear all active filters on this tab';
      cardResetBtn.addEventListener('click', () => {
        resetFilters(cfg);
        syncCount();
      });
      titleEl.appendChild(cardResetBtn);
    }

    // 2. Enhance mobile toggle with active filter badge + quick sibling Reset button
    let mobileBadge = null;
    let mobileResetBtn = null;
    const toggleBtn = panel.querySelector('.mobile-filter-toggle');
    if (toggleBtn) {
      let bar = toggleBtn.closest('.mobile-filter-bar');
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'mobile-filter-bar';
        toggleBtn.parentNode.insertBefore(bar, toggleBtn);
        bar.appendChild(toggleBtn);
      }

      const stateSpan = toggleBtn.querySelector('.mft-state');
      mobileBadge = document.createElement('span');
      mobileBadge.className = 'mft-active-badge';
      mobileBadge.style.display = 'none';
      if (stateSpan) toggleBtn.insertBefore(mobileBadge, stateSpan);
      else toggleBtn.appendChild(mobileBadge);

      mobileResetBtn = document.createElement('button');
      mobileResetBtn.type = 'button';
      mobileResetBtn.className = 'mobile-filter-reset';
      mobileResetBtn.style.display = 'none';
      mobileResetBtn.textContent = 'Reset';
      mobileResetBtn.title = 'Clear active filters';
      mobileResetBtn.addEventListener('click', () => {
        resetFilters(cfg);
        syncCount();
      });
      bar.appendChild(mobileResetBtn);
    }

    function syncCount() {
      const count = countActiveFilters(cfg);
      if (cardResetBtn) {
        cardResetBtn.disabled = count === 0;
        cardResetBtn.classList.toggle('is-active', count > 0);
        cardResetBtn.textContent = count > 0 ? `Reset (${count})` : 'Reset';
      }
      if (mobileBadge) {
        mobileBadge.style.display = count > 0 ? 'inline-flex' : 'none';
        mobileBadge.textContent = count > 0 ? `${count} active` : '';
      }
      if (mobileResetBtn) {
        mobileResetBtn.style.display = count > 0 ? 'inline-flex' : 'none';
      }
    }

    panel.addEventListener('input', syncCount);
    panel.addEventListener('change', syncCount);

    // Watch dynamic filter group re-renders (e.g. async framework load / release switch)
    let obsTimer = null;
    const observer = new MutationObserver(() => {
      if (obsTimer) clearTimeout(obsTimer);
      obsTimer = setTimeout(syncCount, 60);
    });
    observer.observe(panel, { childList: true, subtree: true });

    // Also periodically sync shortly after programmatic updates (like Global Search jumps)
    panel._syncFilterCount = syncCount;
    syncCount();
  }

  function initAll() {
    PANEL_CONFIGS.forEach(setupPanel);
  }

  // Re-sync after programmatic input/change events fired from outside
  document.addEventListener('change', (e) => {
    const p = e.target && e.target.closest ? e.target.closest('.side-panel') : null;
    if (p && p._syncFilterCount) setTimeout(p._syncFilterCount, 0);
  });
  document.addEventListener('input', (e) => {
    const p = e.target && e.target.closest ? e.target.closest('.side-panel') : null;
    if (p && p._syncFilterCount) setTimeout(p._syncFilterCount, 0);
  });
  document.addEventListener('click', (e) => {
    const alphaBtn = e.target && e.target.closest ? e.target.closest('.alpha-btn, .alpha-clear-link') : null;
    if (!alphaBtn) return;
    const tab = alphaBtn.closest('.tab-panel');
    const p = tab ? tab.querySelector('.side-panel') : null;
    if (p && p._syncFilterCount) setTimeout(p._syncFilterCount, 20);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
