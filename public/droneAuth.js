(function () {
  const API_BASE = window.API_BASE || '';

  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function fetchJson(path, opts) {
    const options = Object.assign({}, opts);
    const headers = Object.assign({}, options.headers || {});
    const token = localStorage.getItem('nism_auth_token');
    if (token && !headers['Authorization']) headers['Authorization'] = 'Bearer ' + token;
    options.headers = headers;

    const res = await fetch(API_BASE + path, options);
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (e) {
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 120) || 'Empty response'}`);
    }
    if (res.status === 401 && token && path.indexOf('/v1/auth/login') !== 0) {
      localStorage.removeItem('nism_auth_token');
      onSessionExpired();
    }
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }

  // The session ran out (60 minutes idle) or was signed out elsewhere: go back to the
  // sign-in form once, with a message, instead of leaving a workspace that only errors.
  let expiredShown = false;
  function onSessionExpired() {
    if (expiredShown) return;
    expiredShown = true;
    if (window.resetDroneWorkspace) window.resetDroneWorkspace();
    renderLogin();
    const msg = document.getElementById('dAuthMsg');
    if (msg) {
      msg.textContent = 'Your session has expired. Please sign in again.';
      msg.style.color = '#9a6700';
    }
  }

  function renderLogin() {
    document.getElementById('droneWorkspace').style.display = 'none';
    const area = document.getElementById('droneAuthArea');
    area.innerHTML = `
      <fieldset style="max-width:440px;">
        <legend>Sign In to Drone Security Compliance</legend>
        <p class="meta-line" style="margin-top:0;">Use your GRC user account to manage your UAS fleet and assessments.</p>
        <div class="row"><input type="text" id="dLoginUser" placeholder="Username" style="width:100%;" /></div>
        <div class="row"><input type="password" id="dLoginPass" placeholder="Password" style="width:100%;padding:6px 10px;border:1px solid var(--border);border-radius:6px;" /></div>
        <div class="row"><button id="dLoginBtn" class="btn primary">Sign In</button><span id="dAuthMsg" class="save-msg"></span></div>
      </fieldset>
    `;
    const submit = async () => {
      const msg = document.getElementById('dAuthMsg');
      msg.textContent = 'Signing in...';
      try {
        const res = await fetchJson('/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: document.getElementById('dLoginUser').value.trim(),
            password: document.getElementById('dLoginPass').value,
          }),
        });
        localStorage.setItem('nism_auth_token', res.token);
        expiredShown = false;
        await initDroneAuth();
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#cf222e';
      }
    };
    document.getElementById('dLoginBtn').addEventListener('click', submit);
    document.getElementById('dLoginPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  }

  function renderUserBar(user) {
    document.getElementById('droneWorkspace').style.display = 'block';
    const area = document.getElementById('droneAuthArea');
    area.innerHTML = `
      <fieldset>
        <div class="row" style="justify-content:space-between;">
          <div>Signed in as <b>${escapeHtml(user.username)}</b> <span class="badge original">${escapeHtml(user.role)}</span></div>
          <div><button id="dLogoutBtn" class="btn">Sign Out</button></div>
        </div>
      </fieldset>
    `;
    document.getElementById('dLogoutBtn').addEventListener('click', async () => {
      try { await fetchJson('/v1/auth/logout', { method: 'POST' }); } catch (e) {}
      localStorage.removeItem('nism_auth_token');
      if (window.resetDroneWorkspace) window.resetDroneWorkspace();
      await initDroneAuth();
    });
  }

  async function initDroneAuth() {
    try {
      const status = await fetchJson('/v1/auth/status');
      if (status.needsSetup) {
        document.getElementById('droneAuthArea').innerHTML = `<div class="dash-box">Please create the initial Admin account on the <a href="${API_BASE}/ui">main GRC page</a> first.</div>`;
        return;
      }
      if (!status.authenticated || !status.user) {
        renderLogin();
        return;
      }
      renderUserBar(status.user);
      if (window.loadDroneWorkspace) await window.loadDroneWorkspace(status.user);
    } catch (err) {
      document.getElementById('droneWorkspace').style.display = 'none';
      document.getElementById('droneAuthArea').innerHTML = `<div class="dash-box" style="color:#b91c1c;">Failed to check authentication status: ${escapeHtml(err.message)}</div>`;
    }
  }

  window.DroneHelpers = { escapeHtml, fetchJson, initDroneAuth };
})();