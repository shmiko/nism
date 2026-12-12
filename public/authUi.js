(function () {
  const { escapeHtml, fetchJson } = window.NismHelpers;
  let currentUser = null;
  let showUsersPanel = false;

  function setToken(token) {
    if (token) localStorage.setItem('nism_auth_token', token);
    else localStorage.removeItem('nism_auth_token');
  }

  function renderSetupCard(tokenRequired) {
    const ws = document.getElementById('soaWorkspace');
    if (ws) ws.style.display = 'none';
    const area = document.getElementById('soaAuthArea');
    if (!area) return;

    area.innerHTML = `
      <fieldset style="max-width:480px;">
        <legend>First-Time Admin Setup</legend>
        <p class="meta-line" style="margin-top:0;">Create the initial Admin account. Any existing systems in MySQL will be assigned to this account.</p>
        <div class="row">
          <input type="text" id="setupUser" placeholder="Admin username" style="width:100%;" />
        </div>
        <div class="row">
          <input type="password" id="setupPass" placeholder="Password (at least 15 characters)" style="width:100%;padding:6px 10px;border:1px solid var(--border);border-radius:6px;" />
        </div>
        ${tokenRequired ? `
        <div class="row">
          <input type="password" id="setupToken" placeholder="Setup token (SETUP_TOKEN on the server)" autocomplete="off" style="width:100%;padding:6px 10px;border:1px solid var(--border);border-radius:6px;" />
        </div>` : ''}
        <div class="row">
          <button id="setupBtn" class="btn primary">Create Admin Account</button>
          <span id="authMsg" class="save-msg"></span>
        </div>
      </fieldset>
    `;

    document.getElementById('setupBtn').addEventListener('click', async () => {
      const msg = document.getElementById('authMsg');
      msg.textContent = 'Creating...';
      try {
        const res = await fetchJson('/v1/auth/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: document.getElementById('setupUser').value.trim(),
            password: document.getElementById('setupPass').value,
            setupToken: tokenRequired ? document.getElementById('setupToken').value.trim() : undefined,
          }),
        });
        setToken(res.token);
        await window.initAuthAndSoa();
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#a40e26';
      }
    });
  }

  function renderLoginCard() {
    const ws = document.getElementById('soaWorkspace');
    if (ws) ws.style.display = 'none';
    const area = document.getElementById('soaAuthArea');
    if (!area) return;

    area.innerHTML = `
      <fieldset style="max-width:440px;">
        <legend>Sign In to GRC Workspace</legend>
        <p class="meta-line" style="margin-top:0;">Sign in to view and edit your isolated Systems and Statements of Applicability.</p>
        <div class="row">
          <input type="text" id="loginUser" placeholder="Username" style="width:100%;" />
        </div>
        <div class="row">
          <input type="password" id="loginPass" placeholder="Password" style="width:100%;padding:6px 10px;border:1px solid var(--border);border-radius:6px;" />
        </div>
        <div class="row">
          <button id="loginBtn" class="btn primary">Sign In</button>
          <span id="authMsg" class="save-msg"></span>
        </div>
        <p class="meta-line" style="margin:4px 0 0;">Sessions end after 15 minutes without activity, and 12 hours after sign-in. Repeated failed sign-ins lock the account for a while; an admin can unlock it.</p>
      </fieldset>
    `;

    const doLogin = async () => {
      const msg = document.getElementById('authMsg');
      msg.textContent = 'Signing in...';
      msg.style.color = '#656d76';
      try {
        const res = await fetchJson('/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: document.getElementById('loginUser').value.trim(),
            password: document.getElementById('loginPass').value,
          }),
        });
        setToken(res.token);
        await window.initAuthAndSoa();
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#a40e26';
      }
    };

    document.getElementById('loginBtn').addEventListener('click', doLogin);
    document.getElementById('loginPass').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doLogin();
    });
  }

  async function toggleSecurityLog() {
    const box = document.getElementById('securityLogBox');
    const btn = document.getElementById('securityLogBtn');
    if (!box || !btn) return;
    if (box.style.display !== 'none') {
      box.style.display = 'none';
      box.innerHTML = '';
      btn.textContent = 'Show Security Log';
      return;
    }
    box.style.display = 'block';
    btn.textContent = 'Hide Security Log';
    box.innerHTML = '<div class="meta-line">Loading security log...</div>';
    try {
      const data = await fetchJson('/v1/auth/security-events?limit=200');
      const events = data.events || [];
      if (!events.length) {
        box.innerHTML = '<div class="meta-line">No security events recorded yet.</div>';
        return;
      }
      const rows = events.map((e) => `
        <tr style="border-bottom:1px solid var(--border);">
          <td style="padding:4px 8px;white-space:nowrap;">${escapeHtml(String(e.occurred_at || '').replace('T', ' ').slice(0, 19))}</td>
          <td style="padding:4px 8px;">${escapeHtml(e.event)}</td>
          <td style="padding:4px 8px;color:${e.outcome === 'failure' ? '#a40e26' : 'inherit'};">${escapeHtml(e.outcome)}</td>
          <td style="padding:4px 8px;">${escapeHtml(e.username || '')}</td>
          <td style="padding:4px 8px;">${escapeHtml(e.ip || '')}</td>
          <td style="padding:4px 8px;font-size:0.8rem;">${escapeHtml(e.detail ? JSON.stringify(e.detail) : '')}</td>
        </tr>
      `).join('');
      box.innerHTML = `
        <div style="max-height:360px;overflow:auto;margin-top:8px;">
          <table style="width:100%;border-collapse:collapse;font-size:0.82rem;">
            <thead><tr style="text-align:left;border-bottom:1px solid var(--border);">
              <th style="padding:4px 8px;">When (server time)</th><th>Event</th><th>Outcome</th><th>User</th><th>IP</th><th>Detail</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div class="meta-line">Newest 200 events. The same events are written to the app log as [security] lines.</div>
      `;
    } catch (err) {
      box.innerHTML = `<div class="meta-line" style="color:#a40e26;">${escapeHtml(err.message || 'Could not load the security log.')}</div>`;
    }
  }

  async function renderAdminUsers() {
    const box = document.getElementById('adminUsersBox');
    if (!box) return;
    if (!showUsersPanel) { box.style.display = 'none'; return; }

    box.style.display = 'block';
    box.innerHTML = '<div class="meta-line">Loading users...</div>';
    try {
      const data = await fetchJson('/v1/auth/users');
      const rows = (data.users || []).map((u) => `
        <tr>
          <td style="padding:6px 8px;">${escapeHtml(u.username)}</td>
          <td style="padding:6px 8px;">${escapeHtml(u.role)}</td>
          <td style="padding:6px 8px;">${u.is_active ? 'Active' : 'Disabled'}${u.locked ? ` <span class="badge" style="background:#fff8c5;color:#9a6700;" title="Sign-in locked after repeated failed attempts">Locked ${Number(u.locked_minutes_left) || 1} min</span>` : ''}</td>
          <td style="padding:6px 8px;">
            ${u.id !== currentUser.id ? `<button class="btn toggle-user-btn" data-uid="${u.id}" data-active="${u.is_active ? 0 : 1}">${u.is_active ? 'Disable' : 'Enable'}</button>` : '<span class="meta-line">(You)</span>'}
            <button class="btn reset-pw-btn" data-uid="${u.id}">Reset Password</button>
            ${u.locked ? `<button class="btn unlock-user-btn" data-uid="${u.id}">Unlock</button>` : ''}
          </td>
        </tr>
      `).join('');

      box.innerHTML = `
        <div style="padding-top:10px;border-top:1px dashed var(--border);">
          <div class="row">
            <input type="text" id="newUserName" placeholder="New username" style="max-width:180px;" />
            <input type="password" id="newUserPass" placeholder="Password (15+ characters)" style="padding:6px 10px;border:1px solid var(--border);border-radius:6px;max-width:180px;" />
            <select id="newUserRole" style="max-width:100px;"><option value="user">user</option><option value="admin">admin</option></select>
            <button id="createUserBtn" class="btn primary">Create User</button>
            <button id="syncIsmBtn" class="btn" title="Check GitHub for new ISM releases">Sync ISM from GitHub</button>
            <span id="adminMsg" class="save-msg"></span>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:0.86rem;margin-top:8px;">
            <thead><tr style="text-align:left;border-bottom:1px solid var(--border);">
              <th style="padding:6px 8px;">Username</th><th>Role</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="row" style="margin-top:10px;">
            <button id="securityLogBtn" class="btn" title="Sign-ins, lockouts, admin actions and refused access">Show Security Log</button>
          </div>
          <div id="securityLogBox" style="display:none;"></div>
        </div>
      `;

      document.getElementById('securityLogBtn').addEventListener('click', toggleSecurityLog);

      document.getElementById('createUserBtn').addEventListener('click', async () => {
        const msg = document.getElementById('adminMsg');
        try {
          await fetchJson('/v1/auth/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: document.getElementById('newUserName').value.trim(),
              password: document.getElementById('newUserPass').value,
              role: document.getElementById('newUserRole').value,
            }),
          });
          await renderAdminUsers();
        } catch (err) {
          msg.textContent = err.message;
          msg.style.color = '#a40e26';
        }
      });

      const syncBtn = document.getElementById('syncIsmBtn');
      if (syncBtn) {
        syncBtn.addEventListener('click', async () => {
          const msg = document.getElementById('adminMsg');
          msg.textContent = 'Checking GitHub releases...';
          msg.style.color = '#64748b';
          try {
            const res = await fetchJson('/v1/admin/sync-ism?max=4', { method: 'POST' });
            msg.textContent = `Sync complete! Downloaded ${res.result.totalDownloaded} new release(s). Active: ${res.activeReleases.join(', ')}`;
            msg.style.color = '#15803d';
          } catch (err) {
            msg.textContent = 'Sync failed: ' + err.message;
            msg.style.color = '#b91c1c';
          }
        });
      }

      box.querySelectorAll('.toggle-user-btn').forEach((btn) => btn.addEventListener('click', async () => {
        await fetchJson('/v1/auth/users/' + btn.dataset.uid, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_active: btn.dataset.active === '1' }),
        });
        await renderAdminUsers();
      }));

      box.querySelectorAll('.reset-pw-btn').forEach((btn) => btn.addEventListener('click', async () => {
        const pw = window.prompt('Enter a new password (at least 15 characters; a few unrelated words work well):');
        if (!pw) return;
        try {
          await fetchJson('/v1/auth/users/' + btn.dataset.uid, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: pw }),
          });
          window.alert('Password updated. The user has been signed out of all their sessions.');
          await renderAdminUsers();
        } catch (err) {
          window.alert('Error: ' + err.message);
        }
      }));

      box.querySelectorAll('.unlock-user-btn').forEach((btn) => btn.addEventListener('click', async () => {
        try {
          await fetchJson('/v1/auth/users/' + btn.dataset.uid + '/unlock', { method: 'POST' });
          await renderAdminUsers();
        } catch (err) {
          window.alert('Error: ' + err.message);
        }
      }));
    } catch (err) {
      box.innerHTML = `<div class="meta-line" style="color:#a40e26;">${escapeHtml(err.message)}</div>`;
    }
  }

  // Change your own password. The server signs out every other session of the account.
  function togglePasswordPanel() {
    const box = document.getElementById('changePasswordBox');
    if (!box) return;
    if (box.style.display === 'block') { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    box.innerHTML = `
      <div style="margin-top:10px;padding:12px;border:1px solid var(--border);border-radius:8px;">
        <b>Change your password</b>
        <p class="meta-line" style="margin:6px 0;">You stay signed in here. Every other browser or device signed in to this account is signed out. Your API key does not change.</p>
        <div class="row">
          <input type="password" id="cpCurrent" placeholder="Current password" autocomplete="current-password" style="padding:6px 10px;border:1px solid var(--border);border-radius:6px;max-width:200px;" />
          <input type="password" id="cpNew" placeholder="New password (15+ characters)" autocomplete="new-password" style="padding:6px 10px;border:1px solid var(--border);border-radius:6px;max-width:200px;" />
          <input type="password" id="cpConfirm" placeholder="Repeat new password" autocomplete="new-password" style="padding:6px 10px;border:1px solid var(--border);border-radius:6px;max-width:200px;" />
          <button id="cpGo" class="btn primary">Change Password</button>
          <span id="cpMsg" class="save-msg"></span>
        </div>
      </div>
    `;
    document.getElementById('cpGo').addEventListener('click', async () => {
      const msg = document.getElementById('cpMsg');
      const currentPassword = document.getElementById('cpCurrent').value;
      const newPassword = document.getElementById('cpNew').value;
      if (newPassword !== document.getElementById('cpConfirm').value) {
        msg.textContent = 'The new passwords do not match.';
        msg.style.color = '#a40e26';
        return;
      }
      msg.textContent = 'Saving...';
      msg.style.color = '#656d76';
      try {
        const res = await fetchJson('/v1/auth/password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        box.style.display = 'none';
        box.innerHTML = '';
        const n = Number(res.other_sessions_signed_out) || 0;
        setAccountMsg(`Password changed.${n ? ` ${n} other session${n === 1 ? ' was' : 's were'} signed out.` : ''}`, '#15803d');
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#a40e26';
      }
    });
  }

  // Shown on any tab when a request comes back 401 mid-session (15 minutes idle, 12 hours after sign-in, or
  // signed out by a password change elsewhere). Sends the user to the sign-in form.
  function hideExpiredBanner() {
    const el = document.getElementById('sessionExpiredBanner');
    if (el) el.remove();
  }

  function showExpiredBanner() {
    if (document.getElementById('sessionExpiredBanner')) return;
    const el = document.createElement('div');
    el.id = 'sessionExpiredBanner';
    el.setAttribute('role', 'alert');
    el.style.cssText = 'position:fixed;left:50%;top:72px;transform:translateX(-50%);z-index:10000;max-width:92vw;'
      + 'display:flex;gap:12px;align-items:center;padding:10px 14px;border-radius:8px;'
      + 'background:#fff8c5;color:#3d2e00;border:1px solid #d4a72c;box-shadow:0 4px 16px rgba(0,0,0,0.15);font-size:0.9rem;';
    el.innerHTML = '<span>Your session has expired. Please sign in again.</span>'
      + '<button type="button" class="btn primary" id="sessionExpiredSignIn">Sign In</button>'
      + '<button type="button" class="btn" id="sessionExpiredClose" aria-label="Dismiss">&times;</button>';
    document.body.appendChild(el);
    document.getElementById('sessionExpiredSignIn').addEventListener('click', () => {
      if (window.switchGrcTab) window.switchGrcTab('soa');
      const area = document.getElementById('soaAuthArea');
      if (area && area.scrollIntoView) area.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const input = document.getElementById('loginUser');
      if (input) input.focus();
      hideExpiredBanner();
    });
    document.getElementById('sessionExpiredClose').addEventListener('click', hideExpiredBanner);
  }

  window.addEventListener('nism:session-expired', () => {
    if (!currentUser) return; // not signed in from this page's point of view: nothing to undo
    currentUser = null;
    showUsersPanel = false;
    if (window.resetSoaWorkspace) window.resetSoaWorkspace();
    renderLoginCard();
    const msg = document.getElementById('authMsg');
    if (msg) {
      msg.textContent = 'Your session has expired. Please sign in again.';
      msg.style.color = '#9a6700';
    }
    showExpiredBanner();
  });

  function setAccountMsg(text, color) {
    const msg = document.getElementById('accountMsg');
    if (!msg) return;
    msg.textContent = text || '';
    msg.style.color = color || '#656d76';
  }

  // GDPR Art. 15/20: download everything the server holds about this account as JSON.
  async function exportMyData() {
    setAccountMsg('Preparing your data export...');
    try {
      const data = await fetchJson('/v1/auth/export-my-data', { timeoutMs: 30000 });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const safeName = String((data.account && data.account.username) || 'user').replace(/[^A-Za-z0-9_.-]+/g, '_');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `nism-data-export-${safeName}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      setAccountMsg('Export downloaded. Passwords, session tokens and your API key are never included.', '#15803d');
    } catch (err) {
      setAccountMsg('Export failed: ' + err.message, '#a40e26');
    }
  }

  // GDPR Art. 17: permanent erasure, confirmed with the current password.
  function toggleDeletePanel(user) {
    const box = document.getElementById('deleteAccountBox');
    if (!box) return;
    if (box.style.display === 'block') { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    box.innerHTML = `
      <div style="margin-top:10px;padding:12px;border:1px solid #fecaca;background:#fef2f2;border-radius:8px;">
        <b style="color:#991b1b;">Delete your account permanently</b>
        <p class="meta-line" style="margin:6px 0;">This deletes <b>${escapeHtml(user.username)}</b>, your sessions, systems, assessments, RAID items, drones, drone assessments and custom drone controls. Mappings you added to the shared crosswalk stay for other users, with your name removed. This cannot be undone, so export your data first if you want a copy.</p>
        <div class="row">
          <input type="password" id="deleteAccountPass" placeholder="Current password" autocomplete="current-password" style="padding:6px 10px;border:1px solid var(--border);border-radius:6px;max-width:220px;" />
          <label style="font-size:0.85rem;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;"><input type="checkbox" id="deleteAccountConfirm" style="width:auto;margin:0;" /> I understand this is permanent</label>
          <button id="deleteAccountGo" class="btn" style="background:#b91c1c;color:#fff;border-color:#b91c1c;">Delete My Account</button>
          <span id="deleteAccountMsg" class="save-msg"></span>
        </div>
      </div>
    `;
    document.getElementById('deleteAccountGo').addEventListener('click', async () => {
      const msg = document.getElementById('deleteAccountMsg');
      const password = document.getElementById('deleteAccountPass').value;
      if (!document.getElementById('deleteAccountConfirm').checked || !password) {
        msg.textContent = 'Enter your password and tick the box to confirm.';
        msg.style.color = '#a40e26';
        return;
      }
      msg.textContent = 'Deleting...';
      msg.style.color = '#656d76';
      try {
        await fetchJson('/v1/auth/account', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password, confirm: 'DELETE' }),
        });
        setToken(null);
        currentUser = null;
        showUsersPanel = false;
        if (window.resetSoaWorkspace) window.resetSoaWorkspace();
        await window.initAuthAndSoa();
        const authMsg = document.getElementById('authMsg');
        if (authMsg) {
          authMsg.textContent = 'Your account and its data have been deleted.';
          authMsg.style.color = '#15803d';
        }
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#a40e26';
      }
    });
  }

  function renderAuthenticatedBar(user) {
    currentUser = user;
    const ws = document.getElementById('soaWorkspace');
    if (ws) ws.style.display = 'block';
    const area = document.getElementById('soaAuthArea');
    if (!area) return;

    area.innerHTML = `
      <fieldset>
        <div class="row" style="justify-content:space-between;">
          <div>
            Signed in as <b>${escapeHtml(user.username)}</b>
            <span class="badge original">${escapeHtml(user.role)}</span>
            <button id="toggleApiKeyBtn" class="btn" style="margin-left:8px;" title="Keys are stored only in scrambled form, so a key can be shown once, when it is made">New API Key</button>
            <span id="apiKeyConfirm" style="display:none;margin-left:6px;font-size:0.85rem;">
              Your current key, if any, stops working.
              <button id="apiKeyCreateBtn" class="btn primary">Create key</button>
              <button id="apiKeyCancelBtn" class="btn">Cancel</button>
            </span>
            <span id="apiKeyShown" style="display:none;margin-left:6px;font-size:0.85rem;">
              <code id="apiKeyVal" style="font-size:0.8rem;"></code>
              Copy it now: it will not be shown again.
              <button id="apiKeyDoneBtn" class="btn">Done</button>
            </span>
          </div>
          <div>
            ${user.role === 'admin' ? '<button id="manageUsersBtn" class="btn">Manage Users</button>' : ''}
            <button id="changePasswordBtn" class="btn">Change Password</button>
            <button id="exportDataBtn" class="btn" title="Download everything held about your account (JSON)">Export My Data</button>
            <button id="deleteAccountBtn" class="btn" title="Permanently delete your account and workspace">Delete Account</button>
            <button id="logoutBtn" class="btn">Sign Out</button>
          </div>
        </div>
        <div id="accountMsg" class="save-msg" style="display:block;"></div>
        <div id="changePasswordBox" style="display:none;"></div>
        <div id="deleteAccountBox" style="display:none;"></div>
        <div id="adminUsersBox" style="display:none;"></div>
      </fieldset>
    `;

    const keyConfirm = document.getElementById('apiKeyConfirm');
    const keyShown = document.getElementById('apiKeyShown');
    const keyVal = document.getElementById('apiKeyVal');
    const hideKey = () => {
      keyShown.style.display = 'none';
      keyVal.textContent = '';
    };
    document.getElementById('toggleApiKeyBtn').addEventListener('click', () => {
      hideKey();
      keyConfirm.style.display = keyConfirm.style.display === 'none' ? 'inline' : 'none';
    });
    document.getElementById('apiKeyCancelBtn').addEventListener('click', () => {
      keyConfirm.style.display = 'none';
    });
    document.getElementById('apiKeyDoneBtn').addEventListener('click', hideKey);
    document.getElementById('apiKeyCreateBtn').addEventListener('click', async () => {
      keyConfirm.style.display = 'none';
      try {
        const data = await fetchJson('/v1/auth/api-key', { method: 'POST' });
        keyVal.textContent = data.api_key || '';
        keyShown.style.display = 'inline';
      } catch (err) {
        const msg = document.getElementById('accountMsg');
        if (msg) {
          msg.textContent = err.message || 'Could not create an API key.';
          msg.style.color = '#a40e26';
        }
      }
    });

    if (user.role === 'admin') {
      document.getElementById('manageUsersBtn').addEventListener('click', () => {
        showUsersPanel = !showUsersPanel;
        renderAdminUsers();
      });
    }

    document.getElementById('changePasswordBtn').addEventListener('click', togglePasswordPanel);
    document.getElementById('exportDataBtn').addEventListener('click', exportMyData);
    document.getElementById('deleteAccountBtn').addEventListener('click', () => toggleDeletePanel(user));

    document.getElementById('logoutBtn').addEventListener('click', async () => {
      try { await fetchJson('/v1/auth/logout', { method: 'POST' }); } catch (e) {}
      setToken(null);
      currentUser = null;
      showUsersPanel = false;
      if (window.resetSoaWorkspace) window.resetSoaWorkspace();
      await window.initAuthAndSoa();
    });
  }

  window.initAuthAndSoa = async function () {
    const status = await fetchJson('/v1/auth/status');
    if (status.needsSetup) {
      renderSetupCard(Boolean(status.setupTokenRequired));
      return;
    }
    if (!status.authenticated || !status.user) {
      renderLoginCard();
      return;
    }
    hideExpiredBanner();
    renderAuthenticatedBar(status.user);
    if (window.loadSoaWorkspace) await window.loadSoaWorkspace();
  };
})();