-- Hash session tokens and API keys at rest, and add the security event log
-- (ASVS 5.0 scorecard fixes 4 and 5).
--
-- Run in phpMyAdmin (SQL tab, with the NISM database selected). It is safe to run
-- before or after deploying the code, and safe to run again:
--   * it adds one table if it does not exist yet;
--   * it converts only values that are still in plaintext (WHERE ... NOT LIKE 'h$%').
-- No column is added, changed or dropped. MariaDB 10.3 compatible.
--
-- The app does steps 1 and 2 itself on its first sign-in check after the deploy,
-- if its database user is allowed to; running them here means it never needs to.

-- 1. Security event log: sign-ins, lockouts, password and API key changes,
--    admin actions and refused access. Read it in the app (Manage Users >
--    Show Security Log). Rows older than 365 days are pruned by the app.
CREATE TABLE IF NOT EXISTS grc_security_events (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  occurred_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  event VARCHAR(64) NOT NULL,
  outcome VARCHAR(16) NOT NULL,
  username VARCHAR(100) NULL,
  user_id INT NULL,
  actor_id INT NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  detail VARCHAR(1000) NULL,
  KEY idx_security_events_time (occurred_at),
  KEY idx_security_events_event (event, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Replace each plaintext session token and API key with its SHA-256 digest,
--    in the form 'h$' + base64 (46 characters, fits the existing VARCHAR(64)).
--    Anyone signed in stays signed in and existing API keys keep working: the app
--    hashes what the browser or script sends and compares digests.
UPDATE grc_sessions
SET token = CONCAT('h$', TO_BASE64(UNHEX(SHA2(token, 256))))
WHERE token NOT LIKE 'h$%';

UPDATE grc_users
SET api_key = CONCAT('h$', TO_BASE64(UNHEX(SHA2(api_key, 256))))
WHERE api_key NOT LIKE 'h$%';

-- 3. Check: both counts should be 0.
SELECT
  (SELECT COUNT(*) FROM grc_sessions WHERE token NOT LIKE 'h$%') AS plaintext_sessions_left,
  (SELECT COUNT(*) FROM grc_users WHERE api_key NOT LIKE 'h$%') AS plaintext_api_keys_left;
