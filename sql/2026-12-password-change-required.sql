-- Require a new password after an admin reset (ASVS 5.0 re-run, fix 4; ISM-1504).
--
-- Run once in phpMyAdmin (SQL tab, with the NISM database selected), then restart
-- the app. Safe to run again: it only adds a column that does not exist yet.
-- Until it is run the app keeps working, but a reset password is not forced to
-- change, and the app log says so once.

ALTER TABLE grc_users
  ADD COLUMN IF NOT EXISTS must_change_password TINYINT(1) NOT NULL DEFAULT 0;
