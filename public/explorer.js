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
    guideline: '', search: '', renderLimit: 200,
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
    const token = localStorage.getItem('nism_auth_token');
    if (token && !headers['Authorization']) {
      headers['Authorization'] = 'Bearer ' + token;
    }
    options.headers = headers;
    const method = String(options.method || 'GET').toUpperCase();
    const maxAttempts = method === 'GET' ? 2 : 1;
    const timeoutMs = Number(options.timeoutMs) || 12000;
    let res;
    let lastErr;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = !options.signal && typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      const reqOpts = controller ? Object.assign({}, options, { signal: controller.signal }) : options;
      try {
        res = await fetch(API_BASE + path, reqOpts);
        if (timer) clearTimeout(timer);
        break;
      } catch (err) {
        if (timer) clearTimeout(timer);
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
      localStorage.removeItem('nism_auth_token');
    }
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }
  window.NismHelpers = { escapeHtml, highlightText, fetchJson };

  function renderFilterControls() {
    const mEl = document.getElementById('markingGroup');
    mEl.innerHTML = MARKINGS.map((m) =>
      `<label class="check-chip" title="${m.label}"><input type="checkbox" data-marking="${m.code}" ${state.markings[m.code] ? 'checked' : ''}> ${m.code}</label>`
    ).join('');
    const matEl = document.getElementById('maturityGroup');
    matEl.innerHTML = MATURITIES.map((ml) =>
      `<label class="check-chip" title="Essential Eight ${ml}"><input type="checkbox" data-maturity="${ml}" ${state.maturities[ml] ? 'checked' : ''}> ${ml}</label>`
    ).join('');

    mEl.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      state.markings[e.target.dataset.marking] = e.target.checked;
      renderList();
    }));
    matEl.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      state.maturities[e.target.dataset.maturity] = e.target.checked;
      renderList();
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
      renderList();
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

  async function loadData() {
    document.getElementById('controlsList').innerHTML = '<div class="empty">Loading controls...</div>';
    state.renderLimit = 200;
    const toMeta = state.releases.find((r) => r.release === state.toRelease);
    document.getElementById('toDetails').textContent = toMeta ? `Controls: ${toMeta.totalControls} | Version: ${toMeta.version || '-'}` : '';

    const tax = await fetchJson('/v1/taxonomy?release=' + encodeURIComponent(state.toRelease));
    const gSel = document.getElementById('guidelineSelect');
    const prev = state.guideline;
    gSel.innerHTML = '<option value="">All Guidelines</option>' + tax.guidelines.map((g) => `<option value="${escapeHtml(g.guideline)}">${escapeHtml(g.guideline)} (${g.controlCount})</option>`).join('');
    gSel.value = prev;

    if (state.fromRelease) {
      const diff = await fetchJson(`/v1/compare?from=${encodeURIComponent(state.fromRelease)}&to=${encodeURIComponent(state.toRelease)}&limit=5000`);
      state.stats = diff.stats;
      state.items = diff.results;
      document.getElementById('fromDetails').textContent = `Controls: ${diff.from.totalControls} | Processed: ${diff.stats.total} | Delta: ${diff.stats.delta >= 0 ? '+' : ''}${diff.stats.delta}`;
    } else {
      const list = await fetchJson(`/v1/controls?release=${encodeURIComponent(state.toRelease)}&limit=5000`);
      state.stats = null;
      state.items = list.results.map((c) => ({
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
    document.getElementById('exportCurrentBtn').href = `${API_BASE}/v1/export.csv?release=${encodeURIComponent(state.toRelease)}&q=${encodeURIComponent(state.search)}&guideline=${encodeURIComponent(state.guideline)}`;
    const cmpBtn = document.getElementById('exportCompareBtn');
    if (state.fromRelease) {
      const activeSt = STATUS_ORDER.filter((s) => state.statuses[s]).join(',');
      cmpBtn.href = `${API_BASE}/v1/export.csv?mode=compare&from=${encodeURIComponent(state.fromRelease)}&to=${encodeURIComponent(state.toRelease)}&status=${encodeURIComponent(activeSt)}&q=${encodeURIComponent(state.search)}`;
      cmpBtn.classList.remove('disabled');
    } else {
      cmpBtn.href = '#';
      cmpBtn.classList.add('disabled');
    }

    const activeMarkings = new Set(Object.keys(state.markings).filter((k) => state.markings[k]));
    const activeMats = Object.keys(state.maturities).filter((k) => state.maturities[k]);
    const terms = state.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const filtered = state.items.filter((item) => {
      if (state.fromRelease && !state.statuses[item.status]) return false;
      if (state.guideline && item.guideline !== state.guideline) return false;
      const apps = [].concat(item.new ? item.new.applicability : []).concat(item.old ? item.old.applicability : []);
      if (apps.length && !apps.some((a) => activeMarkings.has(a.toUpperCase()))) return false;
      if (activeMats.length && !activeMats.some((m) => (item.maturityLevels || []).includes(m))) return false;
      if (terms.length) {
        const hay = [item.id, item.guideline, item.section, item.topic, item.new ? item.new.description : '', item.old ? item.old.description : ''].join(' ').toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });

    document.getElementById('matchCount').innerHTML = `Showing <b>${Math.min(filtered.length, state.renderLimit)}</b> of <b>${filtered.length}</b> matching controls`;
    const listEl = document.getElementById('controlsList');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No controls match the selected filters.</div>';
      document.getElementById('showAllBtn').style.display = 'none';
      return;
    }

    listEl.innerHTML = filtered.slice(0, state.renderLimit).map((c, idx) => {
      const badge = c.status !== 'single' ? `<span class="badge ${c.status}">${c.status}</span>` : '';
      const ml = (c.maturityLevels || []).map((m) => `<span class="badge ml">${escapeHtml(m)}</span>`).join(' ');
      const nb = c.new ? `<div class="stmt-block"><div class="stmt-meta">Revision: ${escapeHtml(c.new.revision ?? '-')} &bull; Updated: ${escapeHtml(c.new.updated || '-')} &bull; Marking: ${escapeHtml((c.new.applicability || []).join(', ') || '-')}</div><div class="stmt-text">${highlightText(c.new.description, state.search)}</div></div>` : '';
      const ob = c.old && (c.status === 'updated' || c.status === 'removed') ? `<div class="stmt-block old"><div class="stmt-meta">Previous (${escapeHtml(state.fromRelease)}) &mdash; Revision: ${escapeHtml(c.old.revision ?? '-')} &bull; Updated: ${escapeHtml(c.old.updated || '-')} &bull; Marking: ${escapeHtml((c.old.applicability || []).join(', ') || '-')}</div><div class="stmt-text">${highlightText(c.old.description, state.search)}</div></div>` : '';
      const crumb = [c.guideline, c.section, c.topic].filter(Boolean).map(escapeHtml).join(' &rsaquo; ');
      return `<div class="control-card ${c.status}"><div class="card-top"><span class="ctrl-idx">#${idx + 1}</span><a class="ctrl-id" href="${API_BASE}/v1/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(state.toRelease)}" target="_blank">${escapeHtml(c.id)}</a>${badge} ${ml}</div><div class="breadcrumb">${crumb}</div>${nb}${ob}</div>`;
    }).join('');

    const showBtn = document.getElementById('showAllBtn');
    showBtn.style.display = filtered.length > state.renderLimit ? 'inline-block' : 'none';
    showBtn.textContent = `Show all ${filtered.length} matching controls`;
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
      populateReleaseDropdowns();
      await loadData();
    });
    document.getElementById('fromRelease').addEventListener('change', async (e) => {
      state.fromRelease = e.target.value;
      await loadData();
    });
    document.getElementById('guidelineSelect').addEventListener('change', (e) => { state.guideline = e.target.value; renderList(); });
    document.getElementById('searchInput').addEventListener('input', (e) => { state.search = e.target.value; state.renderLimit = 200; renderList(); });
    document.getElementById('showAllBtn').addEventListener('click', () => { state.renderLimit = 5000; renderList(); });
    await loadData();
  }

  init().catch((err) => {
    document.getElementById('controlsList').innerHTML = `<div class="empty">Failed to load API: ${escapeHtml(err.message)}</div>`;
  });
})();