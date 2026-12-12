-- TEST FIXTURE ONLY. NOT the production schema.
--
-- The repository has no DDL for these nine tables (see DATABASE_ANALYSIS.md §1).
-- This schema is *inferred* from the SQL in the route files and from the
-- in-memory mock in db.js, so the characterisation tests can drive the real
-- MySQL code path. Column types, collations and keys are guesses; replace this
-- file with `SHOW CREATE TABLE` output from production once roadmap item 0.2
-- (baseline capture) is done, then re-record the MySQL golden files.
--
-- Unique keys are the ones implied by ON DUPLICATE KEY UPDATE statements.
-- grc_glossary_terms and grc_catalog_stats are deliberately absent: the app
-- creates them at runtime (glossaryStore.ensureTable / ensureCatalogStatsTable).

CREATE TABLE grc_users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'user',
  api_key VARCHAR(64) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_api_key (api_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE grc_sessions (
  token VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id INT NOT NULL,
  expires_at DATETIME NOT NULL,
  KEY idx_sessions_user (user_id),
  KEY idx_sessions_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE grc_systems (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  name VARCHAR(200) NOT NULL,
  classification VARCHAR(20) NOT NULL DEFAULT 'P',
  description TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_systems_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE grc_assessments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  system_id INT NOT NULL,
  framework VARCHAR(30) NOT NULL,
  control_id VARCHAR(60) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Not Assessed',
  assessed_revision INT NULL,
  owner VARCHAR(120) NULL,
  risk_rating VARCHAR(20) NULL,
  notes TEXT NULL,
  evidence_ref VARCHAR(255) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_assessment (system_id, framework, control_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE grc_mappings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  source_framework VARCHAR(30) NOT NULL,
  source_id VARCHAR(60) NOT NULL,
  target_framework VARCHAR(30) NOT NULL,
  target_id VARCHAR(60) NOT NULL,
  relationship VARCHAR(20) NOT NULL DEFAULT 'Related',
  notes VARCHAR(500) NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_mapping (source_framework, source_id, target_framework, target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE grc_raid_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  system_id INT NOT NULL,
  user_id INT NOT NULL,
  raid_type VARCHAR(20) NOT NULL DEFAULT 'Risk',
  framework VARCHAR(30) NULL,
  control_id VARCHAR(40) NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NULL,
  severity VARCHAR(20) NOT NULL DEFAULT 'Medium',
  status VARCHAR(20) NOT NULL DEFAULT 'Open',
  owner VARCHAR(120) NULL,
  due_date DATE NULL,
  mitigation TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_raid_system (system_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE drone_assets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(200) NOT NULL,
  registration_id VARCHAR(100) NULL,
  manufacturer_model VARCHAR(200) NULL,
  gcs_type VARCHAR(100) NULL,
  c2_encryption VARCHAR(100) NULL,
  firmware_version VARCHAR(100) NULL,
  op_category VARCHAR(30) NULL DEFAULT 'VLOS',
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_drone_assets_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE drone_controls (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL DEFAULT 0,
  control_code VARCHAR(40) NOT NULL,
  source VARCHAR(40) NOT NULL,
  category VARCHAR(100) NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  guidance TEXT NULL,
  UNIQUE KEY uq_drone_control (user_id, control_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE drone_assessments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  drone_id INT NOT NULL,
  control_id INT NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Not Assessed',
  risk_rating VARCHAR(20) NULL,
  owner VARCHAR(120) NULL,
  evidence_ref VARCHAR(255) NULL,
  notes TEXT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_drone_assessment (drone_id, control_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
