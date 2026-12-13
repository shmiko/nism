(function () {
  const { escapeHtml, fetchJson } = window.NismHelpers;

  const FRAMEWORKS = [
    { key: 'ISM', label: 'ISM' },
    { key: 'E8', label: 'E8 / ASD Essentials' },
    { key: 'PSPF', label: 'PSPF' },
    { key: 'NIST', label: 'NIST 800-53' },
    { key: 'DISP', label: 'DISP' },
    { key: 'FIPS', label: 'FIPS' },
    { key: 'AESCSF', label: 'AESCSF v2' },
    { key: 'NATO', label: 'NATO' },
    { key: 'IRAP', label: 'IRAP' },
    { key: 'SOC2', label: 'SOC 2' },
    { key: 'CPS234', label: 'APRA CPS 234' },
    { key: 'ISO', label: 'ISO 27001 / 27002' },
    { key: 'ZTA', label: 'NIST 800-207 (ZTA)' },
    { key: 'ASVS', label: 'OWASP ASVS 5.0' },
    { key: 'CIS', label: 'CIS Controls v8' },
  ];

  let selectedSystemId = '';
  let isLoading = false;

  function pct(num, den) {
    if (!den) return 0;
    return Math.round((num / den) * 100);
  }

  function renderSignedOutState(container, needsSetup) {
    container.innerHTML = `
      <section class="readiness-card readiness-guest">
        <div class="readiness-guest-body">
          <div>
            <div class="readiness-eyebrow">&#9670; Live System Readiness</div>
            <h3 class="readiness-guest-title">Track live compliance across your systems &amp; frameworks</h3>
            <p class="readiness-guest-sub">
              ${needsSetup
                ? 'Create your admin account in GRC Workspace to register systems and track live Statement of Applicability readiness.'
                : 'Sign in on GRC Workspace to display live control readiness, re-review alerts, and open RAID risks right here.'}
            </p>
          </div>
          <div class="readiness-actions">
            <button type="button" class="btn primary" id="snapSignInBtn">${needsSetup ? 'Set Up Workspace' : 'Sign In to View Readiness'} &rarr;</button>
          </div>
        </div>
      </section>
    `;
    const btn = document.getElementById('snapSignInBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        if (window.switchGrcTab) window.switchGrcTab('soa');
      });
    }
  }

  function renderNoSystemsState(container, user) {
    container.innerHTML = `
      <section class="readiness-card readiness-guest">
        <div class="readiness-guest-body">
          <div>
            <div class="readiness-eyebrow">&#9670; Live System Readiness &bull; Signed in as ${escapeHtml(user.username)}</div>
            <h3 class="readiness-guest-title">No systems registered yet</h3>
            <p class="readiness-guest-sub">Create your first system profile in GRC Workspace to start tracking readiness across all frameworks.</p>
          </div>
          <div class="readiness-actions">
            <button type="button" class="btn primary" id="snapCreateSysBtn">Create System in SoA &rarr;</button>
          </div>
        </div>
      </section>
    `;
    const btn = document.getElementById('snapCreateSysBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        if (window.switchGrcTab) window.switchGrcTab('soa');
      });
    }
  }

  async function loadReadiness(forceRefresh) {
    const container = document.getElementById('snapshotReadiness');
    if (!container || isLoading) return;
    isLoading = true;

    try {
      const status = await fetchJson('/v1/auth/status');
      if (!status || !status.authenticated || !status.user) {
        renderSignedOutState(container, Boolean(status && status.needsSetup));
        return;
      }

      const sysRes = await fetchJson('/v1/systems');
      const systems = sysRes.systems || [];
      if (!systems.length) {
        renderNoSystemsState(container, status.user);
        return;
      }

      const preferred = window.currentSoaSystemId || selectedSystemId;
      const activeSys = systems.find((s) => String(s.id) === String(preferred)) || systems[0];
      selectedSystemId = String(activeSys.id);
      window.currentSoaSystemId = selectedSystemId;

      if (!container.dataset.loadedOnce || forceRefresh) {
        container.innerHTML = `
          <section class="readiness-card">
            <div class="meta-line">Loading live readiness metrics for <b>${escapeHtml(activeSys.name)}</b>...</div>
          </section>
        `;
      }

      const sysIdEnc = encodeURIComponent(selectedSystemId);
      const readinessData = await fetchJson(`/v1/systems/${sysIdEnc}/readiness-summary`);
      const fwMap = (readinessData && readinessData.frameworks) || {};
      const fwResponses = FRAMEWORKS.map((fw) => {
        const entry = fwMap[fw.key];
        return {
          fw,
          summary: entry ? entry.summary : null,
          release: entry ? entry.release : null,
        };
      });
      const raidRes = { summary: (readinessData && readinessData.raidSummary) || null };

      const totals = {
        totalControls: 0,
        compliant: 0,
        partiallyCompliant: 0,
        nonCompliant: 0,
        notApplicable: 0,
        notAssessed: 0,
        needsReview: 0,
      };

      for (const item of fwResponses) {
        if (!item.summary) continue;
        totals.totalControls += item.summary.totalControls || 0;
        totals.compliant += item.summary.compliant || 0;
        totals.partiallyCompliant += item.summary.partiallyCompliant || 0;
        totals.nonCompliant += item.summary.nonCompliant || 0;
        totals.notApplicable += item.summary.notApplicable || 0;
        totals.notAssessed += item.summary.notAssessed || 0;
        totals.needsReview += item.summary.needsReview || 0;
      }

      const applicableTotal = Math.max(0, totals.totalControls - totals.notApplicable);
      const readinessPct = applicableTotal > 0
        ? pct(totals.compliant + totals.partiallyCompliant * 0.5, applicableTotal)
        : 0;
      const assessedTotal = totals.totalControls - totals.notAssessed;
      const assessedPct = pct(assessedTotal, totals.totalControls);

      const raidSummary = raidRes && raidRes.summary ? raidRes.summary : { openCount: 0, highOrExtreme: 0, total: 0 };

      const wComp = pct(totals.compliant, totals.totalControls);
      const wPart = pct(totals.partiallyCompliant, totals.totalControls);
      const wNon = pct(totals.nonCompliant, totals.totalControls);
      const wNa = pct(totals.notApplicable, totals.totalControls);

      container.dataset.loadedOnce = '1';
      container.innerHTML = `
        <section class="readiness-card">
          <div class="readiness-head">
            <div class="readiness-head-left">
              <div class="readiness-eyebrow">&#9670; Live System Readiness &bull; ${escapeHtml(status.user.username)}</div>
              <div class="readiness-sys-row">
                <select id="snapSystemSelect" class="readiness-sys-select" aria-label="Select system">
                  ${systems.map((s) => `<option value="${s.id}" ${String(s.id) === selectedSystemId ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.classification)})</option>`).join('')}
                </select>
                <span class="badge original">${escapeHtml(activeSys.classification)}</span>
                <span class="meta-line">${assessedTotal.toLocaleString()} / ${totals.totalControls.toLocaleString()} controls assessed (${assessedPct}%)</span>
              </div>
            </div>
            <div class="readiness-actions">
              <button type="button" class="btn" id="snapRefreshBtn" title="Refresh live metrics">Refresh</button>
              <button type="button" class="btn" id="snapReportsBtn">Reports</button>
              <button type="button" class="btn primary" id="snapOpenSoaBtn">Open SoA &rarr;</button>
            </div>
          </div>

          <div class="readiness-kpis">
            <div class="readiness-kpi">
              <div class="readiness-kpi-val" style="color:var(--accent);">${readinessPct}%</div>
              <div class="readiness-kpi-lbl">Readiness Score</div>
            </div>
            <div class="readiness-kpi">
              <div class="readiness-kpi-val" style="color:#15803d;">${totals.compliant}</div>
              <div class="readiness-kpi-lbl">Compliant</div>
            </div>
            <div class="readiness-kpi">
              <div class="readiness-kpi-val" style="color:#a16207;">${totals.partiallyCompliant}</div>
              <div class="readiness-kpi-lbl">Partial</div>
            </div>
            <div class="readiness-kpi">
              <div class="readiness-kpi-val" style="color:#dc2626;">${totals.nonCompliant}</div>
              <div class="readiness-kpi-lbl">Non-Compliant</div>
            </div>
            <div class="readiness-kpi ${totals.needsReview > 0 ? 'warn' : ''}">
              <div class="readiness-kpi-val" style="color:${totals.needsReview > 0 ? '#b45309' : 'var(--muted)'};">${totals.needsReview}</div>
              <div class="readiness-kpi-lbl">Needs Re-Review</div>
            </div>
            <div class="readiness-kpi ${raidSummary.highOrExtreme > 0 ? 'danger' : ''}">
              <div class="readiness-kpi-val" style="color:${raidSummary.highOrExtreme > 0 ? '#dc2626' : 'var(--text)'};">${raidSummary.openCount}${raidSummary.highOrExtreme > 0 ? ` <span class="meta-line">(${raidSummary.highOrExtreme} High+)</span>` : ''}</div>
              <div class="readiness-kpi-lbl">Open RAID</div>
            </div>
          </div>

          <div class="seg-bar" title="Compliant: ${totals.compliant}, Partial: ${totals.partiallyCompliant}, Non-Compliant: ${totals.nonCompliant}, N/A: ${totals.notApplicable}, Unassessed: ${totals.notAssessed}">
            <div style="width:${wComp}%;background:#16a34a;"></div>
            <div style="width:${wPart}%;background:#eab308;"></div>
            <div style="width:${wNon}%;background:#dc2626;"></div>
            <div style="width:${wNa}%;background:#0284c7;"></div>
          </div>

          <div class="readiness-fw-grid">
            ${fwResponses.map(({ fw, summary }) => {
              if (!summary) return '';
              const fwApp = Math.max(0, summary.totalControls - summary.notApplicable);
              const fwPct = fwApp > 0 ? pct(summary.compliant + summary.partiallyCompliant * 0.5, fwApp) : 0;
              const fwAssessed = summary.totalControls - summary.notAssessed;
              return `
                <button type="button" class="readiness-fw-card" data-snap-fw="${escapeHtml(fw.key)}" title="Open ${escapeHtml(fw.label)} in GRC Workspace (SoA)">
                  <div class="readiness-fw-top">
                    <span class="readiness-fw-name">${escapeHtml(fw.label)}</span>
                    <span class="readiness-fw-pct">${fwPct}%</span>
                  </div>
                  <div class="mini-bar"><div class="mini-fill" style="width:${fwPct}%;"></div></div>
                  <div class="readiness-fw-meta">
                    <span>${fwAssessed} / ${summary.totalControls} assessed</span>
                    ${summary.needsReview > 0 ? `<span class="readiness-rev-tag">${summary.needsReview} review</span>` : ''}
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </section>
      `;

      document.getElementById('snapSystemSelect').addEventListener('change', (e) => {
        selectedSystemId = e.target.value;
        window.currentSoaSystemId = selectedSystemId;
        loadReadiness(true);
      });
      document.getElementById('snapRefreshBtn').addEventListener('click', () => loadReadiness(true));
      document.getElementById('snapReportsBtn').addEventListener('click', () => {
        if (window.switchGrcTab) window.switchGrcTab('reports');
      });
      document.getElementById('snapOpenSoaBtn').addEventListener('click', () => {
        if (window.switchGrcTab) window.switchGrcTab('soa');
      });
      container.querySelectorAll('[data-snap-fw]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const fwKey = btn.dataset.snapFw;
          if (window.openControlInSoa) {
            window.openControlInSoa({ framework: fwKey });
          } else if (window.switchGrcTab) {
            window.switchGrcTab('soa');
          }
        });
      });
    } catch (err) {
      // Silently keep Snapshot usable if API fails momentarily
      container.innerHTML = '';
    } finally {
      isLoading = false;
    }
  }

  window.initHomeReadiness = function () {
    loadReadiness(false);
  };
})();
