(function () {
  const { escapeHtml, fetchJson } = window.NismHelpers;
  let currentUser = null;
  let showUsersPanel = false;

  // The session token itself is an HttpOnly cookie the page cannot read. This flag only
  // tells the page it signed in, so a later 401 can say the session expired.
  function setToken(signedIn) {
    if (signedIn) localStorage.setItem('nism_signed_in', '1');
    else localStorage.removeItem('nism_signed_in');
  }
  // Tokens kept by older versions of the page are no longer used: drop them.
  try { localStorage.removeItem('nism_auth_token'); } catch (e) { /* storage unavailable */ }

  // Changes made to the account since the user last signed in (password, MFA, API key),
  // kept from the sign-in answer until the signed-in bar can show them.
  const ACCOUNT_CHANGE_TEXT = {
    'auth.password_change': 'Your password was changed',
    'admin.password_reset': 'Your password was reset',
    'auth.mfa_enabled': 'Multi-factor sign-in was turned on',
    'auth.mfa_disabled': 'Multi-factor sign-in was turned off',
    'auth.mfa_recovery_codes': 'New MFA recovery codes were made',
    'admin.mfa_reset': 'Your multi-factor sign-in was reset',
    'auth.passkey_added': 'A passkey was added',
    'auth.passkey_removed': 'A passkey was removed',
    'auth.api_key_created': 'A new API key was made',
    'admin.user_enabled': 'Your account was re-enabled',
  };

  function keepAccountChanges(res) {
    try {
      if (res && Array.isArray(res.account_changes) && res.account_changes.length) {
        sessionStorage.setItem('nism_account_changes', JSON.stringify(res.account_changes));
      } else {
        sessionStorage.removeItem('nism_account_changes');
      }
    } catch (e) { /* storage unavailable: the notice is skipped */ }
  }

  function showAccountChanges() {
    let changes = [];
    try {
      changes = JSON.parse(sessionStorage.getItem('nism_account_changes') || '[]');
      sessionStorage.removeItem('nism_account_changes');
    } catch (e) { return; }
    const box = document.getElementById('accountNotice');
    if (!box || !Array.isArray(changes) || !changes.length) return;
    box.textContent = '';
    box.style.display = 'block';
    const title = document.createElement('b');
    title.textContent = 'Since you last signed in:';
    const list = document.createElement('ul');
    list.style.margin = '6px 0';
    changes.forEach((c) => {
      const li = document.createElement('li');
      const when = new Date(c.at);
      const text = ACCOUNT_CHANGE_TEXT[c.event] || 'Your account was changed';
      li.textContent = `${text}${c.by_admin ? ' by an administrator' : ''}${isNaN(when) ? '' : `, ${when.toLocaleString()}`}.`;
      list.appendChild(li);
    });
    const hint = document.createElement('div');
    hint.className = 'meta-line';
    hint.textContent = 'If you did not expect a change, change your password and tell your administrator.';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn';
    close.textContent = 'Dismiss';
    close.style.marginTop = '6px';
    close.addEventListener('click', () => { box.style.display = 'none'; box.textContent = ''; });
    box.append(title, list, hint, close);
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
        setToken(true);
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
          ${passkeysSupported() ? '<button id="passkeyLoginBtn" class="btn" title="Use a passkey saved on this device, your phone or a security key">Sign In with a Passkey</button>' : ''}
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
        if (res.mfa_required) return renderMfaCodeCard(res.mfa_token, res.mfa_methods);
        if (res.mfa_enrolment_required) return renderMfaEnrolmentCard(res.mfa_token);
        keepAccountChanges(res);
        setToken(true);
        await window.initAuthAndSoa();
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#a40e26';
      }
    };

    document.getElementById('loginBtn').addEventListener('click', doLogin);
    const passkeyBtn = document.getElementById('passkeyLoginBtn');
    if (passkeyBtn) passkeyBtn.addEventListener('click', () => signInWithPasskey(null, document.getElementById('authMsg')));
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

  // ---- Multi-factor sign-in ----
  const INPUT_STYLE = 'padding:6px 10px;border:1px solid var(--border);border-radius:6px;';

  function showMsg(el, text, color) {
    if (!el) return;
    el.textContent = text;
    el.style.color = color || '#656d76';
  }

  function backToSignIn(text) {
    renderLoginCard();
    showMsg(document.getElementById('authMsg'), text, '#a40e26');
  }

  // ---- Passkeys (WebAuthn) ----
  function passkeysSupported() {
    return Boolean(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
  }

  function fromB64url(s) {
    const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  function toB64url(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeCredentialList(list) {
    return (list || []).map((c) => ({ ...c, id: fromB64url(c.id) }));
  }

  async function createPasskey(publicKey) {
    const cred = await navigator.credentials.create({
      publicKey: {
        ...publicKey,
        challenge: fromB64url(publicKey.challenge),
        user: { ...publicKey.user, id: fromB64url(publicKey.user.id) },
        excludeCredentials: decodeCredentialList(publicKey.excludeCredentials),
      },
    });
    return {
      id: cred.id,
      rawId: toB64url(cred.rawId),
      type: cred.type,
      transports: typeof cred.response.getTransports === 'function' ? cred.response.getTransports() : [],
      response: {
        clientDataJSON: toB64url(cred.response.clientDataJSON),
        attestationObject: toB64url(cred.response.attestationObject),
      },
    };
  }

  async function getPasskey(publicKey) {
    const opts = { ...publicKey, challenge: fromB64url(publicKey.challenge) };
    if (publicKey.allowCredentials) opts.allowCredentials = decodeCredentialList(publicKey.allowCredentials);
    const cred = await navigator.credentials.get({ publicKey: opts });
    return {
      id: cred.id,
      rawId: toB64url(cred.rawId),
      type: cred.type,
      response: {
        clientDataJSON: toB64url(cred.response.clientDataJSON),
        authenticatorData: toB64url(cred.response.authenticatorData),
        signature: toB64url(cred.response.signature),
        userHandle: cred.response.userHandle ? toB64url(cred.response.userHandle) : null,
      },
    };
  }

  // The browser's own errors when the user closes its passkey window are not useful to show.
  function passkeyErrorText(err) {
    if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) return 'Passkey cancelled, or it timed out.';
    if (err && err.name === 'InvalidStateError') return 'This device already has a passkey for your account.';
    return (err && err.message) || 'The passkey did not work.';
  }

  function postJson(url, body) {
    return fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  }

  // Passkey sign-in: with mfaToken it is the second step after the password; without
  // it, the whole sign-in.
  async function signInWithPasskey(mfaToken, msg) {
    showMsg(msg, 'Waiting for your passkey...');
    try {
      const tokenBody = mfaToken ? { mfa_token: mfaToken } : {};
      const opts = await postJson('/v1/auth/login/passkey/options', tokenBody);
      const credential = await getPasskey(opts.publicKey);
      showMsg(msg, 'Checking...');
      const res = await postJson('/v1/auth/login/passkey', { ...tokenBody, credential });
      keepAccountChanges(res);
      setToken(true);
      await window.initAuthAndSoa();
    } catch (err) {
      if (err.data && err.data.code === 'mfa_expired') return backToSignIn(err.message);
      showMsg(msg, passkeyErrorText(err), '#a40e26');
    }
  }

  // Second sign-in step: a passkey, a code from the authenticator app, or a recovery code.
  function renderMfaCodeCard(mfaToken, methods) {
    const area = document.getElementById('soaAuthArea');
    if (!area) return;
    const m = methods || { totp: true, passkey: false };
    const withPasskey = m.passkey && passkeysSupported();
    let intro = 'Enter the 6-digit code from your authenticator app. Lost your phone? Enter one of your recovery codes instead.';
    if (withPasskey && m.totp) intro = 'Use your passkey, or enter the 6-digit code from your authenticator app. Lost both? Enter one of your recovery codes.';
    else if (withPasskey) intro = 'Use your passkey to finish signing in. Lost it? Enter one of your recovery codes instead.';
    else if (m.passkey && !m.totp) intro = 'This browser cannot use passkeys. Enter one of your recovery codes, or sign in from a browser that can.';
    area.innerHTML = `
      <fieldset style="max-width:440px;">
        <legend>Multi-factor sign-in</legend>
        <p class="meta-line" style="margin-top:0;">${intro}</p>
        ${withPasskey ? '<div class="row"><button id="mfaPasskeyBtn" class="btn primary">Use a Passkey</button></div>' : ''}
        <div class="row">
          <input type="text" id="mfaCode" placeholder="${m.totp ? '123456' : 'Recovery code'}" ${m.totp ? 'inputmode="numeric" ' : ''}autocomplete="one-time-code" maxlength="20" style="width:100%;${INPUT_STYLE}" />
        </div>
        <div class="row">
          <button id="mfaVerifyBtn" class="btn${withPasskey ? '' : ' primary'}">Verify</button>
          <button id="mfaCancelBtn" class="btn">Cancel</button>
          <span id="authMsg" class="save-msg"></span>
        </div>
      </fieldset>
    `;
    const input = document.getElementById('mfaCode');
    const passkeyBtn = document.getElementById('mfaPasskeyBtn');
    if (passkeyBtn) {
      passkeyBtn.addEventListener('click', () => signInWithPasskey(mfaToken, document.getElementById('authMsg')));
      passkeyBtn.focus();
    } else {
      input.focus();
    }
    const verify = async () => {
      const msg = document.getElementById('authMsg');
      showMsg(msg, 'Checking...');
      try {
        const res = await postJson('/v1/auth/login/mfa', { mfa_token: mfaToken, code: input.value.trim() });
        keepAccountChanges(res);
        setToken(true);
        await window.initAuthAndSoa();
      } catch (err) {
        if (err.data && err.data.code === 'mfa_expired') return backToSignIn(err.message);
        showMsg(msg, err.message, '#a40e26');
        input.select();
      }
    };
    document.getElementById('mfaVerifyBtn').addEventListener('click', verify);
    document.getElementById('mfaCancelBtn').addEventListener('click', () => renderLoginCard());
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') verify(); });
  }

  // Adds a passkey: during sign-in (mfaToken) or for a signed-in user (null).
  // onAdded(res) gets the server's answer, which may carry recovery codes.
  async function addPasskey(box, mfaToken, onAdded) {
    const msgEl = document.createElement('span');
    msgEl.className = 'save-msg';
    box.appendChild(msgEl);
    showMsg(msgEl, 'Follow your browser\'s prompts...');
    try {
      const tokenBody = mfaToken ? { mfa_token: mfaToken } : {};
      const opts = await postJson('/v1/auth/passkeys/register/options', tokenBody);
      const credential = await createPasskey(opts.publicKey);
      showMsg(msgEl, 'Saving...');
      const res = await postJson('/v1/auth/passkeys/register', { ...tokenBody, credential, name: defaultPasskeyName() });
      msgEl.remove();
      if (res.recovery_codes) return renderRecoveryCodes(box, res.recovery_codes, () => onAdded(res));
      return onAdded(res);
    } catch (err) {
      if (mfaToken && err.data && err.data.code === 'mfa_expired') return backToSignIn(err.message);
      showMsg(msgEl, passkeyErrorText(err), '#a40e26');
    }
  }

  // A name to tell passkeys apart in the list, from the browser and platform.
  function defaultPasskeyName() {
    const ua = navigator.userAgent || '';
    let os = 'this device';
    if (/iPhone|iPad/.test(ua)) os = 'iPhone or iPad';
    else if (/Android/.test(ua)) os = 'Android';
    else if (/Mac OS X/.test(ua)) os = 'Mac';
    else if (/Windows/.test(ua)) os = 'Windows';
    else if (/Linux/.test(ua)) os = 'Linux';
    let browser = 'browser';
    if (/Edg\//.test(ua)) browser = 'Edge';
    else if (/Firefox\//.test(ua)) browser = 'Firefox';
    else if (/Chrome\//.test(ua)) browser = 'Chrome';
    else if (/Safari\//.test(ua)) browser = 'Safari';
    return `${browser} on ${os}, added ${new Date().toLocaleDateString()}`;
  }

  // Sign-in for an account that must use MFA but has not set it up yet: a passkey
  // (where the browser can make one) or an authenticator app.
  function renderMfaEnrolmentCard(mfaToken) {
    const area = document.getElementById('soaAuthArea');
    if (!area) return;
    const canPasskey = passkeysSupported();
    area.innerHTML = `
      <fieldset style="max-width:520px;">
        <legend>Set up multi-factor sign-in</legend>
        <p class="meta-line" style="margin-top:0;">Every account now needs a second sign-in step, so a stolen password is not enough to get in. It takes about a minute, and you only do it once.</p>
        <div id="mfaEnrolBox">
          ${canPasskey ? `<p style="margin:6px 0;"><b>A passkey</b> is the easiest: your device's fingerprint, face or PIN unlocks it, and it cannot be phished.</p>
          <div class="row"><button id="mfaChoosePasskeyBtn" class="btn primary">Use a Passkey</button></div>
          <p style="margin:10px 0 6px;">Or use <b>an authenticator app</b> such as Microsoft Authenticator, Google Authenticator or 1Password.</p>
          <div class="row"><button id="mfaChooseAppBtn" class="btn">Use an Authenticator App</button></div>` : ''}
        </div>
        <div class="row"><button id="mfaCancelBtn" class="btn">Cancel</button></div>
      </fieldset>
    `;
    document.getElementById('mfaCancelBtn').addEventListener('click', () => renderLoginCard());
    const box = document.getElementById('mfaEnrolBox');
    const done = async () => {
      setToken(true);
      await window.initAuthAndSoa();
    };
    const useApp = () => startMfaEnrolment(box, mfaToken, done);
    if (!canPasskey) return useApp();
    document.getElementById('mfaChooseAppBtn').addEventListener('click', useApp);
    document.getElementById('mfaChoosePasskeyBtn').addEventListener('click', () => addPasskey(box, mfaToken, done));
  }

  function qrImage(text) {
    if (typeof window.qrcode !== 'function') return null;
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      const img = document.createElement('img');
      img.src = qr.createDataURL(4, 4);
      img.alt = 'QR code for your authenticator app';
      img.style.cssText = 'display:block;margin:8px 0;image-rendering:pixelated;';
      return img;
    } catch (e) {
      return null;
    }
  }

  function renderRecoveryCodes(box, codes, onDone) {
    box.innerHTML = `
      <p style="margin:6px 0;"><b>Save your recovery codes.</b> Each one signs you in once if you lose your phone. They will not be shown again.</p>
      <pre id="mfaRecoveryCodes" style="background:var(--surface-2, #f6f8fa);padding:10px;border-radius:6px;font-size:0.95rem;line-height:1.5;"></pre>
      <div class="row">
        <button id="mfaCopyCodesBtn" class="btn">Copy</button>
        <button id="mfaCodesDoneBtn" class="btn primary">I have saved them</button>
      </div>
    `;
    const pre = document.getElementById('mfaRecoveryCodes');
    pre.textContent = codes.join('\n');
    document.getElementById('mfaCopyCodesBtn').addEventListener('click', () => {
      if (navigator.clipboard) navigator.clipboard.writeText(codes.join('\n')).catch(() => {});
    });
    document.getElementById('mfaCodesDoneBtn').addEventListener('click', onDone);
  }

  // Enrolment: show the secret (QR code and text), then confirm with a code.
  // mfaToken is set during sign-in, and null for a signed-in user.
  async function startMfaEnrolment(box, mfaToken, onEnabled) {
    box.innerHTML = '<div class="meta-line">Preparing...</div>';
    let setup;
    try {
      setup = await fetchJson('/v1/auth/mfa/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mfaToken ? { mfa_token: mfaToken } : {}),
      });
    } catch (err) {
      if (mfaToken && err.data && err.data.code === 'mfa_expired') return backToSignIn(err.message);
      box.innerHTML = '';
      const p = document.createElement('div');
      p.className = 'meta-line';
      p.style.color = '#a40e26';
      p.textContent = err.message;
      box.appendChild(p);
      return;
    }
    box.innerHTML = `
      <ol style="margin:6px 0;padding-left:20px;">
        <li>In your authenticator app, add an account and scan this code.<div id="mfaQr"></div>
          Can't scan it? Enter this key instead: <code id="mfaSecret" style="word-break:break-all;"></code></li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <div class="row">
        <input type="text" id="mfaEnrolCode" placeholder="123456" inputmode="numeric" autocomplete="one-time-code" maxlength="8" style="max-width:140px;${INPUT_STYLE}" />
        <button id="mfaEnableBtn" class="btn primary">Turn On</button>
        <span id="mfaEnrolMsg" class="save-msg"></span>
      </div>
    `;
    const img = qrImage(setup.otpauth_uri);
    if (img) document.getElementById('mfaQr').appendChild(img);
    document.getElementById('mfaSecret').textContent = String(setup.secret || '').replace(/(.{4})/g, '$1 ').trim();
    const input = document.getElementById('mfaEnrolCode');
    const enable = async () => {
      const msg = document.getElementById('mfaEnrolMsg');
      showMsg(msg, 'Checking...');
      try {
        const res = await fetchJson('/v1/auth/mfa/enable', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mfaToken ? { mfa_token: mfaToken, code: input.value.trim() } : { code: input.value.trim() }),
        });
        renderRecoveryCodes(box, res.recovery_codes || [], () => onEnabled(res));
      } catch (err) {
        if (mfaToken && err.data && err.data.code === 'mfa_expired') return backToSignIn(err.message);
        showMsg(msg, err.message, '#a40e26');
      }
    };
    document.getElementById('mfaEnableBtn').addEventListener('click', enable);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') enable(); });
    input.focus();
  }

  // The signed-in user's own MFA panel: passkeys, authenticator app, recovery codes, turn off.
  async function toggleMfaPanel(forceOpen, note) {
    const box = document.getElementById('mfaBox');
    if (!box) return;
    if (box.style.display === 'block' && !forceOpen) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    box.innerHTML = '<div class="meta-line">Loading...</div>';
    let st;
    try {
      st = await fetchJson('/v1/auth/mfa');
    } catch (err) {
      box.innerHTML = '';
      return setAccountMsg(err.message, '#a40e26');
    }
    const wrap = 'margin-top:10px;padding:12px;border:1px solid var(--border);border-radius:8px;';
    const passkeys = st.passkeys || [];
    const canPasskey = passkeysSupported();
    const when = (v) => {
      const d = v ? new Date(String(v).replace(' ', 'T')) : null;
      return d && !isNaN(d) ? d.toLocaleDateString() : 'never';
    };
    let intro = 'Add a passkey or an authenticator app to each sign-in.';
    if (st.enabled) intro = `${Number(st.recovery_codes_left) || 0} recovery code(s) left.${st.required ? ' Your account requires multi-factor sign-in, so it cannot be turned off.' : ''}`;
    else if (st.required) intro = 'Your account requires it: you will be asked to set it up at your next sign-in.';
    const passkeyRows = passkeys.map((p) => `
      <tr style="border-bottom:1px solid var(--border);">
        <td style="padding:4px 8px;">${escapeHtml(p.name)}</td>
        <td style="padding:4px 8px;">${escapeHtml(when(p.created_at))}</td>
        <td style="padding:4px 8px;">${escapeHtml(when(p.last_used_at))}</td>
        <td style="padding:4px 8px;"><button class="btn remove-passkey-btn" data-id="${Number(p.id)}">Remove</button></td>
      </tr>`).join('');
    box.innerHTML = `
      <div style="${wrap}">
        <b>Multi-factor sign-in is ${st.enabled ? 'on' : 'off'}</b>
        <p class="meta-line" style="margin:6px 0;" id="mfaNote">${intro}</p>

        <h4 style="margin:12px 0 4px;">Passkeys</h4>
        ${passkeys.length ? `<table style="border-collapse:collapse;font-size:0.85rem;margin-bottom:6px;">
          <thead><tr style="text-align:left;border-bottom:1px solid var(--border);"><th style="padding:4px 8px;">Name</th><th style="padding:4px 8px;">Added</th><th style="padding:4px 8px;">Last used</th><th></th></tr></thead>
          <tbody>${passkeyRows}</tbody></table>` : '<p class="meta-line" style="margin:4px 0;">No passkeys yet. A passkey signs you in with your fingerprint, face or device PIN, and cannot be phished.</p>'}
        <div id="passkeyAddBox">${canPasskey ? '<button id="passkeyAddBtn" class="btn">Add a Passkey</button>' : '<span class="meta-line">This browser cannot make passkeys.</span>'}</div>

        <h4 style="margin:12px 0 4px;">Authenticator app</h4>
        <div id="mfaEnrolBox">${st.totp ? '<span class="meta-line">Set up.</span>' : '<button id="mfaStartBtn" class="btn">Set Up Authenticator App</button>'}</div>

        ${st.enabled ? `<h4 style="margin:12px 0 4px;">Recovery codes</h4>
        <div class="row">
          ${st.totp ? `<input type="text" id="mfaMgmtCode" placeholder="Current 6-digit code" inputmode="numeric" autocomplete="one-time-code" maxlength="20" style="max-width:180px;${INPUT_STYLE}" />` : ''}
          <button id="mfaNewCodesBtn" class="btn">New Recovery Codes${st.totp ? '' : ' (confirm with a passkey)'}</button>
        </div>
        ${st.required ? '' : `<h4 style="margin:12px 0 4px;">Turn off</h4>
        <div class="row">
          <input type="text" id="mfaOffCode" placeholder="${st.totp ? '6-digit or recovery code' : 'Recovery code'}" autocomplete="one-time-code" maxlength="20" style="max-width:200px;${INPUT_STYLE}" />
          <input type="password" id="mfaOffPass" placeholder="Password" autocomplete="current-password" style="max-width:180px;${INPUT_STYLE}" />
          <button id="mfaOffBtn" class="btn">Turn Off</button>
        </div>`}` : ''}
        <div class="row"><span id="mfaMgmtMsg" class="save-msg"></span></div>
        <div id="mfaCodesOut"></div>
      </div>
    `;
    if (note) document.getElementById('mfaNote').textContent = note;
    const msg = document.getElementById('mfaMgmtMsg');
    const refresh = (text) => toggleMfaPanel(true).then(() => text && setAccountMsg(text, '#15803d'));

    const addBtn = document.getElementById('passkeyAddBtn');
    if (addBtn) addBtn.addEventListener('click', () => {
      addPasskey(document.getElementById('passkeyAddBox'), null, () => refresh('Passkey added.'));
    });
    box.querySelectorAll('.remove-passkey-btn').forEach((btn) => btn.addEventListener('click', async () => {
      try {
        await fetchJson(`/v1/auth/passkeys/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
        refresh('Passkey removed. Also delete it from your device or password manager.');
      } catch (err) {
        showMsg(msg, err.message, '#a40e26');
      }
    }));
    const startBtn = document.getElementById('mfaStartBtn');
    if (startBtn) startBtn.addEventListener('click', () => {
      startMfaEnrolment(document.getElementById('mfaEnrolBox'), null, () => refresh('Authenticator app set up.'));
    });
    const newCodesBtn = document.getElementById('mfaNewCodesBtn');
    if (newCodesBtn) newCodesBtn.addEventListener('click', async () => {
      try {
        let body;
        if (st.totp) {
          body = { code: document.getElementById('mfaMgmtCode').value.trim() };
        } else {
          showMsg(msg, 'Waiting for your passkey...');
          const opts = await postJson('/v1/auth/passkeys/reauth/options', {});
          body = { credential: await getPasskey(opts.publicKey) };
        }
        const res = await postJson('/v1/auth/mfa/recovery-codes', body);
        showMsg(msg, '');
        renderRecoveryCodes(document.getElementById('mfaCodesOut'), res.recovery_codes || [], () => toggleMfaPanel(true));
      } catch (err) {
        showMsg(msg, passkeyErrorText(err), '#a40e26');
      }
    });
    const offBtn = document.getElementById('mfaOffBtn');
    if (offBtn) offBtn.addEventListener('click', async () => {
      try {
        await postJson('/v1/auth/mfa/disable', { code: document.getElementById('mfaOffCode').value.trim(), password: document.getElementById('mfaOffPass').value });
        box.style.display = 'none';
        box.innerHTML = '';
        setAccountMsg('Multi-factor sign-in is off.', '#9a6700');
      } catch (err) {
        showMsg(msg, err.message, '#a40e26');
      }
    });
  }

  // A signed-in account that must use MFA but has none (e.g. the first admin, right
  // after setup) is shown the set-up panel straight away.
  async function promptMfaIfRequired() {
    try {
      const st = await fetchJson('/v1/auth/mfa');
      if (st.required && !st.enabled) {
        await toggleMfaPanel(true, 'Your account requires multi-factor sign-in. Set it up now; you will need it at your next sign-in.');
      }
    } catch (e) { /* not critical */ }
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
          <td style="padding:6px 8px;">${u.mfa_enabled ? 'On' : 'Off'}</td>
          <td style="padding:6px 8px;">${u.is_active ? 'Active' : 'Disabled'}${u.locked ? ` <span class="badge" style="background:#fff8c5;color:#9a6700;" title="Sign-in locked after repeated failed attempts">Locked ${Number(u.locked_minutes_left) || 1} min</span>` : ''}</td>
          <td style="padding:6px 8px;">
            ${u.id !== currentUser.id ? `<button class="btn toggle-user-btn" data-uid="${u.id}" data-active="${u.is_active ? 0 : 1}">${u.is_active ? 'Disable' : 'Enable'}</button>` : '<span class="meta-line">(You)</span>'}
            <button class="btn reset-pw-btn" data-uid="${u.id}">Reset Password</button>
            ${u.locked ? `<button class="btn unlock-user-btn" data-uid="${u.id}">Unlock</button>` : ''}
            ${u.mfa_enabled ? `<button class="btn reset-mfa-btn" data-uid="${u.id}" title="For a user who lost their authenticator and recovery codes">Reset MFA</button>` : ''}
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
              <th style="padding:6px 8px;">Username</th><th>Role</th><th>MFA</th><th>Status</th><th>Actions</th>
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
          window.alert(Number(btn.dataset.uid) === Number(currentUser && currentUser.id)
            ? 'Password updated. Your other sessions have been signed out.'
            : 'Password updated. The user has been signed out of all their sessions, and must choose a new password when they next sign in.');
          await renderAdminUsers();
        } catch (err) {
          window.alert('Error: ' + err.message);
        }
      }));

      box.querySelectorAll('.reset-mfa-btn').forEach((btn) => btn.addEventListener('click', async () => {
        if (!window.confirm('Remove this user\'s authenticator and recovery codes? They will be signed out, and set it up again at their next sign-in if their account requires it.')) return;
        try {
          await fetchJson('/v1/auth/users/' + btn.dataset.uid + '/mfa-reset', { method: 'POST' });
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
  // forced: the account must change its password before anything else (after an admin reset).
  function togglePasswordPanel(forced) {
    const box = document.getElementById('changePasswordBox');
    if (!box) return;
    if (box.style.display === 'block' && !forced) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    box.innerHTML = `
      <div style="margin-top:10px;padding:12px;border:1px solid var(--border);border-radius:8px;">
        <b>Change your password</b>
        ${forced ? '<p style="margin:6px 0;color:#9a6700;">An administrator reset your password. Choose a new one to continue: enter the password they gave you as the current password.</p>' : ''}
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
        if (forced) { await window.initAuthAndSoa(); setAccountMsg('Password changed.', '#15803d'); return; }
        const n = Number(res.other_sessions_signed_out) || 0;
        setAccountMsg(`Password changed.${n ? ` ${n} other session${n === 1 ? ' was' : 's were'} signed out.` : ''}`, '#15803d');
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = '#a40e26';
      }
    });
  }

  // Where this account is signed in, with sign-out per session and everywhere (ASVS V7.5.2).
  function ago(seconds) {
    const s = Math.max(0, Number(seconds) || 0);
    if (s < 90) return 'just now';
    if (s < 5400) return `${Math.round(s / 60)} min ago`;
    return `${Math.round(s / 3600)} h ago`;
  }

  function describeAgent(ua) {
    const text = String(ua || '');
    if (!text) return 'Unknown browser';
    const browser = /Edg\//.test(text) ? 'Edge' : /Firefox\//.test(text) ? 'Firefox' : /Chrome\//.test(text) ? 'Chrome'
      : /Safari\//.test(text) ? 'Safari' : /node|curl|python|PowerShell/i.test(text) ? 'Script or API client' : 'Browser';
    const os = /Windows/.test(text) ? 'Windows' : /iPhone|iPad/.test(text) ? 'iOS' : /Android/.test(text) ? 'Android'
      : /Mac OS X|Macintosh/.test(text) ? 'macOS' : /Linux/.test(text) ? 'Linux' : '';
    return os ? `${browser} on ${os}` : browser;
  }

  async function toggleSessionsPanel(refresh) {
    const box = document.getElementById('sessionsBox');
    if (!box) return;
    if (!refresh && box.style.display === 'block') { box.style.display = 'none'; box.textContent = ''; return; }
    box.style.display = 'block';
    let data;
    try {
      data = await fetchJson('/v1/auth/sessions');
    } catch (err) {
      box.innerHTML = `<div class="meta-line" style="color:#a40e26;margin-top:10px;">${escapeHtml(err.message)}</div>`;
      return;
    }
    const sessions = Array.isArray(data.sessions) ? data.sessions : [];
    const others = sessions.filter((x) => !x.current).length;
    box.innerHTML = `
      <div style="margin-top:10px;padding:12px;border:1px solid var(--border);border-radius:8px;">
        <b>Where you are signed in</b>
        <p class="meta-line" style="margin:6px 0;">Sign out any session you do not recognise, then change your password. API keys are not sessions: make a new key to stop an old one.</p>
        <table class="table" style="width:100%;font-size:0.85rem;">
          <thead><tr style="text-align:left;"><th>Device</th><th>Address</th><th>Signed in</th><th>Last active</th><th></th></tr></thead>
          <tbody>${sessions.map((x) => `
            <tr>
              <td>${escapeHtml(describeAgent(x.user_agent))}${x.current ? ' <span class="badge original">This session</span>' : ''}</td>
              <td>${escapeHtml(x.ip || '')}</td>
              <td>${escapeHtml(ago(x.signed_in_seconds_ago))}</td>
              <td>${escapeHtml(ago(x.last_seen_seconds_ago))}</td>
              <td>${x.current ? '' : `<button class="btn end-session-btn" data-sid="${escapeHtml(x.id)}">Sign out</button>`}</td>
            </tr>`).join('')}
          </tbody>
        </table>
        <div class="row" style="margin-top:8px;">
          <button id="endOtherSessionsBtn" class="btn"${others ? '' : ' disabled'}>Sign out all other sessions</button>
          <button id="endAllSessionsBtn" class="btn">Sign out everywhere</button>
          <span id="sessionsMsg" class="save-msg"></span>
        </div>
      </div>
    `;
    const msg = document.getElementById('sessionsMsg');
    box.querySelectorAll('.end-session-btn').forEach((btn) => btn.addEventListener('click', async () => {
      try {
        await fetchJson('/v1/auth/sessions/' + encodeURIComponent(btn.dataset.sid), { method: 'DELETE' });
        await toggleSessionsPanel(true);
        setAccountMsg('That session has been signed out.', '#15803d');
      } catch (err) {
        showMsg(msg, err.message, '#a40e26');
      }
    }));
    document.getElementById('endOtherSessionsBtn').addEventListener('click', async () => {
      try {
        const res = await fetchJson('/v1/auth/sessions/revoke-others', { method: 'POST' });
        await toggleSessionsPanel(true);
        const n = Number(res.sessions_signed_out) || 0;
        setAccountMsg(`${n} other session${n === 1 ? ' was' : 's were'} signed out.`, '#15803d');
      } catch (err) {
        showMsg(msg, err.message, '#a40e26');
      }
    });
    document.getElementById('endAllSessionsBtn').addEventListener('click', async () => {
      try {
        await fetchJson('/v1/auth/sessions/revoke-others', { method: 'POST' });
        document.getElementById('logoutBtn').click();
      } catch (err) {
        showMsg(msg, err.message, '#a40e26');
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
            <button id="mfaBtn" class="btn" title="Passkeys, authenticator app and recovery codes">Multi-Factor</button>
            <button id="sessionsBtn" class="btn" title="Where this account is signed in">Sessions</button>
            <button id="exportDataBtn" class="btn" title="Download everything held about your account (JSON)">Export My Data</button>
            <button id="deleteAccountBtn" class="btn" title="Permanently delete your account and workspace">Delete Account</button>
            <button id="logoutBtn" class="btn">Sign Out</button>
          </div>
        </div>
        <div id="accountMsg" class="save-msg" style="display:block;"></div>
        <div id="accountNotice" role="status" style="display:none;margin-top:10px;padding:10px 12px;border:1px solid #d4a72c;background:#fff8c5;color:#3d2e00;border-radius:8px;font-size:0.9rem;"></div>
        <div id="changePasswordBox" style="display:none;"></div>
        <div id="mfaBox" style="display:none;"></div>
        <div id="sessionsBox" style="display:none;"></div>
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

    document.getElementById('changePasswordBtn').addEventListener('click', () => togglePasswordPanel(false));
    document.getElementById('mfaBtn').addEventListener('click', () => toggleMfaPanel(false));
    document.getElementById('sessionsBtn').addEventListener('click', () => toggleSessionsPanel(false));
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
    showAccountChanges();
    if (status.password_change_required) {
      // The server refuses everything else until then, so the workspace is not loaded.
      if (window.resetSoaWorkspace) window.resetSoaWorkspace();
      const ws = document.getElementById('soaWorkspace');
      if (ws) ws.style.display = 'none';
      togglePasswordPanel(true);
      return;
    }
    promptMfaIfRequired();
    if (window.loadSoaWorkspace) await window.loadSoaWorkspace();
  };
})();