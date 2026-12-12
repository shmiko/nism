-- Multi-factor sign-in (ASVS 5.0 scorecard fix 8; ISM-1173, ISM-1504).
--
-- Run in phpMyAdmin (SQL tab, with the NISM database selected). It is safe to run
-- before or after deploying the code, and safe to run again: it only adds one table
-- if it does not exist yet. No existing table or column is changed. MariaDB 10.3
-- compatible.
--
-- The app creates this table itself the first time someone signs in, if its database
-- user is allowed to. Running it here means it never needs to. If the table can be
-- neither created nor read, sign-in carries on with a password only and the problem
-- is written to the app log and the security log.

-- One row per user who has started or finished setting up an authenticator app.
--   secret / pending_secret  TOTP secret, encrypted with AES-256-GCM (key: MFA_KEY or ~/.nism/mfa.key)
--   last_step                 the last 30-second step used, so a code works only once
--   recovery_codes            JSON array of SHA-256 digests of the unused recovery codes
CREATE TABLE IF NOT EXISTS grc_user_mfa (
  user_id INT NOT NULL PRIMARY KEY,
  secret VARCHAR(255) NULL,
  pending_secret VARCHAR(255) NULL,
  pending_at DATETIME NULL,
  enabled_at DATETIME NULL,
  last_step BIGINT NULL,
  recovery_codes TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- To check afterwards: who has multi-factor sign-in on.
-- SELECT u.username, m.enabled_at FROM grc_user_mfa m JOIN grc_users u ON u.id = m.user_id WHERE m.enabled_at IS NOT NULL;
