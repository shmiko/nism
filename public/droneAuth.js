(function () {
  const API_BASE = window.API_BASE || '';

  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  try { localStorage.removeItem('nism_auth_token'); } catch (e) { /* older pages kept the token here */ }

  async function fetchJson(path, opts) {
    const options = Object.assign({}, opts);
    const headers = Object.assign({}, options.headers || {});
    headers['X-NISM-Session'] = 'cookie'; // the session is an HttpOnly cookie (see auth.js)
    const token = localStorage.getItem('nism_signed_in');
    options.headers = headers;
    options.credentials = 'same-origin';

    const res = await fetch(API_BASE + path, options);
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (e) {
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 120) || 'Empty response'}`);
    }
    if (res.status === 401 && token && path.indexOf('/v1/auth/login') !== 0) {
      localStorage.removeItem('nism_signed_in');
      onSessionExpired();
    }
    if (!res.ok) {
      const err = new Error(data.error || ('HTTP ' + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // The session ran out (15 minutes idle or 12 hours after sign-in) or was signed out elsewhere: go back to the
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
        if (res.mfa_enrolment_required) {
          msg.textContent = 'Your account needs multi-factor sign-in. Set it up on the ';
          const link = document.createElement('a');
          link.href = API_BASE + '/ui';
          link.textContent = 'main GRC page';
          msg.append(link, ' first.');
          msg.style.color = '#9a6700';
          return;
        }
        if (res.mfa_required) return renderMfaStep(res.mfa_token);
        localStorage.setItem('nism_signed_in', '1');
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

  // Second sign-in step: a code from the authenticator app, or a recovery code.
  function renderMfaStep(mfaToken) {
    const area = document.getElementById('droneAuthArea');
    area.innerHTML = `
      <fieldset style="max-width:440px;">
        <legend>Multi-factor sign-in</legend>
        <p class="meta-line" style="margin-top:0;">Enter the 6-digit code from your authenticator app, or one of your recovery codes.</p>
        <div class="row"><input type="text" id="dMfaCode" placeholder="123456" inputmode="numeric" autocomplete="one-time-code" maxlength="20" style="width:100%;padding:6px 10px;border:1px solid var(--border);border-radius:6px;" /></div>
        <div class="row"><button id="dMfaBtn" class="btn primary">Verify</button><button id="dMfaCancel" class="btn">Cancel</button><span id="dAuthMsg" class="save-msg"></span></div>
      </fieldset>
    `;
    const input = document.getElementById('dMfaCode');
    input.focus();
    const verify = async () => {
      const msg = document.getElementById('dAuthMsg');
      msg.textContent = 'Checking...';
      try {
        const res = await fetchJson('/v1/auth/login/mfa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mfa_token: mfaToken, code: input.value.trim() }),
        });
        localStorage.setItem('nism_signed_in', '1');
        expiredShown = false;
        await initDroneAuth();
      } catch (err) {
        if (err.data && err.data.code === 'mfa_expired') {
          renderLogin();
          const m = document.getElementById('dAuthMsg');
          m.textContent = err.message;
          m.style.color = '#cf222e';
          return;
        }
        msg.textContent = err.message;
        msg.style.color = '#cf222e';
      }
    };
    document.getElementById('dMfaBtn').addEventListener('click', verify);
    document.getElementById('dMfaCancel').addEventListener('click', renderLogin);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') verify(); });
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
      localStorage.removeItem('nism_signed_in');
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