(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, filterByAlpha, applyAlphaBar } = window.NismHelpers;

  const aescsf = {
    initialized: false,
    releases: [],
    release: '',
    items: [],
    domains: [],
    domain: '',
    type: '',
    mils: { 'MIL-1': false, 'MIL-2': false, 'MIL-3': false },
    profiles: { 'SP-1': false, 'SP-2': false, 'SP-3': false },
    search: '',
    alpha: '',
    renderLimit: 200,
  };

  function renderDomainCards() {
    const el = document.getElementById('aescsfOverview');
    if (!el) return;
    if (!aescsf.domains.length) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>AESCSF Domains Overview (click a domain to filter)</span>
          <span class="meta-line">${aescsf.domain ? 'Filtered: ' + escapeHtml(aescsf.domain) + ' (click again to clear)' : 'Showing all ' + aescsf.domains.length + ' energy sector domains'}</span>
        </div>
        <div class="e8-grid">
          ${aescsf.domains.map((d) => `
            <div class="e8-card ${aescsf.domain === d.code ? 'active' : ''}" data-aesdom="${escapeHtml(d.code)}" title="${escapeHtml(d.summary || d.name)}">
              <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.86rem;gap:6px;">
                <span>${escapeHtml(d.code)}</span>
                <span>${d.count} items</span>
              </div>
              <div style="font-weight:600;font-size:0.8rem;margin-top:2px;">${escapeHtml(d.name)}</div>
              <div class="meta-line" style="margin-top:3px;line-height:1.35;">${escapeHtml(d.summary || '')}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    el.querySelectorAll('.e8-card').forEach((card) => {
      card.addEventListener('click', () => {
        const code = card.dataset.aesdom;
        aescsf.domain = aescsf.domain === code ? '' : code;
        document.getElementById('aescsfDomainFilter').value = aescsf.domain;
        renderDomainCards();
        renderAescsfList();
      });
    });
  }

  function renderCheckboxGroup(containerId, values, stateMap, attrName) {
    const el = document.getElementById(containerId);
    if (!values || !values.length) {
      el.innerHTML = '<span class="meta-line">None loaded.</span>';
      return;
    }
    el.innerHTML = values.map((val) => {
      if (stateMap[val] === undefined) stateMap[val] = false;
      return `<label class="check-chip"><input type="checkbox" data-${attrName}="${escapeHtml(val)}" ${stateMap[val] ? 'checked' : ''}> ${escapeHtml(val)}</label>`;
    }).join('');

    el.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', (e) => {
      stateMap[e.target.getAttribute('data-' + attrName)] = e.target.checked;
      renderAescsfList();
    }));
  }

  async function loadAescsfData() {
    document.getElementById('aescsfList').innerHTML = '<div class="empty">Loading AESCSF practices and anti-patterns...</div>';
    aescsf.renderLimit = 200;

    const data = await fetchJson(`/v1/aescsf/controls?release=${encodeURIComponent(aescsf.release)}&limit=2000`);
    aescsf.items = data.results || [];

    const meta = aescsf.releases.find((r) => r.release === aescsf.release);
    aescsf.domains = meta && meta.domains ? meta.domains : [];
    document.getElementById('aescsfDetails').textContent = meta
      ? `Items: ${meta.totalControls} | Domains: ${aescsf.domains.length} | File: ${meta.filename}`
      : '';

    const dSel = document.getElementById('aescsfDomainFilter');
    const prevDom = aescsf.domain;
    dSel.innerHTML = '<option value="">All Domains</option>' + aescsf.domains.map((d) =>
      `<option value="${escapeHtml(d.code)}">${escapeHtml(d.code)} — ${escapeHtml(d.name)} (${d.count})</option>`
    ).join('');
    dSel.value = aescsf.domains.some((d) => d.code === prevDom) ? prevDom : '';
    aescsf.domain = dSel.value;

    renderCheckboxGroup('aescsfMilGroup', meta ? meta.mils : ['MIL-1', 'MIL-2', 'MIL-3'], aescsf.mils, 'aesmil');
    renderCheckboxGroup('aescsfProfileGroup', meta ? meta.profiles : ['SP-1', 'SP-2', 'SP-3'], aescsf.profiles, 'aesprof');
    renderDomainCards();
    renderAescsfList();
  }

  function renderAescsfList() {
    const activeMils = Object.keys(aescsf.mils).filter((m) => aescsf.mils[m]);
    const activeProfiles = Object.keys(aescsf.profiles).filter((p) => aescsf.profiles[p]);
    const singleMil = activeMils.length === 1 ? activeMils[0] : '';
    const singleProfile = activeProfiles.length === 1 ? activeProfiles[0] : '';

    document.getElementById('aescsfExportBtn').href =
      `${API_BASE}/v1/aescsf/export.csv?release=${encodeURIComponent(aescsf.release)}&domain=${encodeURIComponent(aescsf.domain)}&type=${encodeURIComponent(aescsf.type)}&mil=${encodeURIComponent(singleMil)}&profile=${encodeURIComponent(singleProfile)}&q=${encodeURIComponent(aescsf.search)}`;

    const terms = aescsf.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const baseFiltered = aescsf.items.filter((c) => {
      if (aescsf.domain && c.domain !== aescsf.domain) return false;
      if (aescsf.type && c.type !== aescsf.type) return false;
      if (activeMils.length && !activeMils.includes(c.mil)) return false;
      if (activeProfiles.length && !activeProfiles.some((p) => (c.profiles || []).includes(p))) return false;
      if (terms.length) {
        const hay = [c.id, c.domain, c.domainName, c.type, c.objective, c.mil, (c.profiles || []).join(' '), c.title, c.description, c.guidance, c.references]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });

    const getAlphaText = (c) => c.title || c.description || c.id;
    const listEl = document.getElementById('aescsfList');
    applyAlphaBar({
      listEl,
      barId: 'aescsfAlphaBar',
      totalUnfiltered: aescsf.items.length,
      itemsForCounts: baseFiltered,
      selected: aescsf.alpha,
      getText: getAlphaText,
      onSelect: (nextAlpha) => {
        aescsf.alpha = nextAlpha;
        aescsf.renderLimit = 200;
        renderAescsfList();
      },
    });

    const filtered = filterByAlpha(baseFiltered, aescsf.alpha, getAlphaText);

    document.getElementById('aescsfMatchCount').innerHTML =
      `Showing <b>${Math.min(filtered.length, aescsf.renderLimit)}</b> of <b>${filtered.length}</b> matching AESCSF items`;

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No AESCSF practices or anti-patterns match the selected filters.</div>';
      document.getElementById('aescsfShowAllBtn').style.display = 'none';
      return;
    }

    listEl.innerHTML = filtered.slice(0, aescsf.renderLimit).map((c, idx) => {
      const isAnti = c.type === 'Anti-Pattern';
      const cardClass = isAnti ? 'removed' : 'nochange';
      const typeBadgeClass = isAnti ? 'removed' : 'nochange';
      const profBadges = (c.profiles || []).map((p) => `<span class="badge original">${escapeHtml(p)}</span>`).join(' ');
      const refLine = c.references
        ? `<div class="meta-line" style="margin-top:6px;"><b>References:</b> ${highlightText(c.references, aescsf.search)}</div>`
        : '';
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;" open><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">${isAnti ? 'Remediation &amp; OT/IT Guidance' : 'Implementation Guidance &amp; References'}</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, aescsf.search)}</div>${refLine}</details>`
        : refLine;

      return `
        <div class="control-card ${cardClass}">
          <div class="card-top">
            <span class="ctrl-idx">#${idx + 1}</span>
            <a class="ctrl-id" href="${API_BASE}/v1/aescsf/controls/${encodeURIComponent(c.id)}?release=${encodeURIComponent(aescsf.release)}" target="_blank">${escapeHtml(c.id)}</a>
            <span class="badge ${typeBadgeClass}">${escapeHtml(c.type)}</span>
            <span class="badge ml">${escapeHtml(c.mil)}</span>
            ${profBadges}
          </div>
          <div class="breadcrumb">${escapeHtml(c.domainName)}${c.objective ? ' &rsaquo; ' + escapeHtml(c.objective) : ''}</div>
          <div style="font-weight:700;margin-bottom:6px;">${highlightText(c.title, aescsf.search)}</div>
          <div class="stmt-text">${highlightText(c.description, aescsf.search)}</div>
          ${guidanceHtml}
        </div>
      `;
    }).join('');

    const showBtn = document.getElementById('aescsfShowAllBtn');
    showBtn.style.display = filtered.length > aescsf.renderLimit ? 'inline-block' : 'none';
    showBtn.textContent = `Show all ${filtered.length} matching AESCSF items`;
  }

  window.initAescsfTab = async function () {
    if (aescsf.initialized) return;
    aescsf.initialized = true;

    const apiLink = document.getElementById('aescsfApiLink');
    if (apiLink) apiLink.innerHTML = `<a href="${API_BASE}/v1/aescsf/controls" target="_blank">AESCSF JSON API</a>`;

    try {
      const relData = await fetchJson('/v1/aescsf/releases');
      aescsf.releases = relData.releases || [];
      if (!aescsf.releases.length) {
        document.getElementById('aescsfList').innerHTML = '<div class="empty">No AESCSF dataset JSON files found in data/aescsf/.</div>';
        return;
      }

      const rSel = document.getElementById('aescsfRelease');
      rSel.innerHTML = aescsf.releases.map((r) =>
        `<option value="${escapeHtml(r.release)}">${escapeHtml(r.title)} (${escapeHtml(r.release)})</option>`
      ).join('');
      aescsf.release = relData.latest || aescsf.releases[0].release;
      rSel.value = aescsf.release;

      rSel.addEventListener('change', (e) => { aescsf.release = e.target.value; loadAescsfData(); });
      document.getElementById('aescsfDomainFilter').addEventListener('change', (e) => {
        aescsf.domain = e.target.value;
        renderDomainCards();
        renderAescsfList();
      });
      document.getElementById('aescsfTypeFilter').addEventListener('change', (e) => {
        aescsf.type = e.target.value;
        renderAescsfList();
      });
      document.getElementById('aescsfSearch').addEventListener('input', (e) => {
        aescsf.search = e.target.value;
        aescsf.renderLimit = 200;
        renderAescsfList();
      });
      document.getElementById('aescsfShowAllBtn').addEventListener('click', () => {
        aescsf.renderLimit = 5000;
        renderAescsfList();
      });

      await loadAescsfData();
    } catch (err) {
      aescsf.initialized = false;
      const listEl = document.getElementById('aescsfList');
      if (listEl) {
        listEl.innerHTML = `<div class="empty">Failed to load AESCSF (${escapeHtml(err.message)}). Click the tab again to retry.</div>`;
      }
    }
  };
})();
