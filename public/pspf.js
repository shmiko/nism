(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const MARKINGS = ['NC', 'OS', 'P', 'S', 'TS'];
  const ENTITIES = [
    { code: 'ALL', label: 'All Commonwealth Entities' },
    { code: 'NCE', label: 'Non-corporate Commonwealth Entities' },
    { code: 'CCE', label: 'Corporate Commonwealth Entities' },
  ];
  const STATUS_ORDER = ['added', 'updated', 'removed', 'original', 'nochange'];

  const pspf = {
    initialized: false,
    releases: [],
    toRelease: '',
    fromRelease: '',
    items: [],
    stats: null,
    statuses: { added: true, updated: true, removed: true, original: false, nochange: false },
    domains: {},
    markings: { NC: true, OS: true, P: true, S: true, TS: true },
    entities: { ALL: true, NCE: true, CCE: true },
    section: '',
    search: '',
    alpha: '',
    renderLimit: 250,
  };

  function populateReleaseDropdowns() {
    const toSel = document.getElementById('pspfToRelease');
    const fromSel = document.getElementById('pspfFromRelease');

    toSel.innerHTML = pspf.releases.map((r) =>
      `<option value="${escapeHtml(r.release)}">${escapeHtml(r.displayName || r.release)} (${r.totalRequirements})</option>`
    ).join('');
    toSel.value = pspf.toRelease;

    fromSel.innerHTML = ['<option value="">None (Single Release View)</option>'].concat(
      pspf.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}" ${r.release === pspf.toRelease ? 'disabled' : ''}>${escapeHtml(r.displayName || r.release)} (${r.totalRequirements})</option>`
      )
    ).join('');
    fromSel.value = pspf.fromRelease;
  }

  function renderDomainAndMarkingFilters(domainsList) {
    const dEl = document.getElementById('pspfDomainGroup');
    dEl.innerHTML = (domainsList || []).map((d) => {
      if (pspf.domains[d.domain] === undefined) pspf.domains[d.domain] = true;
      return `<label class="check-chip"><input type="checkbox" data-pdomain="${escapeHtml(d.domain)}" ${pspf.domains[d.domain] ? 'checked' : ''}> ${escapeHtml(d.label)} (${d.count})</label>`;
    }).join('');
    dEl.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      pspf.domains[e.target.dataset.pdomain] = e.target.checked;
      renderPspfList();
    }));

    const eEl = document.getElementById('pspfEntityGroup');
    eEl.innerHTML = ENTITIES.map((ent) =>
      `<label class="check-chip" title="${escapeHtml(ent.label)}"><input type="checkbox" data-pentity="${escapeHtml(ent.code)}" ${pspf.entities[ent.code] ? 'checked' : ''}> ${escapeHtml(ent.code)}</label>`
    ).join('');
    eEl.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      pspf.entities[e.target.dataset.pentity] = e.target.checked;
      renderPspfList();
    }));

    const mEl = document.getElementById('pspfMarkingGroup');
    mEl.innerHTML = MARKINGS.map((code) =>
      `<label class="check-chip"><input type="checkbox" data-pmarking="${code}" ${pspf.markings[code] ? 'checked' : ''}> ${code}</label>`
    ).join('');
    mEl.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      pspf.markings[e.target.dataset.pmarking] = e.target.checked;
      renderPspfList();
    }));
  }

  function renderStatusToggles() {
    const row = document.getElementById('pspfStatusRow');
    if (!pspf.fromRelease || !pspf.stats) {
      row.innerHTML = '<span class="meta-line">Single-release view (add a 2nd PSPF file in data/pspf/ to compare releases).</span>';
      return;
    }
    const s = pspf.stats;
    const labels = { added: 'Added', updated: 'Updated', removed: 'Rescinded', original: 'Original', nochange: 'Nochange' };
    row.innerHTML = STATUS_ORDER.map((k) => {
      const on = pspf.statuses[k];
      return `<label class="pill-toggle ${k} ${on ? 'on' : 'off'}"><input type="checkbox" data-pstatus="${k}" ${on ? 'checked' : ''} style="display:none;">${on ? 'Showing' : 'Hiding'} ${s[k] || 0} ${labels[k]}</label>`;
    }).join('') + `<span class="meta-line">(${s.unchanged || 0} Total Unchanged)</span>`;

    row.querySelectorAll('input[data-pstatus]').forEach((cb) => cb.addEventListener('change', (e) => {
      pspf.statuses[e.target.dataset.pstatus] = e.target.checked;
      renderStatusToggles();
      renderPspfList();
    }));
  }

  async function loadPspfData() {
    const listEl = document.getElementById('pspfList');
    listEl.innerHTML = '<div class="empty">Loading PSPF requirements...</div>';

    const toMeta = pspf.releases.find((r) => r.release === pspf.toRelease);
    document.getElementById('pspfDetails').textContent = toMeta
      ? `Requirements: ${toMeta.totalRequirements} | File: ${toMeta.filename}`
      : '';

    renderDomainAndMarkingFilters(toMeta ? toMeta.domains : []);

    if (pspf.fromRelease) {
      const diff = await fetchJson(`/v1/pspf/compare?from=${encodeURIComponent(pspf.fromRelease)}&to=${encodeURIComponent(pspf.toRelease)}`);
      pspf.stats = diff.stats;
      pspf.items = diff.results || [];
    } else {
      const data = await fetchJson(`/v1/pspf/requirements?release=${encodeURIComponent(pspf.toRelease)}&limit=2000`);
      pspf.stats = null;
      pspf.items = (data.results || []).map((r) => ({
        id: r.id, status: 'single', domain: r.domain, domainLabel: r.domainLabel, section: r.section, new: r, old: null,
      }));
    }

    const secSel = document.getElementById('pspfSectionFilter');
    const prevSec = pspf.section;
    const sections = Array.from(new Set(pspf.items.map((i) => i.section).filter(Boolean)));
    secSel.innerHTML = '<option value="">All Sections</option>' + sections.map((s) =>
      `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`
    ).join('');
    secSel.value = prevSec;

    renderStatusToggles();
    renderPspfList();
  }

  function renderPspfList() {
    document.getElementById('pspfExportBtn').href = `${API_BASE}/v1/pspf/export.csv?release=${encodeURIComponent(pspf.toRelease)}&q=${encodeURIComponent(pspf.search)}&section=${encodeURIComponent(pspf.section)}`;

    const activeMarkings = new Set(Object.keys(pspf.markings).filter((k) => pspf.markings[k]));
    const activeEntities = new Set(Object.keys(pspf.entities).filter((k) => pspf.entities[k]));
    const terms = pspf.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = pspf.items.filter((item) => {
      if (pspf.fromRelease && !pspf.statuses[item.status]) return false;
      if (pspf.domains[item.domain] === false) return false;
      if (pspf.section && item.section !== pspf.section) return false;

      const ref = item.new || item.old;
      if (ref && ref.markings && ref.markings.length && !ref.markings.some((m) => activeMarkings.has(m))) return false;
      if (ref && ref.applicability && ref.applicability.length) {
        const hasAll = ref.applicability.includes('ALL') && activeEntities.size > 0;
        const hasEnt = ref.applicability.some((a) => activeEntities.has(a));
        if (!hasAll && !hasEnt) return false;
      }

      if (terms.length) {
        const hay = [item.id, item.domainLabel, item.section, item.new ? item.new.description : '', item.old ? item.old.description : ''].join(' ').toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });

    const getAlphaText = (r) => (r.new && r.new.description) || (r.old && r.old.description) || r.section || r.id;
    const listEl = document.getElementById('pspfList');
    applyAlphaBar({
      listEl,
      barId: 'pspfAlphaBar',
      totalUnfiltered: pspf.items.length,
      itemsForCounts: baseFiltered,
      selected: pspf.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        pspf.alpha = nextAlpha;
        renderPspfList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, pspf.alpha, getAlphaText);

    document.getElementById('pspfMatchCount').innerHTML = `Showing <b>${Math.min(filtered.length, pspf.renderLimit)}</b> of <b>${filtered.length}</b> matching requirements`;
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No PSPF requirements match the selected filters.</div>';
      return;
    }

    listEl.innerHTML = filtered.slice(0, pspf.renderLimit).map((r, idx) => {
      const badge = r.status !== 'single' ? `<span class="badge ${escapeHtml(r.status)}">${escapeHtml(r.status)}</span>` : '';
      const nb = r.new ? `<div class="stmt-block"><div class="stmt-meta">Revision: ${escapeHtml(r.new.revision)} &bull; Updated: ${escapeHtml(r.new.updated)} &bull; Applicability: ${escapeHtml((r.new.applicability || []).join(', '))} &bull; Marking: ${escapeHtml((r.new.markings || []).join(', '))}</div><div class="stmt-text">${highlightText(r.new.description, pspf.search)}</div></div>` : '';
      const ob = r.old && (r.status === 'updated' || r.status === 'removed') ? `<div class="stmt-block old"><div class="stmt-meta">Previous (${escapeHtml(pspf.fromRelease)}) &mdash; Revision: ${escapeHtml(r.old.revision)} &bull; Updated: ${escapeHtml(r.old.updated)}</div><div class="stmt-text">${highlightText(r.old.description, pspf.search)}</div></div>` : '';
      return `<div class="control-card ${escapeHtml(r.status)}"><div class="card-top"><span class="ctrl-idx">#${idx + 1}</span><a class="ctrl-id" href="${API_BASE}/v1/pspf/requirements/${encodeURIComponent(r.id)}?release=${encodeURIComponent(pspf.toRelease)}" target="_blank">${escapeHtml(r.id)}</a><span class="badge ml">${escapeHtml(r.domainLabel)}</span> ${badge}</div><div class="breadcrumb">${escapeHtml(r.section || '')}</div>${nb}${ob}</div>`;
    }).join('');
  }

  window.initPspfTab = async function () {
    if (pspf.initialized) return;
    pspf.initialized = true;

    try {
      const relData = await fetchJson('/v1/pspf/releases');
      pspf.releases = relData.releases || [];
      if (!pspf.releases.length) {
        document.getElementById('pspfList').innerHTML = '<div class="empty">No PSPF files found in data/pspf/.</div>';
        return;
      }

      pspf.toRelease = relData.latest || pspf.releases[0].release;
      pspf.fromRelease = pspf.releases.length > 1 ? pspf.releases[1].release : '';
      populateReleaseDropdowns();

      document.getElementById('pspfToRelease').addEventListener('change', async (e) => {
        pspf.toRelease = e.target.value;
        if (pspf.fromRelease === pspf.toRelease) pspf.fromRelease = '';
        populateReleaseDropdowns();
        await loadPspfData();
      });
      document.getElementById('pspfFromRelease').addEventListener('change', async (e) => {
        pspf.fromRelease = e.target.value;
        await loadPspfData();
      });
      document.getElementById('pspfSectionFilter').addEventListener('change', (e) => { pspf.section = e.target.value; renderPspfList(); });
      document.getElementById('pspfSearch').addEventListener('input', (e) => { pspf.search = e.target.value; renderPspfList(); });

      await loadPspfData();
    } catch (err) {
      pspf.initialized = false;
      const listEl = document.getElementById('pspfList');
      if (listEl) {
        listEl.innerHTML = `<div class="empty">Failed to load PSPF (${escapeHtml(err.message)}). Click the tab again to retry.</div>`;
      }
    }
  };
})();