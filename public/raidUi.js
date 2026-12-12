(function () {
  const { escapeHtml, fetchJson } = window.NismHelpers;
  const TYPES = ['Risk', 'Assumption', 'Issue', 'Dependency'];
  const SEVS = ['Low', 'Medium', 'High', 'Extreme'];
  const STATS = ['Open', 'In Progress', 'Mitigated', 'Accepted', 'Closed'];

  const rState = { systemId: '', summary: null, items: [], byCtrlKey: new Map(), filterType: '', filterStatus: '', search: '' };

  function indexItems(items) {
    rState.items = items || [];
    rState.byCtrlKey = new Map();
    for (const r of rState.items) {
      if (r.framework && r.control_id) {
        const k = `${r.framework}:${r.control_id}`.toUpperCase();
        if (!rState.byCtrlKey.has(k)) rState.byCtrlKey.set(k, []);
        rState.byCtrlKey.get(k).push(r);
      }
    }
  }

  async function loadRaidData(systemId) {
    if (!systemId) return;
    rState.systemId = systemId;
    try {
      const data = await fetchJson(`/v1/systems/${encodeURIComponent(systemId)}/raid`);
      rState.summary = data.summary;
      indexItems(data.items);
      renderRaidPanel();
      hydrateCardBadges();
    } catch (err) {
      console.error('Failed to load RAID:', err);
    }
  }

  function getFiltered() {
    const q = rState.search.trim().toLowerCase();
    return rState.items.filter((r) => {
      if (rState.filterType && r.raid_type !== rState.filterType) return false;
      if (rState.filterStatus && r.status !== rState.filterStatus) return false;
      if (q) {
        const hay = [r.title, r.description, r.mitigation, r.owner, r.control_id, r.framework, r.severity].filter(Boolean).join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderRaidPanel() {
    const box = document.getElementById('soaRaidBox');
    if (!box) return;
    const s = rState.summary || { total: 0, risks: 0, assumptions: 0, issues: 0, dependencies: 0, openCount: 0, highOrExtreme: 0 };
    const filtered = getFiltered();
    const wasOpen = box.querySelector('details') && box.querySelector('details').open;

    const trs = filtered.map((r) => {
      const tClass = escapeHtml(String(r.raid_type).toLowerCase());
      const ctrlTag = r.framework && r.control_id ? `<span class="badge original">${escapeHtml(r.framework)} ${escapeHtml(r.control_id)}</span>` : '<span class="meta-line">General</span>';
      return `
        <tr data-rid="${r.id}">
          <td style="white-space:nowrap;"><span class="raid-badge ${tClass}">${escapeHtml(r.raid_type)}</span></td>
          <td><b>${escapeHtml(r.title)}</b><div class="meta-line">${escapeHtml(r.description || '')}</div></td>
          <td style="white-space:nowrap;">${ctrlTag}</td>
          <td style="white-space:nowrap;">
            <select class="rf-sev" data-rid="${r.id}" style="padding:2px 4px;font-size:0.78rem;">
              ${SEVS.map((sv) => `<option value="${sv}" ${r.severity === sv ? 'selected' : ''}>${sv}</option>`).join('')}
            </select>
          </td>
          <td style="white-space:nowrap;">
            <select class="rf-stat" data-rid="${r.id}" style="padding:2px 4px;font-size:0.78rem;">
              ${STATS.map((st) => `<option value="${st}" ${r.status === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </td>
          <td style="white-space:nowrap;">${escapeHtml(r.owner || '-')}</td>
          <td style="white-space:nowrap;">${escapeHtml(r.due_date ? String(r.due_date).slice(0, 10) : '-')}</td>
          <td>
            <button class="btn del-raid-btn" data-rid="${r.id}" style="padding:2px 6px;color:#cf222e;" title="Delete item">&times;</button>
          </td>
        </tr>
      `;
    }).join('');

    box.innerHTML = `
      <div class="dash-box">
        <details ${wasOpen ? 'open' : ''}>
          <summary style="cursor:pointer;font-size:0.88rem;font-weight:600;">
            RAID Log (${s.total} items &bull; <span style="color:#cf222e;">${s.risks} Risks</span>, ${s.assumptions} Assumptions, <span style="color:#bf8700;">${s.issues} Issues</span>, ${s.dependencies} Dependencies &bull; ${s.openCount} Open)
          </summary>
          <div style="margin-top:10px;">
            <div class="row">
              <label class="inline" for="raidTypeFilter">Type:</label>
              <select id="raidTypeFilter">
                <option value="">All Types</option>
                ${TYPES.map((t) => `<option value="${t}" ${rState.filterType === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
              <label class="inline" for="raidStatusFilter">Status:</label>
              <select id="raidStatusFilter">
                <option value="">All Statuses</option>
                ${STATS.map((st) => `<option value="${st}" ${rState.filterStatus === st ? 'selected' : ''}>${st}</option>`).join('')}
              </select>
              <input type="text" id="raidSearch" value="${escapeHtml(rState.search)}" placeholder="Filter RAID by keyword, owner, or control..." style="max-width:260px;" />
              <button id="toggleNewRaidBtn" class="btn primary">+ Add RAID Item</button>
              <button id="exportRaidCsvBtn" class="btn">Export RAID CSV</button>
            </div>

            <div id="newRaidForm" style="display:none;padding:10px;margin-top:10px;border:1px dashed var(--border);border-radius:6px;background:#f6f8fa;">
              <div class="row">
                <select id="nrType">${TYPES.map((t) => `<option value="${t}">${t}</option>`).join('')}</select>
                <input type="text" id="nrTitle" placeholder="Title (e.g. MFA not yet enforced on legacy VPN)" style="flex:1;min-width:240px;" />
                <select id="nrSev">${SEVS.map((sv) => `<option value="${sv}" ${sv === 'Medium' ? 'selected' : ''}>${sv}</option>`).join('')}</select>
                <select id="nrStat">${STATS.map((st) => `<option value="${st}">${st}</option>`).join('')}</select>
              </div>
              <div class="row">
                <input type="text" id="nrOwner" placeholder="Owner" style="width:160px;" />
                <input type="date" id="nrDue" placeholder="Due Date" style="width:150px;" />
                <input type="text" id="nrCtrl" placeholder="Linked Control ID (optional, e.g. ISM-1402)" style="width:220px;" />
                <button id="saveNewRaidBtn" class="btn primary">Save Item</button>
                <span id="nrMsg" class="save-msg"></span>
              </div>
              <div class="row" style="margin-top:4px;">
                <textarea id="nrDesc" rows="2" placeholder="Description / impact..." style="width:100%;"></textarea>
                <textarea id="nrMit" rows="2" placeholder="Mitigation / action plan / acceptance notes..." style="width:100%;"></textarea>
              </div>
            </div>

            <div style="overflow-x:auto;">
              <table class="raid-table">
                <thead><tr><th>Type</th><th>Title / Description</th><th>Control</th><th>Severity</th><th>Status</th><th>Owner</th><th>Due</th><th></th></tr></thead>
                <tbody>${trs || '<tr><td colspan="8" style="padding:10px;text-align:center;color:var(--muted);">No RAID items match.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        </details>
      </div>
    `;

    document.getElementById('raidTypeFilter').addEventListener('change', (e) => { rState.filterType = e.target.value; renderRaidPanel(); });
    document.getElementById('raidStatusFilter').addEventListener('change', (e) => { rState.filterStatus = e.target.value; renderRaidPanel(); });
    document.getElementById('raidSearch').addEventListener('input', (e) => { rState.search = e.target.value; renderRaidPanel(); });
    document.getElementById('toggleNewRaidBtn').addEventListener('click', () => {
      const f = document.getElementById('newRaidForm');
      f.style.display = f.style.display === 'none' ? 'block' : 'none';
    });
    document.getElementById('saveNewRaidBtn').addEventListener('click', saveNewGeneralRaid);
    document.getElementById('exportRaidCsvBtn').addEventListener('click', exportRaidCsv);

    box.querySelectorAll('.rf-sev, .rf-stat').forEach((sel) => sel.addEventListener('change', async () => {
      const rid = sel.dataset.rid;
      const row = sel.closest('tr');
      await fetchJson(`/v1/systems/${encodeURIComponent(rState.systemId)}/raid/${encodeURIComponent(rid)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          severity: row.querySelector('.rf-sev').value,
          status: row.querySelector('.rf-stat').value,
        }),
      });
      await loadRaidData(rState.systemId);
    }));

    box.querySelectorAll('.del-raid-btn').forEach((btn) => btn.addEventListener('click', async () => {
      if (!window.confirm('Delete this RAID item?')) return;
      await fetchJson(`/v1/systems/${encodeURIComponent(rState.systemId)}/raid/${encodeURIComponent(btn.dataset.rid)}`, { method: 'DELETE' });
      await loadRaidData(rState.systemId);
    }));
  }

  async function saveNewGeneralRaid() {
    const msg = document.getElementById('nrMsg');
    const title = document.getElementById('nrTitle').value.trim();
    if (!title) { msg.textContent = 'Title is required.'; msg.style.color = '#cf222e'; return; }
    msg.textContent = 'Saving...';

    const fw = window.currentSoaFramework || 'ISM';
    const rawCtrl = document.getElementById('nrCtrl').value.trim();

    try {
      await fetchJson(`/v1/systems/${encodeURIComponent(rState.systemId)}/raid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raid_type: document.getElementById('nrType').value,
          title,
          severity: document.getElementById('nrSev').value,
          status: document.getElementById('nrStat').value,
          owner: document.getElementById('nrOwner').value.trim() || null,
          due_date: document.getElementById('nrDue').value || null,
          framework: rawCtrl ? fw : null,
          control_id: rawCtrl || null,
          description: document.getElementById('nrDesc').value.trim() || null,
          mitigation: document.getElementById('nrMit').value.trim() || null,
        }),
      });
      ['nrTitle', 'nrOwner', 'nrDue', 'nrCtrl', 'nrDesc', 'nrMit'].forEach((id) => { document.getElementById(id).value = ''; });
      document.getElementById('newRaidForm').style.display = 'none';
      await loadRaidData(rState.systemId);
    } catch (err) {
      msg.textContent = err.message;
      msg.style.color = '#cf222e';
    }
  }

  function hydrateCardBadges() {
    const fw = window.currentSoaFramework || 'ISM';
    document.querySelectorAll('#soaList .control-card').forEach((card) => {
      const cid = card.dataset.ctrl;
      const k = `${fw}:${cid}`.toUpperCase();
      const items = rState.byCtrlKey.get(k) || [];

      let badgeArea = card.querySelector('.card-raid-badges');
      if (!badgeArea) {
        badgeArea = document.createElement('span');
        badgeArea.className = 'card-raid-badges';
        badgeArea.style.display = 'inline-flex';
        badgeArea.style.gap = '4px';
        badgeArea.style.marginLeft = '6px';
        card.querySelector('.card-top').appendChild(badgeArea);
      }

      badgeArea.innerHTML = items.map((r) =>
        `<span class="raid-badge ${escapeHtml(String(r.raid_type).toLowerCase())}" title="${escapeHtml(r.title)} (${escapeHtml(r.status)})">${escapeHtml(r.raid_type)}: ${escapeHtml(r.severity)}</span>`
      ).join('');

      let quickBtn = card.querySelector('.btn-quick-raid');
      if (!quickBtn) {
        quickBtn = document.createElement('button');
        quickBtn.className = 'btn btn-quick-raid';
        quickBtn.textContent = '+ RAID';
        quickBtn.style.padding = '2px 7px';
        quickBtn.style.fontSize = '0.76rem';
        quickBtn.style.marginLeft = '6px';
        quickBtn.title = 'Log a Risk, Issue, or Assumption linked to this control';
        card.querySelector('.card-top').appendChild(quickBtn);

        const formDiv = document.createElement('div');
        formDiv.className = 'raid-quick-form';
        formDiv.style.display = 'none';
        card.appendChild(formDiv);

        quickBtn.addEventListener('click', () => {
          formDiv.style.display = formDiv.style.display === 'none' ? 'block' : 'none';
          if (formDiv.style.display === 'block' && !formDiv.innerHTML) {
            renderInlineRaidForm(formDiv, fw, cid);
          }
        });
      }
    });
  }

  function renderInlineRaidForm(container, fw, cid) {
    container.innerHTML = `
      <div class="row">
        <select class="q-type">${TYPES.map((t) => `<option value="${t}">${t}</option>`).join('')}</select>
        <input type="text" class="q-title" placeholder="Title (e.g. Risk: legacy system cannot support MFA)" style="flex:1;" />
        <select class="q-sev">${SEVS.map((s) => `<option value="${s}" ${s === 'High' ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <input type="text" class="q-owner" placeholder="Owner" style="width:130px;" />
        <input type="date" class="q-due" style="width:140px;" />
      </div>
      <div class="row" style="margin-top:4px;">
        <textarea class="q-mit" rows="1" placeholder="Mitigation / action plan..." style="width:100%;"></textarea>
      </div>
      <div class="row" style="margin-top:4px;">
        <button class="btn primary q-save">Save RAID Link</button>
        <span class="q-msg meta-line"></span>
      </div>
    `;

    container.querySelector('.q-save').addEventListener('click', async () => {
      const msg = container.querySelector('.q-msg');
      const title = container.querySelector('.q-title').value.trim();
      if (!title) { msg.textContent = 'Title required'; msg.style.color = '#cf222e'; return; }
      msg.textContent = 'Saving...';
      try {
        await fetchJson(`/v1/systems/${encodeURIComponent(rState.systemId)}/raid`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system_id: rState.systemId,
            framework: fw,
            control_id: cid,
            raid_type: container.querySelector('.q-type').value,
            title,
            severity: container.querySelector('.q-sev').value,
            status: 'Open',
            owner: container.querySelector('.q-owner').value.trim() || null,
            due_date: container.querySelector('.q-due').value || null,
            mitigation: container.querySelector('.q-mit').value.trim() || null,
          }),
        });
        container.style.display = 'none';
        container.innerHTML = '';
        await loadRaidData(rState.systemId);
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#cf222e';
      }
    });
  }

  function exportRaidCsv() {
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
    const lines = ['ID,Type,Severity,Status,Framework,ControlID,Title,Owner,DueDate,Description,Mitigation,Created'];
    getFiltered().forEach((r) => {
      lines.push([r.id, r.raid_type, r.severity, r.status, r.framework, r.control_id, r.title, r.owner, r.due_date ? String(r.due_date).slice(0, 10) : '', r.description, r.mitigation, r.created_at].map(esc).join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `raid-log-system-${rState.systemId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  window.initRaidForSystem = async function (systemId, framework) {
    window.currentSoaFramework = framework;
    await loadRaidData(systemId);
  };
  window.refreshRaidCardBadges = function () {
    hydrateCardBadges();
  };
  window.clearRaidUi = function () {
    rState.items = [];
    rState.byCtrlKey = new Map();
    const box = document.getElementById('soaRaidBox');
    if (box) box.innerHTML = '';
  };
})();