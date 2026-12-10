(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson } = window.NismHelpers;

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
    renderLimit: 200,
  };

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
      renderNistList();
    }));
  }

  async function loadNistData() {
    document.getElementById('nistList').innerHTML = '<div class="empty">Loading NIST 800-53 controls...</div>';
    nist.renderLimit = 200;

    const data = await fetchJson(`/v1/nist/controls?release=${encodeURIComponent(nist.release)}&limit=2000`);
    nist.items = data.results || [];
    nist.hasBaselines = nist.items.some((c) => c.baselines && c.baselines.length > 0);
    renderBaselineArea();

    const meta = nist.releases.find((r) => r.release === nist.release);
    document.getElementById('nistDetails').textContent = meta
      ? `Controls & Enhancements: ${meta.totalControls} | File: ${meta.filename}`
      : '';

    const fSel = document.getElementById('nistFamilyFilter');
    const prevFam = nist.family;
    const families = meta && meta.families ? meta.families : [];
    fSel.innerHTML = '<option value="">All Families</option>' + families.map((f) =>
      `<option value="${escapeHtml(f.family)}">${escapeHtml(f.family)} (${f.count})</option>`
    ).join('');
    fSel.value = prevFam;

    renderNistList();
  }

  function renderNistList() {
    document.getElementById('nistExportBtn').href =
      `${API_BASE}/v1/nist/export.csv?release=${encodeURIComponent(nist.release)}&family=${encodeURIComponent(nist.family)}&q=${encodeURIComponent(nist.search)}&enhancements=${nist.includeEnhancements}`;

    const activeBaselines = Object.keys(nist.baselines).filter((b) => nist.baselines[b]);
    const terms = nist.search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const filtered = nist.items.filter((c) => {
      if (!nist.includeEnhancements && c.isEnhancement) return false;
      if (nist.family && c.family !== nist.family) return false;
      if (activeBaselines.length && !activeBaselines.some((b) => (c.baselines || []).includes(b))) return false;
      if (terms.length) {
        const hay = [c.id, c.label, c.title, c.family, c.description, c.guidance].filter(Boolean).join(' ').toLowerCase();
        if (!terms.every((t) => hay.indexOf(t) !== -1)) return false;
      }
      return true;
    });

    document.getElementById('nistMatchCount').innerHTML =
      `Showing <b>${Math.min(filtered.length, nist.renderLimit)}</b> of <b>${filtered.length}</b> matching controls`;

    const listEl = document.getElementById('nistList');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty">No NIST controls match the selected filters.</div>';
      document.getElementById('nistShowAllBtn').style.display = 'none';
      return;
    }

    listEl.innerHTML = filtered.slice(0, nist.renderLimit).map((c, idx) => {
      const enhBadge = c.isEnhancement ? '<span class="badge original">Enhancement</span>' : '';
      const baseBadges = (c.baselines || []).map((b) => `<span class="badge compliant">${escapeHtml(b)}</span>`).join(' ');
      const guidanceHtml = c.guidance
        ? `<details style="margin-top:8px;"><summary style="cursor:pointer;font-size:0.84rem;color:var(--muted);font-weight:600;">Supplemental Guidance</summary><div class="stmt-text" style="margin-top:6px;color:var(--muted);">${highlightText(c.guidance, nist.search)}</div></details>`
        : '';

      return `
        <div class="control-card nochange">
          <div class="card-top">
            <span class="ctrl-idx">#${idx + 1}</span>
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

    const showBtn = document.getElementById('nistShowAllBtn');
    showBtn.style.display = filtered.length > nist.renderLimit ? 'inline-block' : 'none';
    showBtn.textContent = `Show all ${filtered.length} matching controls`;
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

      rSel.addEventListener('change', (e) => { nist.release = e.target.value; loadNistData(); });
      document.getElementById('nistFamilyFilter').addEventListener('change', (e) => { nist.family = e.target.value; renderNistList(); });
      document.getElementById('nistEnhCheck').addEventListener('change', (e) => { nist.includeEnhancements = e.target.checked; renderNistList(); });
      document.getElementById('nistSearch').addEventListener('input', (e) => { nist.search = e.target.value; nist.renderLimit = 200; renderNistList(); });
      document.getElementById('nistShowAllBtn').addEventListener('click', () => { nist.renderLimit = 5000; renderNistList(); });

      await loadNistData();
    } catch (err) {
      nist.initialized = false;
      const listEl = document.getElementById('nistList');
      if (listEl) {
        listEl.innerHTML = `<div class="empty">Failed to load NIST 800-53 (${escapeHtml(err.message)}). Click the tab again to retry.</div>`;
      }
    }
  };
})();