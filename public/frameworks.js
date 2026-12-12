(function () {
  const { escapeHtml, fetchJson } = window.NismHelpers;

  window.initFrameworkTab = async function (fw, containerId) {
    const el = document.getElementById(containerId);
    el.innerHTML = '<div class="empty">Loading...</div>';
    try {
      const data = await fetchJson('/v1/' + fw.toLowerCase() + '/requirements');
      el.innerHTML = `
        <table class="raid-table">
          <thead><tr><th>ID</th><th>Title</th><th>Description</th></tr></thead>
          <tbody>
            ${(data.results || data.requirements).map(r => `
              <tr><td>${escapeHtml(r.id)}</td><td>${escapeHtml(r.title)}</td><td>${escapeHtml(r.description)}</td></tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } catch (err) {
      el.innerHTML = `<div class="empty">Error: ${escapeHtml(err.message)}</div>`;
    }
  };
})();