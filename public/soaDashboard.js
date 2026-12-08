(function () {
  const { escapeHtml } = window.NismHelpers;

  function calcPct(items) {
    let compliant = 0, partial = 0, nonComp = 0, na = 0, notAssessed = 0;
    for (const c of items) {
      const st = c.assessment.status;
      if (st === 'Compliant') compliant += 1;
      else if (st === 'Partially Compliant') partial += 1;
      else if (st === 'Non-Compliant') nonComp += 1;
      else if (st === 'Not Applicable') na += 1;
      else notAssessed += 1;
    }
    const total = items.length;
    const applicable = total - na;
    const compPct = applicable > 0 ? Math.round((compliant / applicable) * 100) : 0;
    const assessedPct = total > 0 ? Math.round(((total - notAssessed) / total) * 100) : 0;
    return { total, compliant, partial, nonComp, na, notAssessed, applicable, compPct, assessedPct };
  }

  function segWidths(p) {
    if (!p.total) return [0, 0, 0, 0, 100];
    const pct = (n) => ((n / p.total) * 100).toFixed(2);
    return [pct(p.compliant), pct(p.partial), pct(p.nonComp), pct(p.na), pct(p.notAssessed)];
  }

  window.renderSoaDashboard = function (soaState) {
    const el = document.getElementById('soaDashboard');
    if (!el) return;
    const items = soaState.items || [];
    if (!items.length) { el.innerHTML = ''; return; }

    const overall = calcPct(items);
    const w = segWidths(overall);

    // Essential Eight ML1-ML3 cards (for ISM when maturity tags exist)
    let e8Html = '';
    if (soaState.framework === 'ISM') {
      const levels = ['ML1', 'ML2', 'ML3'];
      const cards = levels.map((ml) => {
        const subset = items.filter((c) => (c.maturityLevels || []).includes(ml));
        if (!subset.length) return '';
        const p = calcPct(subset);
        const active = soaState.maturityFilter === ml ? 'active' : '';
        return `
          <div class="e8-card ${active}" data-ml="${ml}" title="Click to filter by ${ml}">
            <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.88rem;">
              <span>Essential Eight ${ml}</span>
              <span>${p.compPct}%</span>
            </div>
            <div class="meta-line">${p.compliant}/${p.applicable} compliant (${p.nonComp} non-comp, ${p.notAssessed} unassessed)</div>
            <div class="mini-bar"><div class="mini-fill" style="width:${p.compPct}%;background:${p.compPct === 100 ? '#1a7f37' : '#0969da'};"></div></div>
          </div>
        `;
      }).join('');
      if (cards) {
        e8Html = `<div style="margin-top:10px;font-size:0.86rem;font-weight:600;">Essential Eight Readiness (click a card to filter)</div><div class="e8-grid">${cards}</div>`;
      }
    }

    // Group by Guideline / Domain / Family
    const groups = new Map();
    for (const c of items) {
      const key = c.guideline || 'Other';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(c);
    }
    const groupTitleMap = {
      PSPF: 'Domain',
      AESCSF: 'Domain',
      NIST: 'Family',
      E8: 'Strategy',
      FIPS: 'Standard',
      DISP: 'Pillar',
    };
    const groupTitle = groupTitleMap[soaState.framework] || 'Guideline';
    const famRows = Array.from(groups.entries()).map(([name, list]) => {
      const p = calcPct(list);
      return `
        <div class="fam-row" data-fam="${escapeHtml(name)}">
          <div style="display:flex;justify-content:space-between;gap:6px;">
            <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</span>
            <span><b>${p.compPct}%</b> (${p.compliant}/${p.applicable})</span>
          </div>
          <div class="mini-bar"><div class="mini-fill" style="width:${p.compPct}%;"></div></div>
        </div>
      `;
    }).join('');

    el.innerHTML = `
      <div class="dash-box">
        <div class="dash-head">
          <span>${escapeHtml(soaState.framework)} Compliance Progress: <b>${overall.compPct}%</b> Compliant (excluding N/A) &bull; <b>${overall.assessedPct}%</b> Assessed</span>
          <span class="meta-line">Green: Compliant | Amber: Partial | Red: Non-Compliant | Blue: N/A | Gray: Unassessed</span>
        </div>
        <div class="seg-bar">
          <div style="width:${w[0]}%;background:#1a7f37;" title="Compliant: ${overall.compliant}"></div>
          <div style="width:${w[1]}%;background:#bf8700;" title="Partial: ${overall.partial}"></div>
          <div style="width:${w[2]}%;background:#cf222e;" title="Non-Compliant: ${overall.nonComp}"></div>
          <div style="width:${w[3]}%;background:#0969da;" title="N/A: ${overall.na}"></div>
          <div style="width:${w[4]}%;background:#d0d7de;" title="Not Assessed: ${overall.notAssessed}"></div>
        </div>
        ${e8Html}
        <details style="margin-top:10px;">
          <summary style="cursor:pointer;font-size:0.86rem;font-weight:600;">Breakdown by ${groupTitle} (${groups.size})</summary>
          <div class="fam-grid">${famRows}</div>
        </details>
      </div>
    `;

    el.querySelectorAll('.e8-card').forEach((card) => card.addEventListener('click', () => {
      const ml = card.dataset.ml;
      if (window.toggleSoaMaturityFilter) window.toggleSoaMaturityFilter(ml);
    }));

    el.querySelectorAll('.fam-row').forEach((row) => row.addEventListener('click', () => {
      const gSel = document.getElementById('soaGuidelineFilter');
      gSel.value = gSel.value === row.dataset.fam ? '' : row.dataset.fam;
      gSel.dispatchEvent(new Event('change'));
    }));
  };
})();