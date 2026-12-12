-- Session timeout and sign-in lockout (security roadmap items 3 and 4).
--
-- Run once in phpMyAdmin (SQL tab, with the NISM database selected) BEFORE
-- deploying the code. It is safe to run again: it only adds a table that does
-- not exist yet and shortens sessions; it changes no existing columns or data.

-- 1. Failed sign-in counts and temporary locks, one row per username (lower case).
--    The app also creates this table on first use if its database user is allowed
--    to; running it here means it never needs that permission.
CREATE TABLE IF NOT EXISTS grc_login_attempts (
  username VARCHAR(100) NOT NULL PRIMARY KEY,
  failed_count INT NOT NULL DEFAULT 0,
  lockouts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_failed_at DATETIME NULL,
  KEY idx_login_attempts_last_failed (last_failed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Cut every existing 7-day session back to at most 60 minutes from now.
--    (The new code also does this to each old session the next time it is used.)
UPDATE grc_sessions
SET expires_at = LEAST(expires_at, DATE_ADD(NOW(), INTERVAL 60 MINUTE));

-- 3. Optional: remove sessions that have already expired.
DELETE FROM grc_sessions WHERE expires_at <= NOW();
