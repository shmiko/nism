-- Passkeys (WebAuthn) as a sign-in factor (ASVS 5.0 V6; ISM-1173, ISM-1504, ISM-1872).
--
-- Run in phpMyAdmin (SQL tab, with the NISM database selected). It is safe to run
-- before or after deploying the code, and safe to run again: it only adds two tables
-- if they do not exist yet. No existing table or column is changed. MariaDB 10.3
-- compatible.
--
-- The app creates these tables itself the first time someone uses a passkey, if its
-- database user is allowed to. Running it here means it never needs to.

-- One row per passkey. public_key is the credential's public key (SPKI, base64); there
-- is no private key on the server. sign_count catches cloned authenticators.
CREATE TABLE IF NOT EXISTS grc_user_passkeys (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  credential_id VARCHAR(1400) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  credential_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  public_key TEXT NOT NULL,
  alg INT NOT NULL,
  sign_count BIGINT NOT NULL DEFAULT 0,
  transports VARCHAR(255) NULL,
  name VARCHAR(100) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME NULL,
  UNIQUE KEY uq_passkey_credential (credential_hash),
  KEY idx_passkey_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Passkey challenges: each lives 5 minutes and is deleted when used, so a signed
-- answer cannot be replayed.
CREATE TABLE IF NOT EXISTS grc_webauthn_challenges (
  challenge CHAR(43) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id INT NULL,
  purpose VARCHAR(16) NOT NULL,
  expires_at DATETIME NOT NULL,
  KEY idx_webauthn_challenge_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
