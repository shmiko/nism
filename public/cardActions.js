(function () {
  const EXPLORER_LISTS = [
    { listId: 'controlsList', framework: 'ISM', releaseId: 'toRelease', allowSoa: true },
    { listId: 'pspfList', framework: 'PSPF', releaseId: 'pspfToRelease', allowSoa: true },
    { listId: 'nistList', framework: 'NIST', releaseId: 'nistRelease', allowSoa: true },
    { listId: 'e8List', framework: 'E8', releaseId: 'e8Release', allowSoa: true },
    { listId: 'dispList', framework: 'DISP', releaseId: null, allowSoa: true },
    { listId: 'fipsList', framework: 'FIPS', releaseId: 'fipsRelease', allowSoa: true },
    { listId: 'aescsfList', framework: 'AESCSF', releaseId: 'aescsfRelease', allowSoa: true },
    { listId: 'natoList', framework: 'NATO', releaseId: 'natoRelease', allowSoa: true },
    { listId: 'irapList', framework: 'IRAP', releaseId: 'irapRelease', allowSoa: true },
    { listId: 'soc2List', framework: 'SOC2', releaseId: 'soc2Release', allowSoa: true },
    { listId: 'cps234List', framework: 'CPS234', releaseId: 'cps234Release', allowSoa: true },
    { listId: 'isoList', framework: 'ISO', releaseId: 'isoRelease', allowSoa: true },
    { listId: 'ztaList', framework: 'ZTA', releaseId: 'ztaRelease', allowSoa: true },
    { listId: 'asvsList', framework: 'ASVS', releaseId: 'asvsRelease', allowSoa: true },
    { listId: 'cisList', framework: 'CIS', releaseId: 'cisRelease', allowSoa: true },
    { listId: 'soaList', framework: null, releaseId: null, allowSoa: false },
    { listId: 'droneList', framework: null, releaseId: null, allowSoa: false },
  ];

  function copyText(text, btn) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
    }
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    btn.classList.add('is-copied');
    setTimeout(() => {
      btn.textContent = orig;
      btn.classList.remove('is-copied');
    }, 1200);
  }

  function enhanceList(cfg) {
    const listEl = document.getElementById(cfg.listId);
    if (!listEl) return;

    const cards = listEl.querySelectorAll('.control-card');
    cards.forEach((card) => {
      const top = card.querySelector('.card-top');
      if (!top || top.querySelector('.card-actions')) return;

      const idEl = top.querySelector('.ctrl-id');
      if (!idEl) return;
      const controlId = (idEl.textContent || '').trim();
      if (!controlId) return;

      const wrap = document.createElement('div');
      wrap.className = 'card-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'card-act-btn';
      copyBtn.textContent = 'Copy ID';
      copyBtn.title = 'Copy control ID (' + controlId + ')';
      copyBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        copyText(controlId, copyBtn);
      });
      wrap.appendChild(copyBtn);

      if (cfg.allowSoa) {
        const soaBtn = document.createElement('button');
        soaBtn.type = 'button';
        soaBtn.className = 'card-act-btn soa-jump';
        soaBtn.textContent = 'Assess in SoA \u2192';
        soaBtn.title = 'Open ' + controlId + ' in GRC Workspace (SoA)';
        soaBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const relEl = cfg.releaseId ? document.getElementById(cfg.releaseId) : null;
          const release = relEl ? relEl.value : null;
          if (window.openControlInSoa) {
            window.openControlInSoa({
              framework: cfg.framework,
              release: release || null,
              controlId,
            });
          }
        });
        wrap.appendChild(soaBtn);
      }

      top.appendChild(wrap);
    });
  }

  function bindObservers() {
    EXPLORER_LISTS.forEach((cfg) => {
      const el = document.getElementById(cfg.listId);
      if (!el || el.dataset.cardActionsBound === '1') return;
      el.dataset.cardActionsBound = '1';
      enhanceList(cfg);
      const observer = new MutationObserver(() => enhanceList(cfg));
      observer.observe(el, { childList: true });
    });
  }

  function initBackToTop() {
    if (document.getElementById('backToTopBtn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'backToTopBtn';
    btn.className = 'back-to-top-btn';
    btn.setAttribute('aria-label', 'Back to top');
    btn.innerHTML = '&uarr; Top';
    btn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.body.appendChild(btn);

    let ticking = false;
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        btn.classList.toggle('is-visible', window.scrollY > 420);
        ticking = false;
      });
    }, { passive: true });
  }

  function init() {
    bindObservers();
    initBackToTop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
