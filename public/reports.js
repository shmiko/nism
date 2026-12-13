(function () {
  const { escapeHtml, fetchJson } = window.NismHelpers;

  const FRAMEWORK_ROWS = [
    { key: 'ISM', label: 'ISM' },
    { key: 'E8', label: 'ASD Essential Eight / Essentials' },
    { key: 'PSPF', label: 'PSPF' },
    { key: 'NIST', label: 'NIST 800-53' },
    { key: 'DISP', label: 'DISP' },
    { key: 'FIPS', label: 'FIPS' },
    { key: 'AESCSF', label: 'AESCSF (Energy)' },
    { key: 'NATO', label: 'NATO Standards' },
    { key: 'IRAP', label: 'IRAP (Australia)' },
    { key: 'SOC2', label: 'SOC 2 (Trust Services)' },
    { key: 'CPS234', label: 'APRA CPS 234 (InfoSec)' },
    { key: 'ISO', label: 'ISO 27001 / 27002 (ISMS)' },
    { key: 'ZTA', label: 'NIST SP 800-207 (Zero Trust Architecture)' },
    { key: 'ASVS', label: 'OWASP ASVS 5.0 (Application Security Verification Standard)' },
    { key: 'CIS', label: 'CIS Controls v8 (18 Critical Security Controls)' },
  ];

  window.initReportsTab = async function () {
    const el = document.getElementById('tab-reports');
    if (!window.currentSoaSystemId) {
      el.innerHTML = '<div class="empty">Sign in on the GRC Workspace (SoA) tab and select a system to generate a Compliance Report.</div>';
      return;
    }
    el.innerHTML = '<div class="empty">Generating Compliance Report...</div>';

    try {
      const sys = encodeURIComponent(window.currentSoaSystemId);
      const data = await fetchJson(`/v1/systems/${sys}/readiness-summary`);
      const frameworks = data.frameworks || {};
      const sysName = data.system ? `${data.system.name} (${data.system.classification})` : `System #${window.currentSoaSystemId}`;

      el.innerHTML = `
        <div class="dash-card">
          <div class="dash-card-title">Executive Compliance Summary &mdash; ${escapeHtml(sysName)}</div>
          <table class="raid-table">
            <thead><tr><th>Framework</th><th>Compliant</th><th>Partial</th><th>Non-Comp</th><th>N/A</th><th>Unassessed</th></tr></thead>
            <tbody>
              ${FRAMEWORK_ROWS.map((row) => renderRow(row.label, frameworks[row.key] && frameworks[row.key].summary)).join('')}
            </tbody>
          </table>
          <button class="btn primary" id="reportPrintBtn" style="margin-top:15px;">Print / Save as PDF Report</button>
        </div>
      `;
      document.getElementById('reportPrintBtn').addEventListener('click', () => window.print());
    } catch (err) {
      el.innerHTML = `<div class="empty">Error loading reports: ${escapeHtml(err.message)}</div>`;
    }
  };

  function renderRow(name, s) {
    if (!s) {
      return `<tr><td><b>${escapeHtml(name)}</b></td><td colspan="5" style="color:var(--muted);">Unavailable</td></tr>`;
    }
    return `<tr><td><b>${escapeHtml(name)}</b></td><td>${Number(s.compliant) || 0}</td><td>${Number(s.partiallyCompliant) || 0}</td><td>${Number(s.nonCompliant) || 0}</td><td>${Number(s.notApplicable) || 0}</td><td>${Number(s.notAssessed) || 0}</td></tr>`;
  }
})();