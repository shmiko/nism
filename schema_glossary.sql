-- =========================================================================
-- GRC Command Center — Database Schema Setup for cPanel / MySQL / MariaDB
-- Table: grc_glossary_terms (Stores cybersecurity & GRC terms and acronyms)
-- =========================================================================

CREATE TABLE IF NOT EXISTS grc_glossary_terms (
  id VARCHAR(64) PRIMARY KEY,
  term VARCHAR(128) NOT NULL,
  expansion VARCHAR(255),
  category VARCHAR(128),
  definition TEXT,
  frameworks TEXT,
  sample_context TEXT,
  source VARCHAR(128),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
