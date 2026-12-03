(function () {
  const { fetchJson } = window.DroneHelpers;

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let cur = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"' && text[i + 1] === '"') { cur += '"'; i += 1; }
        else if (ch === '"') inQuotes = false;
        else cur += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') { row.push(cur); cur = ''; }
        else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && text[i + 1] === '\n') i += 1;
          row.push(cur);
          if (row.some((cell) => cell.trim() !== '')) rows.push(row);
          row = [];
          cur = '';
        } else cur += ch;
      }
    }
    row.push(cur);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
    return rows;
  }

  window.bindDroneImporter = function (onImported) {
    document.getElementById('addCtrlBtn').addEventListener('click', async () => {
      const msg = document.getElementById('addCtrlMsg');
      msg.textContent = 'Adding...';
      try {
        const res = await fetchJson('/v1/drone/controls/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shared: true,
            controls: [{
              control_code: document.getElementById('ncCode').value.trim(),
              source: document.getElementById('ncSource').value,
              category: document.getElementById('ncCat').value.trim() || 'Operational Procedures',
              title: document.getElementById('ncTitle').value.trim(),
              description: document.getElementById('ncDesc').value.trim(),
              guidance: document.getElementById('ncGuid').value.trim(),
            }],
          }),
        });
        msg.textContent = `Added (${res.imported})!`;
        msg.style.color = '#116329';
        ['ncCode', 'ncTitle', 'ncDesc', 'ncGuid'].forEach((id) => { document.getElementById(id).value = ''; });
        if (onImported) await onImported();
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#cf222e';
      }
    });

    document.getElementById('csvFileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { document.getElementById('csvPasteBox').value = reader.result || ''; };
      reader.readAsText(file);
    });

    document.getElementById('importCsvBtn').addEventListener('click', async () => {
      const msg = document.getElementById('importMsg');
      const raw = document.getElementById('csvPasteBox').value.trim();
      if (!raw) { msg.textContent = 'Paste CSV rows or select a file first.'; return; }

      const rows = parseCsv(raw);
      if (rows.length < 2) { msg.textContent = 'Need header row + at least 1 data row.'; return; }

      const headers = rows[0].map((h) => h.trim().toLowerCase());
      const idx = (names) => headers.findIndex((h) => names.includes(h));
      const iCode = idx(['control_code', 'code', 'clause', 'id']);
      const iSrc = idx(['source', 'framework', 'standard']);
      const iCat = idx(['category', 'domain', 'section']);
      const iTitle = idx(['title', 'name']);
      const iDesc = idx(['description', 'requirement', 'text']);
      const iGuid = idx(['guidance', 'notes']);

      if (iCode === -1 || iDesc === -1) {
        msg.textContent = 'CSV must include control_code and description columns.';
        msg.style.color = '#cf222e';
        return;
      }

      const controls = rows.slice(1).map((r) => ({
        control_code: r[iCode] || '',
        source: iSrc !== -1 ? r[iSrc] : 'ISO 21384-3',
        category: iCat !== -1 ? r[iCat] : 'Operational Procedures',
        title: iTitle !== -1 ? r[iTitle] : '',
        description: r[iDesc] || '',
        guidance: iGuid !== -1 ? r[iGuid] : '',
      })).filter((c) => c.control_code && c.description);

      msg.textContent = `Importing ${controls.length}...`;
      try {
        const res = await fetchJson('/v1/drone/controls/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shared: true, controls }),
        });
        msg.textContent = `Imported ${res.imported} control(s)!`;
        msg.style.color = '#116329';
        if (onImported) await onImported();
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#cf222e';
      }
    });
  };
})();