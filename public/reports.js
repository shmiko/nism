(function () {
  const { fetchJson } = window.NismHelpers;

  window.initReportsTab = async function () {
    const el = document.getElementById('tab-reports');
    el.innerHTML = '<div class="empty">Generating Compliance Report...</div>';

    try {
      // Fetch data for all frameworks
      const [ism, pspf, nist] = await Promise.all([
        fetchJson('/v1/systems/' + encodeURIComponent(window.currentSoaSystemId) + '/soa?framework=ISM'),
        fetchJson('/v1/systems/' + encodeURIComponent(window.currentSoaSystemId) + '/soa?framework=PSPF'),
        fetchJson('/v1/systems/' + encodeURIComponent(window.currentSoaSystemId) + '/soa?framework=NIST')
      ]);

      el.innerHTML = `
        <div class="dash-card">
          <div class="dash-card-title">Executive Compliance Summary</div>
          <table class="raid-table">
            <thead><tr><th>Framework</th><th>Compliant</th><th>Partial</th><th>Non-Comp</th><th>N/A</th><th>Unassessed</th></tr></thead>
            <tbody>
              ${renderRow('ISM', ism.summary)}
              ${renderRow('PSPF', pspf.summary)}
              ${renderRow('NIST 800-53', nist.summary)}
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