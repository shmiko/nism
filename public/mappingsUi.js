(function () {
  const { escapeHtml, fetchJson } = window.NismHelpers;
  const RELS = ['Equivalent', 'Supports', 'Partial', 'Related'];

  const mapState = { loaded: false, rows: [], byKey: new Map(), filterText: '' };

  function indexMappings(rows) {
    mapState.rows = rows || [];
    mapState.byKey = new Map();
    const add = (key, entry) => {
      if (!mapState.byKey.has(key)) mapState.byKey.set(key, []);
      mapState.byKey.get(key).push(entry);
    };
    for (const r of mapState.rows) {
      add(`${r.source_framework}:${r.source_id}`, {
        mappingId: r.id, rel: r.relationship, notes: r.notes,
        fw: r.target_framework, id: r.target_id, detail: r.targetDetail,
      });
      add(`${r.target_framework}:${r.target_id}`, {
        mappingId: r.id, rel: r.relationship, notes: r.notes,
        fw: r.source_framework, id: r.source_id, detail: r.sourceDetail,
      });
    }
  }

  async function ensureMappings(force) {
    if (mapState.loaded && !force) return;
    const data = await fetchJson('/v1/mappings?limit=2000');
    indexMappings(data.mappings || []);
    mapState.loaded = true;
    renderCrosswalkBox();
  }

  function renderCrosswalkBox() {
    const box = document.getElementById('soaMappingsBox');
    if (!box) return;
    const q = mapState.filterText.trim().toLowerCase();
    const filtered = mapState.rows.filter((r) => {
      if (!q) return true;
      return [r.source_framework, r.source_id, r.target_framework, r.target_id, r.relationship, r.notes]
        .filter(Boolean).join(' ').toLowerCase().indexOf(q) !== -1;
    });

    const trs = filtered.slice(0, 100).map((r) => `
      <tr style="border-bottom:1px solid #eaeef2;">
        <td style="padding:5px 8px;"><b>${escapeHtml(r.source_framework)}</b> ${escapeHtml(r.source_id)}</td>
        <td style="padding:5px 8px;"><span class="badge original">${escapeHtml(r.relationship)}</span></td>
        <td style="padding:5px 8px;"><b>${escapeHtml(r.target_framework)}</b> ${escapeHtml((r.targetDetail && r.targetDetail.label) || r.target_id)}</td>
        <td style="padding:5px 8px;color:var(--muted);">${escapeHtml(r.notes || '')}</td>
        <td style="padding:5px 8px;"><button class="btn map-box-del" data-mid="${r.id}" style="padding:2px 8px;color:#cf222e;">Delete</button></td>
      </tr>
    `).join('');

    const wasOpen = box.querySelector('details') && box.querySelector('details').open;
    box.innerHTML = `
      <div class="dash-box">
        <details ${wasOpen ? 'open' : ''}>
          <summary style="cursor:pointer;font-size:0.88rem;font-weight:600;">Cross-Framework Mappings (${mapState.rows.length} links)</summary>
          <div class="row" style="margin-top:8px;">
            <input type="text" id="mapBoxSearch" value="${escapeHtml(mapState.filterText)}" placeholder="Filter mappings (e.g. TECH-101, IA-2, MFA)..." style="max-width:340px;" />
            <span class="meta-line">Showing ${Math.min(filtered.length, 100)} of ${filtered.length}</span>
          </div>
          <div style="overflow-x:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:0.83rem;">
              <thead><tr style="text-align:left;border-bottom:1px solid var(--border);">
                <th style="padding:5px 8px;">Source</th><th>Relationship</th><th>Target</th><th>Notes</th><th></th>
              </tr></thead>
              <tbody>${trs || '<tr><td colspan="5" style="padding:8px;color:var(--muted);">No mappings match.</td></tr>'}</tbody>
            </table>
          </div>
        </details>
      </div>
    `;

    const searchInput = document.getElementById('mapBoxSearch');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        mapState.filterText = e.target.value;
        renderCrosswalkBox();
        const s2 = document.getElementById('mapBoxSearch');
        if (s2) { s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); }
      });
    }
    box.querySelectorAll('.map-box-del').forEach((btn) => btn.addEventListener('click', async () => {
      try {
        await fetchJson('/v1/mappings/' + btn.dataset.mid, { method: 'DELETE' });
        await ensureMappings(true);
        if (window.hydrateSoaMappings) window.hydrateSoaMappings();
      } catch (err) { window.alert('Delete failed: ' + err.message); }
    }));
  }

  function renderStrip(strip) {
    const fw = strip.dataset.mapFw;
    const id = strip.dataset.mapId;
    const links = mapState.byKey.get(`${fw}:${id}`) || [];

    const pills = links.map((l, i) => {
      const disp = (l.detail && l.detail.label) || l.id;
      return `
        <span class="map-pill" data-idx="${i}" title="${escapeHtml(l.notes || 'Click to preview linked control')}">
          <b>${escapeHtml(l.fw)} ${escapeHtml(disp)}</b>
          <span style="color:var(--muted);">(${escapeHtml(l.rel)})</span>
          <button class="map-del" data-mid="${l.mappingId}" title="Remove mapping">&times;</button>
        </span>
      `;
    }).join('');

    strip.innerHTML = `
      <div class="map-pills">
        <span style="font-weight:600;color:var(--muted);">Mapped:</span>
        ${pills || '<span class="meta-line">None yet</span>'}
        <button class="btn map-add-toggle" style="padding:2px 8px;font-size:0.78rem;">+ Link Control</button>
      </div>
      <div class="map-preview" style="display:none;"></div>
      <div class="map-form" style="display:none;">
        <select class="mf-fw">
          <option value="ISM">ISM</option>
          <option value="E8">E8 / ASD Essentials</option>
          <option value="PSPF">PSPF</option>
          <option value="NIST">NIST</option>
          <option value="AESCSF">AESCSF</option>
          <option value="FIPS">FIPS</option>
          <option value="DISP">DISP</option>
          <option value="NATO">NATO Standards</option>
          <option value="IRAP">IRAP (Australia)</option>
          <option value="SOC2">SOC 2 (Trust Services)</option>
          <option value="CPS234">APRA CPS 234 (InfoSec)</option>
          <option value="ISO">ISO 27001 / 27002 (ISMS)</option>
          <option value="ZTA">NIST SP 800-207 (Zero Trust)</option>
          <option value="ASVS">OWASP ASVS 5.0</option>
          <option value="CIS">CIS Controls v8</option>
        </select>
        <input type="text" class="mf-id" placeholder="Control ID (e.g. ISM-1402 or IA-2(1))" style="width:200px;" />
        <select class="mf-rel">${RELS.map((r) => `<option value="${r}">${r}</option>`).join('')}</select>
        <input type="text" class="mf-notes" placeholder="Notes (optional)" style="width:180px;" />
        <button class="btn primary mf-save" style="padding:4px 10px;">Save Link</button>
        <span class="mf-msg meta-line"></span>
      </div>
    `;

    // Default target framework dropdown to a different framework
    const fwSel = strip.querySelector('.mf-fw');
    fwSel.value = fw === 'ISM' ? 'NIST' : 'ISM';

    const preview = strip.querySelector('.map-preview');
    strip.querySelectorAll('.map-pill').forEach((pill) => {
      pill.addEventListener('click', (e) => {
        if (e.target.classList.contains('map-del')) return;
        const l = links[Number(pill.dataset.idx)];
        if (!l) return;
        const txt = l.detail
          ? `${l.fw} ${(l.detail.label || l.id)}${l.detail.title ? ' — ' + l.detail.title : ''}\n${l.detail.description}${l.notes ? '\n\nMapping Note: ' + l.notes : ''}`
          : `${l.fw} ${l.id} (not in currently loaded catalog)`;
        if (preview.style.display === 'block' && preview.dataset.openIdx === pill.dataset.idx) {
          preview.style.display = 'none';
        } else {
          preview.dataset.openIdx = pill.dataset.idx;
          preview.textContent = txt;
          preview.style.display = 'block';
        }
      });
    });

    strip.querySelectorAll('.map-del').forEach((btn) => btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        await fetchJson('/v1/mappings/' + btn.dataset.mid, { method: 'DELETE' });
        await ensureMappings(true);
        window.hydrateSoaMappings();
      } catch (err) { window.alert('Error: ' + err.message); }
    }));

    const form = strip.querySelector('.map-form');
    strip.querySelector('.map-add-toggle').addEventListener('click', () => {
      form.style.display = form.style.display === 'none' ? 'flex' : 'none';
    });

    strip.querySelector('.mf-save').addEventListener('click', async () => {
      const msg = strip.querySelector('.mf-msg');
      msg.textContent = 'Saving...';
      try {
        await fetchJson('/v1/mappings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source_framework: fw,
            source_id: id,
            target_framework: fwSel.value,
            target_id: strip.querySelector('.mf-id').value.trim(),
            relationship: strip.querySelector('.mf-rel').value,
            notes: strip.querySelector('.mf-notes').value.trim(),
          }),
        });
        await ensureMappings(true);
        window.hydrateSoaMappings();
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#cf222e';
      }
    });
  }

  window.hydrateSoaMappings = async function () {
    try {
      await ensureMappings(false);
      document.querySelectorAll('#soaList .map-strip').forEach(renderStrip);
    } catch (err) {
      console.error('Failed to load mappings:', err);
    }
  };
})();