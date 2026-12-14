(function () {
  const API_BASE = window.API_BASE || '';

  const MARKINGS = [
    { code: 'NC', label: 'Non-classified' },
    { code: 'OS', label: 'OFFICIAL: Sensitive' },
    { code: 'P', label: 'PROTECTED' },
    { code: 'S', label: 'SECRET' },
    { code: 'TS', label: 'TOP SECRET' },
  ];
  const MATURITIES = ['ML1', 'ML2', 'ML3'];
  const STATUS_ORDER = ['added', 'updated', 'removed', 'original', 'nochange'];

  const state = {
    releases: [], toRelease: '', fromRelease: '', items: [], stats: null,
    statuses: { added: true, updated: true, removed: true, original: false, nochange: false },
    markings: { NC: true, OS: true, P: true, S: true, TS: true },
    maturities: { ML1: false, ML2: false, ML3: false },
    guideline: '', search: '', alpha: '',
    limit: 50, offset: 0, totalMatched: 0,
    controller: null, searchTimer: null, filterTimer: null,
  };

  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  function highlightText(text, query) {
    const safe = escapeHtml(text);
    const terms = (query || '').trim().split(/\s+/).filter(Boolean);
    if (!terms.length) return safe;
    return safe.replace(new RegExp('(' + terms.map(escapeRegExp).join('|') + ')', 'gi'), '<mark>$1</mark>');
  }

  async function fetchJson(path, opts) {
    const options = Object.assign({}, opts);
    const headers = Object.assign({}, options.headers || {});
    // The session token is an HttpOnly cookie the browser sends itself; this header
    // lets it sign in requests that change data (see auth.js). nism_signed_in only
    // says whether this browser thinks it is signed in, and holds no secret.
    headers['X-NISM-Session'] = 'cookie';
    const token = localStorage.getItem('nism_signed_in');
    options.headers = headers;
    options.credentials = 'same-origin';
    const method = String(options.method || 'GET').toUpperCase();
    const externalSignal = options.signal || null;
    const maxAttempts = externalSignal ? 1 : (method === 'GET' ? 2 : 1);
    const timeoutMs = Number(options.timeoutMs) || 12000;
    let res;
    let lastErr;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = !externalSignal && typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      const reqOpts = controller ? Object.assign({}, options, { signal: controller.signal }) : options;
      try {
        res = await fetch(API_BASE + path, reqOpts);
        if (timer) clearTimeout(timer);
        break;
      } catch (err) {
        if (timer) clearTimeout(timer);
        if (externalSignal && externalSignal.aborted) {
          throw err;
        }
        lastErr = err && err.name === 'AbortError'
          ? new Error('Request timed out after ' + Math.round(timeoutMs / 1000) + 's')
          : err;
        if (attempt + 1 >= maxAttempts) throw lastErr;
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
    if (!res) throw lastErr || new Error('Network request failed');
    const data = await res.json();
    if (res.status === 401 && token && path.indexOf('/v1/auth/login') !== 0) {
      // The session ran out (15 minutes idle or 12 hours after sign-in) or was signed out elsewhere, e.g. by a
      // password change. authUi.js listens and shows the sign-in prompt.
      localStorage.removeItem('nism_signed_in');
      window.dispatchEvent(new CustomEvent('nism:session-expired'));
    }
    if (!res.ok) {
      const err = new Error(data.error || ('HTTP ' + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function renderPagination(container, opts) {
    if (!container) return;
    const total = Number(opts.total) || 0;
    const limit = Number(opts.limit) || 50;
    const offset = Math.max(0, Number(opts.offset) || 0);
    if (total <= 0) {
      container.innerHTML = '';
      container.style.display = 'none';
      return;
    }
    container.style.display = 'flex';
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const currentPage = Math.min(totalPages, Math.floor(offset / limit) + 1);
    const startItem = Math.min(total, offset + 1);
    const endItem = Math.min(total, offset + limit);
    const label = opts.itemLabel || 'items';

    container.className = 'pager-bar';
    container.innerHTML = `
      <div class="pager-info">Showing <b>${startItem.toLocaleString()}&ndash;${endItem.toLocaleString()}</b> of <b>${total.toLocaleString()}</b> ${escapeHtml(label)}</div>
      <div class="pager-controls">
        <label class="pager-size-wrap">
          <span>Per page</span>
          <select class="pager-size" aria-label="Items per page">
            <option value="50" ${limit === 50 ? 'selected' : ''}>50</option>
            <option value="100" ${limit === 100 ? 'selected' : ''}>100</option>
            <option value="200" ${limit === 200 ? 'selected' : ''}>200</option>
          </select>
        </label>
        <button type="button" class="btn pager-btn" data-pager="prev" ${currentPage <= 1 ? 'disabled' : ''}>&larr; Prev</button>
        <span class="pager-page">Page <b>${currentPage}</b> of <b>${totalPages}</b></span>
        <button type="button" class="btn pager-btn" data-pager="next" ${currentPage >= totalPages ? 'disabled' : ''}>Next &rarr;</button>
      </div>
    `;

    const prevBtn = container.querySelector('[data-pager="prev"]');
    const nextBtn = container.querySelector('[data-pager="next"]');
    const sizeSel = container.querySelector('.pager-size');

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (currentPage <= 1) return;
        const nextOffset = Math.max(0, (currentPage - 2) * limit);
        if (opts.onPageChange) opts.onPageChange(nextOffset);
        else if (opts.onChange) opts.onChange(nextOffset, limit);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (currentPage >= totalPages) return;
        const nextOffset = currentPage * limit;
        if (opts.onPageChange) opts.onPageChange(nextOffset);
        else if (opts.onChange) opts.onChange(nextOffset, limit);
      });
    }
    if (sizeSel) {
      sizeSel.addEventListener('change', (e) => {
        const nextLimit = parseInt(e.target.value, 10) || 50;
        if (opts.onLimitChange) opts.onLimitChange(nextLimit);
        else if (opts.onChange) opts.onChange(0, nextLimit);
      });
    }
  }

  window.NismHelpers = { escapeHtml, highlightText, fetchJson, renderPagination };

  function getMarkingsQueryValue() {
    const active = MARKINGS.map((m) => m.code).filter((code) => state.markings[code]);
    if (active.length === MARKINGS.length) return '';
    if (active.length === 0) return '__NONE__';
    return active.join(',');
  }

  function getMaturitiesQueryValue() {
    return MATURITIES.filter((ml) => state.maturities[ml]).join(',');
  }

  function scheduleReload(resetOffset) {
    if (resetOffset) state.offset = 0;
    if (state.filterTimer) clearTimeout(state.filterTimer);
    state.filterTimer = setTimeout(() => {
      loadControlsPage().catch((err) => {
        if (err && err.name === 'AbortError') return;
        document.getElementById('controlsList').innerHTML = `<div class="empty">Failed to load controls: ${escapeHtml(err.message)}</div>`;
      });
    }, 30);
  }

  function renderFilterControls() {
    const mEl = document.getElementById('markingGroup');
    mEl.innerHTML = MARKINGS.map((m) =>
      `<label class="check-chip" title="${escapeHtml(m.label)}"><input type="checkbox" data-marking="${escapeHtml(m.code)}" ${state.markings[m.code] ? 'checked' : ''}> ${escapeHtml(m.code)}</label>`
    ).join('');
    const matEl = document.getElementById('maturityGroup');
    matEl.innerHTML = MATURITIES.map((ml) =>
      `<label class="check-chip" title="Essential Eight ${ml}"><input type="checkbox" data-maturity="${ml}" ${state.maturities[ml] ? 'checked' : ''}> ${ml}</label>`
    ).join('');

    mEl.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      state.markings[e.target.dataset.marking] = e.target.checked;
      scheduleReload(true);
    }));
    matEl.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      state.maturities[e.target.dataset.maturity] = e.target.checked;
      scheduleReload(true);
    }));
  }

  function renderStatusToggles() {
    const row = document.getElementById('statusRow');
    if (!state.fromRelease || !state.stats) {
      row.innerHTML = '<span class="meta-line">Single-release view (select a previous release to compare changes).</span>';
      return;
    }
    const s = state.stats;
    const labels = { added: 'Added', updated: 'Updated', removed: 'Removed', original: 'Original', nochange: 'Nochange' };
    row.innerHTML = STATUS_ORDER.map((k) => {
      const on = state.statuses[k];
      return `<label class="pill-toggle ${k} ${on ? 'on' : 'off'}"><input type="checkbox" data-status="${k}" ${on ? 'checked' : ''} style="display:none;">${on ? 'Showing' : 'Hiding'} ${s[k] || 0} ${labels[k]}</label>`;
    }).join('') + `<span class="meta-line">(${s.unchanged || 0} Total Unchanged)</span>`;

    row.querySelectorAll('input[data-status]').forEach((cb) => cb.addEventListener('change', (e) => {
      state.statuses[e.target.dataset.status] = e.target.checked;
      renderStatusToggles();
      scheduleReload(true);
    }));
  }

  function populateReleaseDropdowns() {
    const toSel = document.getElementById('toRelease');
    const fromSel = document.getElementById('fromRelease');
    toSel.innerHTML = state.releases.map((r) => `<option value="${escapeHtml(r.release)}">${escapeHtml(r.release)} (${r.totalControls} controls)</option>`).join('');
    toSel.value = state.toRelease;
    fromSel.innerHTML = ['<option value="">-- None (Explore Current Release) --</option>'].concat(
      state.releases.map((r) => `<option value="${escapeHtml(r.release)}" ${r.release === state.toRelease ? 'disabled' : ''}>${escapeHtml(r.release)} (${r.totalControls} controls)</option>`)
    ).join('');
    fromSel.value = state.fromRelease;
  }

  function updateExportLinks() {
    const markingsVal = getMarkingsQueryValue();
    const maturitiesVal = getMaturitiesQueryValue();
    const extraParams =
      (markingsVal ? `&classifications=${encodeURIComponent(markingsVal)}` : '') +
      (maturitiesVal ? `&maturities=${encodeURIComponent(maturitiesVal)}` : '') +
      (state.alpha ? `&alpha=${encodeURIComponent(state.alpha)}` : '');

    document.getElementById('exportCurrentBtn').href =
      `${API_BASE}/v1/export.csv?release=${encodeURIComponent(state.toRelease)}&q=${encodeURIComponent(state.search)}&guideline=${encodeURIComponent(state.guideline)}&exactGuideline=true${extraParams}`;

    const cmpBtn = document.getElementById('exportCompareBtn');
    if (state.fromRelease) {
      const activeSt = STATUS_ORDER.filter((s) => state.statuses[s]).join(',') || '__NONE__';
      cmpBtn.href =
        `${API_BASE}/v1/export.csv?mode=compare&from=${encodeURIComponent(state.fromRelease)}&to=${encodeURIComponent(state.toRelease)}&status=${encodeURIComponent(activeSt)}&guideline=${encodeURIComponent(state.guideline)}&exactGuideline=true&q=${encodeURIComponent(state.search)}${extraParams}`;
      cmpBtn.classList.remove('disabled');
    } else {
      cmpBtn.href = '#';
      cmpBtn.classList.add('disabled');
    }
  }

  async function loadTaxonomy() {
    const toMeta = state.releases.find((r) => r.release === state.toRelease);
    document.getElementById('toDetails').textContent = toMeta ? `Controls: ${toMeta.totalControls} | Version: ${toMeta.version || '-'}` : '';
    const tax = await fetchJson('/v1/taxonomy?release=' + encodeURIComponent(state.toRelease));
    const gSel = document.getElementById('guidelineSelect');
    const prev = state.guideline;
    gSel.innerHTML = '<option value="">All Guidelines</option>' + tax.guidelines.map((g) => `<option value="${escapeHtml(g.guideline)}">${escapeHtml(g.guideline)} (${g.controlCount})</option>`).join('');
    gSel.value = tax.guidelines.some((g) => g.guideline === prev) ? prev : '';
    state.guideline = gSel.value;
  }

  async function loadControlsPage() {
    if (state.controller) {
      state.controller.abort();
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    state.controller = controller;
    const reqOpts = controller ? { signal: controller.signal } : {};

    document.getElementById('controlsList').innerHTML = '<div class="empty">Loading controls...</div>';
    updateExportLinks();

    const params = new URLSearchParams();
    params.set('limit', String(state.limit));
    params.set('offset', String(state.offset));
    if (state.search.trim()) params.set('q', state.search.trim());
    if (state.guideline) {
      params.set('guideline', state.guideline);
      params.set('exactGuideline', 'true');
    }
    const markingsVal = getMarkingsQueryValue();
    if (markingsVal) params.set('classifications', markingsVal);
    const maturitiesVal = getMaturitiesQueryValue();
    if (maturitiesVal) params.set('maturities', maturitiesVal);
    if (state.alpha) params.set('alpha', state.alpha);

    if (state.fromRelease) {
      params.set('from', state.fromRelease);
      params.set('to', state.toRelease);
      const activeStatuses = STATUS_ORDER.filter((s) => state.statuses[s]);
      params.set('status', activeStatuses.length ? activeStatuses.join(',') : '__none__');

      const diff = await fetchJson('/v1/compare?' + params.toString(), reqOpts);
      if (state.controller !== controller) return;
      state.stats = diff.stats;
      state.items = diff.results || [];
      state.totalMatched = Number(diff.totalMatched) || 0;
      document.getElementById('fromDetails').textContent = `Controls: ${diff.from.totalControls} | Processed: ${diff.stats.total} | Delta: ${diff.stats.delta >= 0 ? '+' : ''}${diff.stats.delta}`;
    } else {
      params.set('release', state.toRelease);
      const list = await fetchJson('/v1/controls?' + params.toString(), reqOpts);
      if (state.controller !== controller) return;
      state.stats = null;
      state.totalMatched = Number(list.total) || 0;
      state.items = (list.results || []).map((c) => ({
        id: c.id, status: 'single', guideline: c.guideline, section: c.section, topic: c.topic,
        maturityLevels: c.maturityLevels || [],
        new: { revision: c.revision, updated: c.updated, applicability: c.applicability || [], description: c.description },
        old: null,
      }));
      document.getElementById('fromDetails').textContent = 'Select a previous release above to compare changes.';
    }

    renderStatusToggles();
    renderList();
  }

  function renderList() {
    updateExportLinks();

    const total = state.totalMatched;
    const shownCount = state.items.length;
    const startNum = total > 0 ? state.offset + 1 : 0;
    const endNum = state.offset + shownCount;
    document.getElementById('matchCount').innerHTML = total > 0
      ? `Showing <b>${startNum.toLocaleString()}&ndash;${endNum.toLocaleString()}</b> of <b>${total.toLocaleString()}</b> matching controls`
      : 'Showing <b>0</b> matching controls';

    const listEl = document.getElementById('controlsList');
    const pagerEl = document.getElementById('controlsPager');
    const toMeta = state.releases.find((r) => r.release === state.toRelease);
    if (window.NismHelpers && window.NismHelpers.applyAlphaBar) {
      window.NismHelpers.applyAlphaBar({
        listEl,
        barId: 'ismAlphaBar',
        totalUnfiltered: toMeta ? Number(toMeta.totalControls) : total,
        selected: state.alpha,
        onSelect: (nextAlpha) => {
          state.alpha = nextAlpha;
          scheduleReload(true);
        },
      });
    }

    if (!state.items.length) {
      listEl.innerHTML = '<div class="empty">No controls match the selected filters.</div>';
      renderPagination(pagerEl, { total: 0, limit: state.limit, offset: state.offset });
      return;
    }

    listEl.innerHTML = state.items.map((c, idx) => {
      const badge = c.status !== 'single' ? `<span class="badge ${escapeHtml(c.status)}">${escapeHtml(c.status)}</span>` : '';
      const ml = (c.maturityLevels || []).map((m) => `<span class="badge ml">${escapeHtml(m)}</span>`).join(' ');
      const nb = c.new ? `<div class="stmt-block"><div class="stmt-meta">Revision: ${escapeHtml(c.new.revision ?? '-')} &bull; Updated: ${escapeHtml(c.new.updated || '-')} &bull; Marking: ${escapeHtml((c.new.applicability || []).join(', ') || '-')}</div><div class="stmt-text">${highlightText(c.new.description, state.search)}</div></div>` : '';
      const ob = c.old && (c.status === 'updated' || c.status === 'removed') ? `<div class="stmt-block old"><div class="stmt-meta">Previous (${escapeHtml(state.fromRelease)}) &mdash; Revision: ${escapeHtml(c.old.revision ?? '-')} &bull; Updated: ${escapeHtml(c.old.updated || '-')} &bull; Marking: ${escapeHtml((c.old.applicability || []).join(', ') || '-')}</div><div class="stmt-text">${highlightText(c.old.description, state.search)}</div></div>` : '';
      const crumb = [c.guideline, c.section, c.topic].filter(Boolean).map(escapeHtml).join(' &rsaquo; ');
      return `<div class="control-card ${escapeHtml(c.status)}"><div class="card-top"><span class="ctrl-idx">#${state.offset + idx + 1}</span><a class="ctrl-id" href="${API_BASE}/v1/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(state.toRelease)}" target="_blank">${escapeHtml(c.id)}</a>${badge} ${ml}</div><div class="breadcrumb">${crumb}</div>${nb}${ob}</div>`;
    }).join('');

    renderPagination(pagerEl, {
      total,
      limit: state.limit,
      offset: state.offset,
      itemLabel: 'controls',
      onPageChange: (nextOffset) => {
        state.offset = nextOffset;
        loadControlsPage().then(() => window.scrollTo({ top: 0, behavior: 'smooth' })).catch(() => {});
      },
      onLimitChange: (nextLimit) => {
        state.limit = nextLimit;
        state.offset = 0;
        loadControlsPage().catch(() => {});
      },
    });
  }

  async function init() {
    document.getElementById('apiLink').innerHTML = `<a href="${API_BASE}/" target="_blank">JSON API Root</a>`;
    renderFilterControls();
    const relData = await fetchJson('/v1/releases');
    window.NismReleases = relData.releases || [];
    state.releases = window.NismReleases;
    state.toRelease = relData.latest || (state.releases[0] && state.releases[0].release) || '';
    state.fromRelease = '';
    populateReleaseDropdowns();

    document.getElementById('toRelease').addEventListener('change', async (e) => {
      state.toRelease = e.target.value;
      if (state.fromRelease === state.toRelease) state.fromRelease = '';
      state.offset = 0;
      populateReleaseDropdowns();
      await loadTaxonomy();
      await loadControlsPage();
    });
    document.getElementById('fromRelease').addEventListener('change', async (e) => {
      state.fromRelease = e.target.value;
      state.offset = 0;
      await loadControlsPage();
    });
    document.getElementById('guidelineSelect').addEventListener('change', (e) => {
      state.guideline = e.target.value;
      scheduleReload(true);
    });
    document.getElementById('searchInput').addEventListener('input', (e) => {
      state.search = e.target.value;
      state.offset = 0;
      if (state.searchTimer) clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(() => {
        loadControlsPage().catch(() => {});
      }, 220);
    });

    await loadTaxonomy();
    await loadControlsPage();
  }

  init().catch((err) => {
    document.getElementById('controlsList').innerHTML = `<div class="empty">Failed to load API: ${escapeHtml(err.message)}</div>`;
  });
})();