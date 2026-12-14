(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination } = window.NismHelpers;

  const nist = {
    initialized: false,
    releases: [],
    release: '',
    items: [],
    hasBaselines: false,
    baselines: { LOW: false, MODERATE: false, HIGH: false, PRIVACY: false },
    family: '',
    includeEnhancements: true,
    search: '',
    alpha: '',
    limit: 50,
    offset: 0,
    totalMatched: 0,
    controller: null,
    searchTimer: null,
    filterTimer: null,
  };

  function scheduleReload(resetOffset) {
    if (resetOffset) nist.offset = 0;
    if (nist.filterTimer) clearTimeout(nist.filterTimer);
    nist.filterTimer = setTimeout(() => {
      loadNistPage().catch((err) => {
        if (err && err.name === 'AbortError') return;
        document.getElementById('nistList').innerHTML = `<div class="empty">Failed to load NIST 800-53 (${escapeHtml(err.message)}).</div>`;
      });
    }, 30);
  }

  function renderBaselineArea() {
    const el = document.getElementById('nistBaselineGroup');
    if (!nist.hasBaselines) {
      el.innerHTML = '<span class="meta-line">No NIST baseline profile JSONs in data/nist/ (optional).</span>';
      return;
    }
    el.innerHTML = ['LOW', 'MODERATE', 'HIGH', 'PRIVACY'].map((b) =>
      `<label class="check-chip"><input type="checkbox" data-nb="${b}" ${nist.baselines[b] ? 'checked' : ''}> ${b}</label>`
    ).join('');
    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      nist.baselines[e.target.dataset.nb] = e.target.checked;
      scheduleReload(true);
    }));
  }

  function populateNistMeta() {
    const meta = nist.releases.find((r) => r.release === nist.release);
    nist.hasBaselines = Boolean(meta && meta.hasBaselines);
    renderBaselineArea();

    document.getElementById('nistDetails').textContent = meta
      ? `Controls & Enhancements: ${meta.totalControls} | File: ${meta.filename}`
      : '';

    const fSel = document.getElementById('nistFamilyFilter');
    const prevFam = nist.family;
    const families = meta && meta.families ? meta.families : [];
    fSel.innerHTML = '<option value="">All Families</option>' + families.map((f) =>
      `<option value="${escapeHtml(f.family)}">${escapeHtml(f.family)} (${f.count})</option>`
    ).join('');
    fSel.value = families.some((f) => f.family === prevFam) ? prevFam : '';
    nist.family = fSel.value;
  }

  function updateExportLink() {
    const activeBaselines = Object.keys(nist.baselines).filter((b) => nist.baselines[b]).join(',');
    document.getElementById('nistExportBtn').href =
      `${API_BASE}/v1/nist/export.csv?release=${encodeURIComponent(nist.release)}&family=${encodeURIComponent(nist.family)}&exactFamily=true&q=${encodeURIComponent(nist.search)}&enhancements=${nist.includeEnhancements}` +
      (activeBaselines ? `&baselines=${encodeURIComponent(activeBaselines)}` : '') +
      (nist.alpha ? `&alpha=${encodeURIComponent(nist.alpha)}` : '');
  }

  async function loadNistPage() {
    if (!nist.release) return;
    if (nist.controller) nist.controller.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    nist.controller = controller;
    const reqOpts = controller ? { signal: controller.signal } : {};

    document.getElementById('nistList').innerHTML = '<div class="empty">Loading NIST 800-53 controls...</div>';
    updateExportLink();

    const params = new URLSearchParams();
    params.set('release', nist.release);
    params.set('limit', String(nist.limit));
    params.set('offset', String(nist.offset));
    params.set('enhancements', nist.includeEnhancements ? 'true' : 'false');
    if (nist.family) {
      params.set('family', nist.family);
      params.set('exactFamily', 'true');
    }
    const activeBaselines = Object.keys(nist.baselines).filter((b) => nist.baselines[b]);
    if (activeBaselines.length) params.set('baselines', activeBaselines.join(','));
    if (nist.search.trim()) params.set('q', nist.search.trim());
    if (nist.alpha) params.set('alpha', nist.alpha);

    const data = await fetchJson('/v1/nist/controls?' + params.toString(), reqOpts);
    if (nist.controller !== controller) return;
    nist.items = data.results || [];
    nist.totalMatched = Number(data.total) || 0;
    renderNistList();
  }

  function renderNistList() {
    updateExportLink();
    const total = nist.totalMatched;
    const shownCount = nist.items.length;
    const startNum = total > 0 ? nist.offset + 1 : 0;
    const endNum = nist.offset + shownCount;

    document.getElementById('nistMatchCount').innerHTML = total > 0
      ? `Showing <b>${startNum.toLocaleString()}&ndash;${endNum.toLocaleString()}</b> of <b>${total.toLocaleString()}</b> matching controls`
      : 'Showing <b>0</b> matching controls';

    const listEl = document.getElementById('nistList');
    const pagerEl = document.getElementById('nistPager');
    const meta = nist.releases.find((r) => r.release === nist.release);
    if (window.NismHelpers && window.NismHelpers.applyAlphaBar) {
      window.NismHelpers.applyAlphaBar({
        listEl,
        barId: 'nistAlphaBar',
        totalUnfiltered: meta ? Number(meta.totalControls) : total,
        selected: nist.alpha,
        onSelect: (nextAlpha) => {
          nist.alpha = nextAlpha;
          scheduleReload(true);
        },
      });
    }

    if (!nist.items.length) {
      listEl.innerHTML = '<div class="empty">No NIST controls match the selected filters.</div>';
      renderPagination(pagerEl, { total: 0, limit: nist.limit, offset: nist.offset });
      return;
    }

    listEl.innerHTML = nist.items.map((c, idx) => {
      const enhBadge = c.isEnhancement ? '<span class="badge original">Enhancement</span>' : '';
      const baseBadges = (c.baselines || []).map((b) => `<span class="badge compliant">${escapeHtml(b)}</span>`).join(' ');
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;"><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Supplemental Guidance</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, nist.search)}</div></details>`
        : '';

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${nist.offset + idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/nist/controls/${encodeURIComponent(c.label)}?release=${encodeURIComponent(nist.release)}" target="_blank">${escapeHtml(c.label)}</a>
            <span class="badge ml">${escapeHtml(c.family)}</span>
            ${enhBadge} ${baseBadges}
          </div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, nist.search)}</div>
          <div class="stmt-text">${highlightText(c.description, nist.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    renderPagination(pagerEl, {
      total,
      limit: nist.limit,
      offset: nist.offset,
      itemLabel: 'controls',
      onPageChange: (nextOffset) => {
        nist.offset = nextOffset;
        loadNistPage().then(() => window.scrollTo({ top: 0, behavior: 'smooth' })).catch(() => {});
      },
      onLimitChange: (nextLimit) => {
        nist.limit = nextLimit;
        nist.offset = 0;
        loadNistPage().catch(() => {});
      },
    });
  }

  window.initNistTab = async function () {
    if (nist.initialized) return;
    nist.initialized = true;

    try {
      const relData = await fetchJson('/v1/nist/releases');
      nist.releases = relData.releases || [];
      if (!nist.releases.length) {
        document.getElementById('nistList').innerHTML = '<div class="empty">No NIST catalog JSON files found in data/nist/.</div>';
        return;
      }

      const rSel = document.getElementById('nistRelease');
      rSel.innerHTML = nist.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      nist.release = relData.latest || nist.releases[0].release;
      rSel.value = nist.release;

      rSel.addEventListener('change', (e) => {
        nist.release = e.target.value;
        nist.offset = 0;
        populateNistMeta();
        loadNistPage().catch(() => {});
      });
      document.getElementById('nistFamilyFilter').addEventListener('change', (e) => {
        nist.family = e.target.value;
        scheduleReload(true);
      });
      document.getElementById('nistEnhCheck').addEventListener('change', (e) => {
        nist.includeEnhancements = e.target.checked;
        scheduleReload(true);
      });
      document.getElementById('nistSearch').addEventListener('input', (e) => {
        nist.search = e.target.value;
        nist.offset = 0;
        if (nist.searchTimer) clearTimeout(nist.searchTimer);
        nist.searchTimer = setTimeout(() => {
          loadNistPage().catch(() => {});
        }, 220);
      });

      populateNistMeta();
      await loadNistPage();
    } catch (err) {
      nist.initialized = false;
      const listEl = document.getElementById('nistList');
      if (listEl) {
        listEl.innerHTML = `<div class="empty">Failed to load NIST 800-53 (${escapeHtml(err.message)}). Click the tab again to retry.</div>`;
      }
    }
  };
})();