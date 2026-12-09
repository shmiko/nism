(function () {
  const { fetchJson } = window.NismHelpers;

  window.initReportsTab = async function () {
    const el = document.getElementById('tab-reports');
    if (!window.currentSoaSystemId) {
      el.innerHTML = '<div class="empty">Sign in on the GRC Workspace (SoA) tab and select a system to generate a Compliance Report.</div>';
      return;
    }
    el.innerHTML = '<div class="empty">Generating Compliance Report...</div>';

    try {
      const sys = encodeURIComponent(window.currentSoaSystemId);
      const [ism, e8, pspf, nist, fips, aescsf, nato] = await Promise.all([
        fetchJson(`/v1/systems/${sys}/soa?framework=ISM`),
        fetchJson(`/v1/systems/${sys}/soa?framework=E8`),
        fetchJson(`/v1/systems/${sys}/soa?framework=PSPF`),
        fetchJson(`/v1/systems/${sys}/soa?framework=NIST`),
        fetchJson(`/v1/systems/${sys}/soa?framework=FIPS`),
        fetchJson(`/v1/systems/${sys}/soa?framework=AESCSF`),
        fetchJson(`/v1/systems/${sys}/soa?framework=NATO`),
      ]);

      el.innerHTML = `
        <div class="dash-card">
          <div class="dash-card-title">Executive Compliance Summary</div>
          <table class="raid-table">
            <thead><tr><th>Framework</th><th>Compliant</th><th>Partial</th><th>Non-Comp</th><th>N/A</th><th>Unassessed</th></tr></thead>
            <tbody>
              ${renderRow('ISM', ism.summary)}
              ${renderRow('ASD Essential Eight', e8.summary)}
              ${renderRow('PSPF', pspf.summary)}
              ${renderRow('NIST 800-53', nist.summary)}
              ${renderRow('FIPS', fips.summary)}
              ${renderRow('AESCSF (Energy)', aescsf.summary)}
              ${renderRow('NATO Standards', nato.summary)}
            </tbody>
          </table>
          <button class="btn primary" onclick="window.print()" style="margin-top:15px;">Print / Save as PDF Report</button>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="empty">Error loading reports: ${err.message}</div>`;
    }
  };

  function renderRow(name, s) {
    return `<tr><td><b>${name}</b></td><td>${s.compliant}</td><td>${s.partiallyCompliant}</td><td>${s.nonCompliant}</td><td>${s.notApplicable}</td><td>${s.notAssessed}</td></tr>`;
  }
})();