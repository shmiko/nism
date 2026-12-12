# NISM security model

What NISM protects, from whom, and how. Written for whoever runs, assesses or changes the app. Assessed against OWASP ASVS 5.0 Level 2 and cross-referenced to the ISM (ISM-0971 asks for ASVS on web applications). A public summary of the latest assessment, without the open items, is served at `/nism/security/asvs` (`public/security/asvs-report.html`); update it when an assessment is re-run. Update this file in the same pull request as any change to authentication, sessions, cryptography, external calls or stored data (ISM-1238, ISM-2033).

Settings named here are described in [`ENVIRONMENT.md`](../../ENVIRONMENT.md).

## 1. What NISM is

A governance, risk and compliance workspace: public, read-only browsing of security frameworks (ISM, PSPF, NIST, E8, ISO and others), and signed-in workspaces where users record Statements of Applicability, RAID items, control mappings and drone/UAS assessments for their systems.

- **Stack:** Node.js and Express, vanilla JavaScript in the browser, MariaDB 10.3, behind LiteSpeed on a cPanel host. The app is mounted at `/nism`.
- **Users:** a small number of named accounts, with role `user` or `admin`. There is no self-registration: the first admin is created once (`/v1/auth/setup`), and admins create the rest.

## 2. Assets

| Asset | Where | Why it matters |
|---|---|---|
| Assessment data: systems, SoA statuses, RAID items, mappings, drone assessments | MariaDB, per workspace | Describes the security posture and weaknesses of real systems. Treat as at least OFFICIAL: Sensitive. |
| Accounts and credentials: password hashes, session tokens, API keys, MFA secrets, recovery codes and passkey public keys | `grc_users`, `grc_sessions`, `grc_user_mfa`, `grc_user_passkeys` | Taking over an account exposes its workspaces; an admin account exposes every user. |
| Security event log | `grc_security_events`, app log | Evidence for incident response (ISM-0580, ISM-1906). |
| Server secrets: database password, `MFA_KEY` or `~/.nism/mfa.key`, `GEMINI_API_KEY`, `SETUP_TOKEN` | `~/.nism/` on the host, outside the web root and the repository | Each one opens a layer above. |
| Framework catalogues | `data/` in the repository | Public data; integrity matters (a tampered control text misleads an assessment). |

## 3. Trust boundaries and data flows

```
Browser ──HTTPS──> LiteSpeed (TLS, /nism) ──> Express app ──> MariaDB (localhost)
                                                 │
                                                 ├──> api.pwnedpasswords.com   (password breach check)
                                                 ├──> generativelanguage.googleapis.com (glossary AI tools)
                                                 ├──> api.github.com, raw.githubusercontent.com (ISM catalogue sync)
                                                 └──> any https:// URL, via the OSCAL proxy (signed-in users)
```

| Boundary | What crosses it | Controls |
|---|---|---|
| Browser to app | Everything a user sends; the browser's session token in the `nism_session` cookie (HttpOnly, SameSite=Strict, Secure over https), an API client's in `Authorization: Bearer`, API key in `X-API-Key` | TLS at LiteSpeed; parameterised SQL; JSON bodies only (100 kB default); rate limits on sign-in, password, MFA, API key, export and AI routes; CSP and security headers on every response; CORS limited to `ALLOWED_ORIGINS`. |
| App to MariaDB | All queries | Credentials in `~/.nism/dbConfig.json` (chmod 600); every value is a `?` placeholder. The two places that build SQL text use a fixed table/column name (`auth.js`) or an integer clamped to 1..2000 (`mappingRoutes.js`). |
| App to Have I Been Pwned | The first 5 hex characters of the SHA-1 of a new password, padded | k-anonymity: the password and full hash never leave the server. 3-second timeout, fails open. `PASSWORD_BREACH_CHECK=off` turns it off. |
| App to Google Gemini | See section 6 | Signed-in users only, rate-limited, inputs capped. |
| App to GitHub | Requests for ISM release lists and files of `AustralianCyberSecurityCentre/ism-oscal` | Admin-only (`/v1/admin/sync-ism`); fixed repository; files are parsed as JSON before use. |
| App to arbitrary URLs (OSCAL proxy) | A URL a signed-in user gives the OSCAL viewer | `https://` only by default; DNS answer checked against private, loopback, link-local and metadata ranges, and the connection pinned to the checked address; redirects re-checked (max 4); 20 MB cap; request body 4 kB. |

## 4. Threats and how they are met

Grouped by STRIDE. "Residual" is what is left after the control.

| Threat | Control | Residual |
|---|---|---|
| **Spoofing:** password guessing or credential stuffing | 15-character minimum, common and breached passwords refused (ISM-0421, ISM-1590); per-username lockout with doubling lock time (5 failures, 15 min first); per-IP rate limits; same answer and timing for unknown users, wrong passwords and locked accounts | A distributed attack on one account is slowed, not stopped: the lock is temporary by design so nobody can lock the admin out forever. |
| **Spoofing:** stolen password | Multi-factor sign-in (passkey or TOTP) required for every user by default (`MFA_REQUIRED=all`, ISM-1173, ISM-1504); a user without it sets it up during their next sign-in, before getting a session; if the MFA table cannot be read, those users are refused rather than let in on a password alone; wrong codes count towards the lockout; each code works once | API keys are single-factor by nature, so admin routes refuse them and need a session (`ADMIN_API_KEYS` is the rollback switch). `MFA_REQUIRED=admins` or `off` weakens this and is a rollback switch only. |
| **Spoofing:** an admin-set password, or a change the user did not make | After an admin resets someone else's password, that user's session and API key reach only the password and MFA routes until they choose a new one (`grc_users.must_change_password`, ISM-1504); at each sign-in the user is shown the password, MFA and API-key changes made to their account since their last sign-in, from the security event log | A user who ignores the notice is not stopped. |
| **Spoofing:** stolen session token or API key | Tokens are 256-bit random; only SHA-256 digests are stored; sessions end after 15 minutes idle and 12 hours after sign-in (ISM-0428); sign-out, password change and admin reset revoke sessions; users can list their sessions (browser, address, sign-in and last-active time) and sign out any one, all others, or everywhere; API keys only in a header, never the URL | A token taken from the browser (e.g. by malware on the device) works until it expires. The browser keeps it in an HttpOnly cookie, so script on the page, an XSS bug included, cannot read it. |
| **Tampering / information disclosure:** cross-site scripting | Text put into HTML goes through `escapeHtml`; no inline scripts or handlers in the pages; `tests/ui-html-safety.test.js` fails on regressions; CSP `script-src 'self'` (report-only until `CSP_ENFORCE=on`) | Until `CSP_ENFORCE=on`, the CSP only reports. `style-src` still allows inline styles. |
| **Tampering:** cross-site request forgery | The session cookie is `SameSite=Strict`, and a request that changes data is signed in by the cookie only when it also carries `X-NISM-Session: cookie`, a header another site cannot add without a CORS preflight that only `ALLOWED_ORIGINS` pass. Bearer tokens and API keys are not sent by browsers on their own | None known. |
| **Tampering:** SQL injection | Parameterised queries throughout (see section 3) | None known. |
| **Tampering:** CSV/formula injection in exports | `csvSafe.js` prefixes cells starting with `= + - @` and tab/CR | None known. |
| **Information disclosure:** one user reading another's workspace | Every workspace route checks membership (`workspaces.js`); refusals are logged as `access.workspace_denied`; isolation tests on mock and MariaDB | Admins can manage users but do not get other users' workspace data through the API. |
| **Information disclosure:** server-side request forgery through the OSCAL proxy | See section 3 | A signed-in user can make the server fetch public `https://` URLs. |
| **Information disclosure:** error details | `sendInternalError` returns a fixed message in production and logs the detail; `/v1/db-health` answers only `connected` or `error` | None known. |
| **Information disclosure:** cached private responses | `Cache-Control: no-store` on every response to a request with a session token or API key, and on every `/v1/auth` route | None known. |
| **Repudiation** | Security event log: sign-ins, lockouts, MFA, password and API-key changes, admin actions, refused access; JSON lines in the app log and rows kept 365 days (ISM-0585, ISM-1405) | The app log on the host is only as durable as cPanel keeps it. Ship it to a central log store if one exists. |
| **Denial of service** | Rate limits; body size caps; catalogue cache with a size limit; upstream byte caps | One small host; no protection against network floods beyond the provider's. |
| **Elevation of privilege:** user to admin, or a leaked admin API key | `requireAdmin` on user management, security log, ISM sync and glossary deletes, accepting only a signed-in session (which passed MFA), never an API key; refusals logged as `access.admin_denied`; the last active admin account cannot delete itself | None known. |
| **Elevation of privilege:** first-run setup hijack | `/v1/auth/setup` works only while there are no users, and in production only with `SETUP_TOKEN` | None once the first admin exists. |

## 5. Cryptography inventory

| Use | Algorithm | Where | Key or salt |
|---|---|---|---|
| Password storage | scrypt (N=2^17, r=8, p=1; `PASSWORD_SCRYPT_LOG_N`), 64-byte output, parameters stored with each hash; older N=2^14 hashes are re-hashed at the next sign-in | `auth.js` | 16-byte random salt per password |
| Session tokens, API keys | 32 random bytes (hex); stored as `h$` + base64 SHA-256 | `auth.js`, `secretsAtRest.js` | none needed: high-entropy secrets |
| Recovery codes | 10 x 50-bit random (base32); stored as SHA-256 digests | `mfa.js` | none needed |
| TOTP | HMAC-SHA-1, 6 digits, 30 s (RFC 6238; SHA-1 is what authenticator apps support) | `mfa.js` | 160-bit random secret per user |
| MFA secret at rest | AES-256-GCM, 96-bit random IV, sub-key by HMAC-SHA-256 | `mfa.js` | `MFA_KEY` or `~/.nism/mfa.key` |
| MFA challenge tokens (5 min) | HMAC-SHA-256 | `mfa.js` | sub-key of the MFA key |
| Passkeys (WebAuthn) | ES256 (P-256), EdDSA (Ed25519) or RS256 (2048+ bits) signatures, checked with Node's `crypto`; user verification required; one-time 256-bit challenges (5 min); RP ID hash, origin and signature counter checked | `webauthn.js` | public keys only on the server |
| Breach check | SHA-1 prefix (HIBP protocol, not storage) | `passwordPolicy.js` | n/a |
| Constant-time compares | `crypto.timingSafeEqual` | `auth.js`, `authRoutes.js`, `mfa.js` | n/a |
| TLS | Terminated by LiteSpeed; see `/nism/security/tls` for the last scan | host | host certificate |

All randomness comes from Node's `crypto.randomBytes`. There is no home-made cipher. Rotating `MFA_KEY` makes existing enrolments unreadable: users then sign in with a recovery code, or an admin resets their MFA.

## 6. Google Gemini (glossary AI tools)

The glossary's **Detect terms** and **Define term** tools send text to Google's Gemini API when `GEMINI_API_KEY` is set. Without a key the tools answer "not configured" and nothing is sent.

- **What is sent:** for Detect, the text the user pasted (cut to 15,000 characters) and up to 35 control titles and descriptions from the public catalogues; for Define, the term and the optional context the user typed (2,000 characters at most). Nothing from the database: no workspace, SoA, RAID or account data.
- **Who can send it:** signed-in users only, rate-limited (`RATE_LIMIT_GLOSSARY_AI_*`).
- **Where it goes:** `generativelanguage.googleapis.com`, a service outside Australia, under Google's API terms. The key travels in a request header, not the URL.
- **What users must not paste:** anything classified or sensitive, including descriptions of their own systems' weaknesses. The tools are for public framework text and general terms. If the deployment may hold classified information, leave `GEMINI_API_KEY` unset.
- **What comes back** is treated as untrusted text: parsed as JSON, shown escaped, and saved to the glossary only when a user chooses to.

## 7. Input validation rules

- Request bodies are JSON (`express.json`, 100 kB). Routes read fields with `String(...)`/`Number(...)` and ignore unknown ones.
- Enumerations are checked against fixed lists before they are stored: RAID type, severity and status; SoA statuses; drone assessment statuses; user roles (anything else becomes `user`).
- Lengths: username up to 100 characters (as stored); password 15 to 256; glossary term 200, context 2,000, detect text 20,000; CSP reports 8 kB; OSCAL proxy request 4 kB.
- Identifiers in URLs are parsed with `parseInt` and refused when not numbers; catalogue IDs are looked up, never interpolated.
- Output encoding is the second line: anything shown in the browser is escaped at the point it is put into HTML (section 4).

## 8. Dependencies

Server (`package.json`): `express` 4, `mysql2` 3, `@google/genai` 3. Development only: `@playwright/test`. OSCAL viewer (`oscal-viewer/package.json`, built into `public/oscal/`): React 19, react-router, react-markdown, marked, mermaid, DOMPurify, lucide-react. Vendored in `public/vendor/`: `qrcode.js` from qrcode-generator 1.4.4 (MIT), for the MFA setup QR code.

- Framework data under `data/` is public catalogue text. `data/asvs/asvs_5.0.0.json` is converted from OWASP's own JSON export by `scripts/importAsvs.js`, which records the source URL and its SHA-256; the ASVS is CC BY-SA 4.0, and the explorer tab credits it.
- `npm audit --audit-level=high` runs in CI on every pull request and weekly; CodeQL scans every pull request.
- Keep the vendored file at a released version and record it here when it changes.
- Known gap: `oscal-viewer/package-lock.json` is out of step with its `package.json`, so the viewer's CI job fails at `npm ci`. Regenerate the lock file before the next viewer change.

## 9. Secrets and keys on the host

All under `~/.nism/` (outside the web root and the repository), readable only by the app's user (chmod 600):

| File | Holds | If lost | If leaked |
|---|---|---|---|
| `dbConfig.json` | Database credentials | App cannot start | Rotate the database password in cPanel |
| `settings.json` | Settings, possibly `GEMINI_API_KEY`, `MFA_KEY` | Defaults apply | Rotate the Gemini key in Google AI Studio; for `MFA_KEY` see section 5 |
| `mfa.key` (when `MFA_KEY` is not set) | MFA encryption key | Every user needs a recovery code or an admin MFA reset | Reset MFA for everyone and generate a new key |

Back up `~/.nism/` with the database. Never commit any of it.

## 10. Known gaps and next steps

- `CSP_ENFORCE` is off until the report-only policy has run clean in production for a while.
