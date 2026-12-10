(function () {
  const { escapeHtml, highlightText, fetchJson } = window.NismHelpers;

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

  function overallFromSummary(soaState) {
    const s = soaState.summary;
    if (!s) return calcPct(soaState.items || []);
    const total = Number(s.totalControls) || 0;
    const compliant = Number(s.compliant) || 0;
    const partial = Number(s.partiallyCompliant) || 0;
    const nonComp = Number(s.nonCompliant) || 0;
    const na = Number(s.notApplicable) || 0;
    const notAssessed = Number(s.notAssessed) || 0;
    const applicable = Math.max(0, total - na);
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
    const overall = overallFromSummary(soaState);
    if (!overall.total) { el.innerHTML = ''; return; }
    const w = segWidths(overall);

    // Essential Eight ML1-ML3 cards (use server-wide maturitySummary when paginated)
    let e8Html = '';
    if (soaState.framework === 'ISM') {
      const levels = ['ML1', 'ML2', 'ML3'];
      const matSum = soaState.maturitySummary || null;
      const cards = levels.map((ml) => {
        let p;
        if (matSum && matSum[ml]) {
          const m = matSum[ml];
          if (!m.total) return '';
          const compPct = m.applicable > 0 ? Math.round((m.compliant / m.applicable) * 100) : 0;
          p = {
            compliant: m.compliant,
            applicable: m.applicable,
            nonComp: m.nonCompliant,
            notAssessed: m.notAssessed,
            compPct,
          };
        } else {
          const subset = (soaState.items || []).filter((c) => (c.maturityLevels || []).includes(ml));
          if (!subset.length) return '';
          p = calcPct(subset);
        }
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

    // Group by Guideline / Domain / Family (prefer full server-wide breakdown)
    let breakdown = Array.isArray(soaState.guidelineBreakdown) ? soaState.guidelineBreakdown : null;
    if (!breakdown) {
      const groups = new Map();
      for (const c of soaState.items || []) {
        const key = c.guideline || 'Other';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(c);
      }
      breakdown = Array.from(groups.entries()).map(([name, list]) => {
        const p = calcPct(list);
        return { name, compliant: p.compliant, applicable: p.applicable };
      });
    }

    const groupTitleMap = {
      PSPF: 'Domain',
      AESCSF: 'Domain',
      NIST: 'Family',
      E8: 'Strategy',
      FIPS: 'Standard',
      DISP: 'Pillar',
      IRAP: 'Stage',
      SOC2: 'TSC Series',
      CPS234: 'CPS 234 Part',
      ISO: 'Theme / Clause',
    };
    const groupTitle = groupTitleMap[soaState.framework] || 'Guideline';
    const famRows = breakdown.map((g) => {
      const compPct = g.applicable > 0 ? Math.round((g.compliant / g.applicable) * 100) : 0;
      return `
        <div class="fam-row" data-fam="${escapeHtml(g.name)}">
          <div style="display:flex;justify-content:space-between;gap:6px;">
            <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(g.name)}</span>
            <span><b>${compPct}%</b> (${g.compliant}/${g.applicable})</span>
          </div>
          <div class="mini-bar"><div class="mini-fill" style="width:${compPct}%;"></div></div>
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
          <summary style="cursor:pointer;font-size:0.86rem;font-weight:600;">Breakdown by ${groupTitle} (${breakdown.length})</summary>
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