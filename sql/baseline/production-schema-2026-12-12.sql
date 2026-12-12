-- Production schema baseline, captured 2026-12-12 with mysqldump (structure only, no data)
-- Server version: 10.3.39-MariaDB-cll-lve
--
-- This is the reference for what production looks like. It is NOT a script to run:
-- every table starts with DROP TABLE. Changes to production go in dated, additive,
-- idempotent scripts under sql/ (see sql/2026-12-session-timeout-and-lockout.sql).
-- When production changes, capture it again and replace this file.
--
-- The test fixture tests/characterisation/fixtures/mariadb-schema.sql is these same
-- CREATE TABLE statements; keep the two in step.

/*!40101 SET NAMES utf8mb4 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;

DROP TABLE IF EXISTS `drone_assessments`;
CREATE TABLE `drone_assessments` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `drone_id` int(11) NOT NULL,
  `control_id` int(11) NOT NULL,
  `status` enum('Not Assessed','Compliant','Partially Compliant','Non-Compliant','Not Applicable') NOT NULL DEFAULT 'Not Assessed',
  `risk_rating` enum('Low','Medium','High','Extreme') DEFAULT NULL,
  `owner` varchar(120) DEFAULT NULL,
  `evidence_ref` varchar(500) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_drone_assess` (`drone_id`,`control_id`),
  KEY `fk_da_ctrl` (`control_id`),
  CONSTRAINT `fk_da_ctrl` FOREIGN KEY (`control_id`) REFERENCES `drone_controls` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_da_drone` FOREIGN KEY (`drone_id`) REFERENCES `drone_assets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

DROP TABLE IF EXISTS `drone_assets`;
CREATE TABLE `drone_assets` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `name` varchar(120) NOT NULL,
  `registration_id` varchar(60) DEFAULT NULL,
  `manufacturer_model` varchar(120) DEFAULT NULL,
  `gcs_type` varchar(120) DEFAULT NULL,
  `c2_encryption` varchar(100) DEFAULT NULL,
  `firmware_version` varchar(80) DEFAULT NULL,
  `op_category` varchar(60) NOT NULL DEFAULT 'VLOS',
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_drone_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

DROP TABLE IF EXISTS `drone_controls`;
CREATE TABLE `drone_controls` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL DEFAULT 0,
  `control_code` varchar(40) NOT NULL,
  `source` enum('ISO 21384-3','Drone Cyber','CASA / Custom') NOT NULL DEFAULT 'Drone Cyber',
  `category` varchar(100) NOT NULL,
  `title` varchar(200) NOT NULL,
  `description` text NOT NULL,
  `guidance` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_drone_ctrl_code` (`user_id`,`control_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

DROP TABLE IF EXISTS `grc_assessments`;
CREATE TABLE `grc_assessments` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `system_id` int(11) NOT NULL,
  `framework` varchar(30) NOT NULL DEFAULT 'ISM',
  `control_id` varchar(40) NOT NULL,
  `status` enum('Not Assessed','Compliant','Partially Compliant','Non-Compliant','Not Applicable') NOT NULL DEFAULT 'Not Assessed',
  `assessed_revision` int(11) DEFAULT NULL,
  `owner` varchar(120) DEFAULT NULL,
  `risk_rating` enum('Low','Medium','High','Extreme') DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `evidence_ref` varchar(500) DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_system_fw_control` (`system_id`,`framework`,`control_id`),
  CONSTRAINT `fk_assessment_system` FOREIGN KEY (`system_id`) REFERENCES `grc_systems` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

DROP TABLE IF EXISTS `grc_catalog_stats`;
CREATE TABLE `grc_catalog_stats` (
  `catalog_key` varchar(40) NOT NULL,
  `added_order` int(11) NOT NULL DEFAULT 0,
  `added_at` datetime NOT NULL DEFAULT current_timestamp(),
  `view_count` int(11) NOT NULL DEFAULT 0,
  `last_viewed_at` datetime DEFAULT NULL,
  PRIMARY KEY (`catalog_key`),
  KEY `idx_catalog_recent` (`added_at`,`added_order`),
  KEY `idx_catalog_popular` (`view_count`,`last_viewed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

DROP TABLE IF EXISTS `grc_glossary_terms`;
CREATE TABLE `grc_glossary_terms` (
  `id` varchar(64) NOT NULL,
  `term` varchar(128) NOT NULL,
  `expansion` varchar(255) DEFAULT NULL,
  `category` varchar(128) DEFAULT NULL,
  `definition` text DEFAULT NULL,
  `frameworks` text DEFAULT NULL,
  `sample_context` text DEFAULT NULL,
  `source` varchar(128) DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `grc_login_attempts`;
CREATE TABLE `grc_login_attempts` (
  `username` varchar(100) NOT NULL,
  `failed_count` int(11) NOT NULL DEFAULT 0,
  `lockouts` int(11) NOT NULL DEFAULT 0,
  `locked_until` datetime DEFAULT NULL,
  `last_failed_at` datetime DEFAULT NULL,
  PRIMARY KEY (`username`),
  KEY `idx_login_attempts_last_failed` (`last_failed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `grc_mappings`;
CREATE TABLE `grc_mappings` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `source_framework` varchar(30) NOT NULL,
  `source_id` varchar(40) NOT NULL,
  `target_framework` varchar(30) NOT NULL,
  `target_id` varchar(40) NOT NULL,
  `relationship` enum('Equivalent','Supports','Partial','Related') NOT NULL DEFAULT 'Related',
  `notes` varchar(500) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mapping` (`source_framework`,`source_id`,`target_framework`,`target_id`),
  KEY `idx_src` (`source_framework`,`source_id`),
  KEY `idx_tgt` (`target_framework`,`target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

DROP TABLE IF EXISTS `grc_raid_items`;
CREATE TABLE `grc_raid_items` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `system_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `raid_type` enum('Risk','Assumption','Issue','Dependency') NOT NULL DEFAULT 'Risk',
  `framework` varchar(30) DEFAULT NULL,
  `control_id` varchar(40) DEFAULT NULL,
  `title` varchar(200) NOT NULL,
  `description` text DEFAULT NULL,
  `severity` enum('Low','Medium','High','Extreme') NOT NULL DEFAULT 'Medium',
  `status` enum('Open','In Progress','Mitigated','Accepted','Closed') NOT NULL DEFAULT 'Open',
  `owner` varchar(120) DEFAULT NULL,
  `due_date` date DEFAULT NULL,
  `mitigation` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_raid_sys` (`system_id`),
  KEY `idx_raid_ctrl` (`system_id`,`framework`,`control_id`),
  CONSTRAINT `fk_raid_system` FOREIGN KEY (`system_id`) REFERENCES `grc_systems` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

DROP TABLE IF EXISTS `grc_sessions`;
CREATE TABLE `grc_sessions` (
  `token` varchar(64) NOT NULL,
  `user_id` int(11) NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`token`),
  KEY `fk_session_user` (`user_id`),
  CONSTRAINT `fk_session_user` FOREIGN KEY (`user_id`) REFERENCES `grc_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

DROP TABLE IF EXISTS `grc_systems`;
CREATE TABLE `grc_systems` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `name` varchar(150) NOT NULL,
  `classification` varchar(20) NOT NULL DEFAULT 'P',
  `description` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_sys_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

DROP TABLE IF EXISTS `grc_users`;
CREATE TABLE `grc_users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(80) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('admin','user') NOT NULL DEFAULT 'user',
  `api_key` varchar(64) NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  UNIQUE KEY `api_key` (`api_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
