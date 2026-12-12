# Server environment variables: security settings

These are read from the environment (in cPanel: **Setup Node.js App → Environment variables**, then restart the app). All are optional; the defaults are safe.

## First-run admin setup (`/v1/auth/setup`)

| Variable | Default | What it does |
|---|---|---|
| `NODE_ENV` | unset | When `production` (cPanel's "Production" application mode sets this), the first-run admin setup is **disabled** unless `SETUP_TOKEN` is set. |
| `SETUP_TOKEN` | unset | One-time secret. When set, `/v1/auth/setup` only works if the caller sends it (the setup form shows a "Setup token" box). Setup also stops working once any user exists. |

**Normal production:** leave `SETUP_TOKEN` unset. The admin account already exists, so setup is never needed.
**Fresh install:** set `SETUP_TOKEN` to a long random value (for example the output of `openssl rand -hex 32`), restart, create the admin, then **remove `SETUP_TOKEN` and restart again**.

Outside production with no `SETUP_TOKEN` (local development, tests), setup stays open as before.

## Glossary

The AI tools (Detect terms, Define term) use Google Gemini when `GEMINI_API_KEY` is set, in the environment or `~/.nism/settings.json`. Without it they answer "not configured" and nothing leaves the server. What they send to Google is described in [docs/security/README.md](docs/security/README.md#6-google-gemini-glossary-ai-tools); leave the key unset if users might paste classified text.

| Variable | Default | What it does |
|---|---|---|
| `GLOSSARY_AUTH` | on | Reading the glossary is always public. Adding terms and the AI detect/define tools need a signed-in user; deleting a term (`DELETE /v1/glossary/terms/:id`) needs an admin, since every user shares the glossary. `GLOSSARY_AUTH=off` restores anonymous writes; it is a rollback switch only. |

## Where the settings below can be set

On the cPanel host, variables set in "Setup Node.js App" do not reach the app. Every setting below except `NODE_ENV`, `SETUP_TOKEN`, `GLOSSARY_AUTH`, `ALLOWED_ORIGINS` and the `RATE_LIMIT_*` limits is therefore also read from a JSON file outside the repository, `~/.nism/settings.json` (or the path in `$NISM_SETTINGS`), next to `dbConfig.json`. An environment variable, where one does reach the app, wins over the file. The file is read at start-up, so restart the app after changing it. Example:

```json
{ "OSCAL_PROXY_AUTH": "off", "CSP_ENFORCE": "off" }
```

## Browser security headers

| Variable | Default | What it does |
|---|---|---|
| `CSP_ENFORCE` | off | Every response blocks framing (`X-Frame-Options: DENY`, `frame-ancestors 'none'`) and carries a small enforced Content-Security-Policy. The full policy, which allows scripts only from the site's own files, is sent as `Content-Security-Policy-Report-Only`: browsers report what it would block to `POST /v1/csp-report`, which logs a `[csp]` line each, and block nothing. The pages no longer use inline scripts or `onclick=` handlers (their start-up code is in `public/pages/`, and `tests/ui-html-safety.test.js` keeps it that way), so once a few days of use log no `[csp]` lines, `CSP_ENFORCE=on` enforces the full policy. |

## OSCAL viewer proxy (`POST /oscal/__proxy`)

| Variable | Default | What it does |
|---|---|---|
| `OSCAL_PROXY_AUTH` | on | The proxy fetches remote OSCAL documents for the viewer, so it needs a signed-in user (the viewer sends the main app's session). Signed-out visitors can still open local files and the bundled samples. `OSCAL_PROXY_AUTH=off` restores anonymous use; it is a rollback switch only. |
| `OSCAL_PROXY_ALLOW_HTTP` | off | The proxy fetches `https://` URLs only. `on` also allows plain `http://`. |

## Passwords

Applied when a password is set: first-run setup, an admin creating a user or resetting a password, and changing your own. Existing passwords keep working until they are next changed.

| Variable | Default | What it does |
|---|---|---|
| `PASSWORD_MIN_LENGTH` | 15 | Minimum length (ISM-0421 for systems up to PROTECTED; use 17 for SECRET and 20 for TOP SECRET). Never below 8. The maximum is 256. There are no complexity rules (ISM-2080). |
| `PASSWORD_BREACH_CHECK` | on | Also refuse passwords found in known data breaches, using the Have I Been Pwned range API, which only receives the first 5 characters of the password's SHA-1 hash. If the API cannot be reached the change goes ahead. `off` uses only the built-in list of about 46,000 common passwords (`data/security/common-passwords.txt`), which always applies. |
| `PASSWORD_SCRYPT_LOG_N` | 17 | Cost of password hashing: scrypt with N=2^this, r=8, p=1. Each sign-in or password change uses about 128 MiB of memory for a third of a second at 17. Lower it to 15 or 16 only if the host's memory limit is hit; 14 to 20 are accepted. Existing hashes made with less are upgraded at each user's next sign-in. |

## Multi-factor sign-in

Users add a second factor to each sign-in, set up from **Multi-Factor** in the account bar: a **passkey** (unlocked with the device's fingerprint, face or PIN; phishing-resistant), a 6-digit code from an **authenticator app** (Microsoft Authenticator, Google Authenticator, 1Password and so on), or both. The first one set up gives 10 one-time recovery codes for a lost device. A user with a passkey can also use **Sign In with a Passkey** and skip the password: the passkey checks the user's fingerprint, face or PIN, so it is two factors on its own. API keys are not affected, but they cannot be used for admin actions (below).

| Variable | Default | What it does |
|---|---|---|
| `MFA_REQUIRED` | all | Who must use it. `all`: every user (ISM-1173, ISM-1504). A user without an authenticator is asked to set one up at their next sign-in, before getting a session. `admins`: only admins are forced. `off`: nobody is forced; anyone can still turn it on. Users it covers cannot turn it off. `admins` and `off` are rollback switches only. |
| `ADMIN_API_KEYS` | off | Admin routes (user management, password and MFA resets, unlocks, the security log, glossary deletes) need a signed-in session, which only exists after the full sign-in with its second factor. An API key, a single factor that does not expire, gets `403` with `code: "admin_session_required"` there, and the refusal is logged as `access.admin_denied` with `reason: "api_key"`. An admin's key still works for their ordinary API calls. `ADMIN_API_KEYS=on` lets keys back onto admin routes; it is a rollback switch only. |
| `MFA_KEY` | (generated) | Key that encrypts the authenticator secrets in the database: 64 hex characters (`openssl rand -hex 32`). If unset, the app generates one into `~/.nism/mfa.key` (chmod 600) the first time it is needed. **Back up that file with `dbConfig.json`.** If the key is lost, every enrolled user must sign in with a recovery code or have an admin reset their MFA. |

### Passkeys

| Variable | Default | What it does |
|---|---|---|
| `WEBAUTHN_RP_ID` | the request's host name | The domain passkeys are bound to. Set it to `calmapit.com` if the app is reached under more than one host name, so a passkey made on one works on all. A passkey only ever works for this domain and its subdomains, which is what makes it phishing-resistant. |
| `WEBAUTHN_ORIGINS` | `https://` + the request's host | Comma-separated origins allowed to use passkeys, e.g. `https://calmapit.com,https://www.calmapit.com`. `http://` is accepted only for `localhost`. |

Passkeys are stored in `grc_user_passkeys` (public keys only) and their one-time challenges in `grc_webauthn_challenges`. Create both with `sql/2026-12-passkeys.sql`; the app also creates them on first use when its database user may. User verification is always required, attestation is not requested, and a signature counter that goes backwards is refused. An admin's **Reset MFA** removes passkeys too.

A wrong code counts towards the sign-in lockout like a wrong password. An admin can remove a user's authenticator with **Manage Users → Reset MFA** (`POST /v1/auth/users/:id/mfa-reset`); the user is signed out and, if `MFA_REQUIRED` covers them, sets it up again at their next sign-in. Sessions that already exist when this is deployed keep working until they expire (at most 12 hours).

Enrolments are stored in `grc_user_mfa`. Create it with `sql/2026-12-mfa.sql`; the app also creates it on first use when its database user may. If the table cannot be used, the server logs `[auth] Multi-factor sign-in unavailable` and users `MFA_REQUIRED` covers get `503` with `code: "mfa_unavailable"` instead of a session, so a password alone never signs them in. Fix the table, or set `MFA_REQUIRED=off` and restart to let everyone in on a password while you do.

## Security event log

| Variable | Default | What it does |
|---|---|---|
| `SECURITY_LOG_RETENTION_DAYS` | 365 | Rows in `grc_security_events` older than this are deleted (checked at most hourly). Every event is also written to the app log as a `[security]` JSON line, which this setting does not touch. |

## Sessions and sign-in lockout

| Variable | Default | What it does |
|---|---|---|
| `SESSION_IDLE_MINUTES` | 15 | A browser session ends after this many minutes without a request (ISM-0428). Each request moves the expiry forward (at most one database write a minute per session). API keys are not affected. |
| `SESSION_MAX_HOURS` | 12 | However active, a session ends this many hours after sign-in (ISM-0428), and the user signs in again. |
| `LOGIN_LOCKOUT_THRESHOLD` | 5 | Failed sign-ins for one username, from any IP address, before it is locked. |
| `LOGIN_LOCKOUT_MINUTES` | 15 | Length of the first lock. Each further lock doubles it (15, 30, 60, ...). |
| `LOGIN_LOCKOUT_MAX_MINUTES` | 1440 | The longest a lock can last. |

A locked username gets the same "Invalid username or password." answer as a wrong password, and unknown usernames are locked in the same way, so the lockout does not reveal which usernames exist. The count resets on a successful sign-in, and the history is forgotten a day after the last failure or lock. An admin can lift a lock early with **Manage Users → Unlock** (`POST /v1/auth/users/:id/unlock`) or by resetting the user's password.

Changing your own password (`POST /v1/auth/password`) signs out every other session of the account; an admin password reset signs the user out everywhere. Neither changes the API key.

The lockout is stored in `grc_login_attempts`. Create it with `sql/2026-12-session-timeout-and-lockout.sql` before deploying; the app also creates it on first use when its database user may. If the table cannot be used, sign-in keeps working without the lockout and the server logs `[auth] Login lockout unavailable`.

## Rate limits

Limits are per client IP, per app process, in a fixed window. Each can be changed with `RATE_LIMIT_<NAME>_MAX` (requests per window) and `RATE_LIMIT_<NAME>_WINDOW_MS`. Setting `_MAX` very high effectively turns a limiter off.

| Name | Routes | Default |
|---|---|---|
| `AUTH` | `POST /v1/auth/login`, `POST /v1/auth/setup` (shared) | 10 per 15 min |
| `PASSWORD_CHANGE` | `POST /v1/auth/password` | 10 per 15 min |
| `GLOSSARY_AI` | `POST /v1/glossary/detect`, `POST /v1/glossary/define` (and `/api/glossary/...`) | 20 per 15 min |
| `GLOSSARY_WRITE` | `POST /v1/glossary/terms`, `DELETE /v1/glossary/terms/:id` | 120 per 15 min |
| `OSCAL_PROXY` | `POST /oscal/__proxy` | 120 per 15 min |
| `CATALOG_VIEW` | `POST /v1/search/catalogs/view` | 60 per 15 min |
| `API_KEY` | `POST /v1/auth/api-key` | 20 per 15 min |
| `SECURITY_EVENTS` | `GET /v1/auth/security-events` | 60 per 15 min |
| `CSP_REPORT` | `POST /v1/csp-report` | 200 per 15 min |

Example: `RATE_LIMIT_GLOSSARY_AI_MAX=50`.

### Check that client IPs are real

The app uses `trust proxy = 1`, so the client IP comes from the `X-Forwarded-For` header added by the proxy in front of Node. If that header is missing, every visitor appears to come from `127.0.0.1` and shares one bucket, so ten logins in 15 minutes from anyone would lock everyone out. In production the app writes this line to `stderr.log` once if it detects that case:

```
[security] Rate limiter sees a loopback client IP with no X-Forwarded-For header; ...
```

If you see it, raise the limits (for example `RATE_LIMIT_...` above) until the proxy setup is fixed.

## Database connection

Credentials are never kept in the repository. `db.js` takes each setting from the first of:

1. `DB_HOST`, `DB_USER`, `DB_PASS`, `DB_NAME` environment variables (each one overrides the file);
2. a JSON file outside the app folder: `~/.nism/dbConfig.json` for the user the app runs as, or the path in `NISM_DB_CONFIG`. The format is in [dbConfig.example.json](dbConfig.example.json).

On the cPanel server, environment variables set in **Setup Node.js App** have not reached the app, so use the file:

```sh
mkdir -p ~/.nism && chmod 700 ~/.nism
nano ~/.nism/dbConfig.json        # host, user, password, database
chmod 600 ~/.nism/dbConfig.json
touch ~/calmapit/nism/tmp/restart.txt   # or the app folder's tmp/restart.txt
```

The file lives outside the repository so `git pull`, `git reset --hard`, `git clean` or a fresh clone can never overwrite, delete or commit it, and no web route can serve it. If neither source gives a user and database, every database call fails with a message that names the file it looked for (visible at `/v1/db-health`). `USE_MOCK_DB=true` runs with the in-memory database instead. A `dbConfig.json` in the app folder is ignored by git and no longer read.
