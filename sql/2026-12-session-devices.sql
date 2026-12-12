-- Let users see and end their own sessions (ASVS 5.0 re-run, fix 5; ISM-0428).
--
-- Run once in phpMyAdmin (SQL tab, with the NISM database selected), then restart
-- the app. Safe to run again: it only adds columns that do not exist yet.
-- Until it is run the sessions list works, but shows no browser or address.

ALTER TABLE grc_sessions
  ADD COLUMN IF NOT EXISTS user_agent VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS ip VARCHAR(45) NULL;
