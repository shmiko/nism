-- Company workspaces, phase 1 (workspaces decision, December 2026).
--
-- Run once in phpMyAdmin (SQL tab, with the NISM database selected) BEFORE deploying
-- the code, then once more after the deploy to pick up anything created in between.
-- It is safe to run any number of times, needs MariaDB 10.3 or later, and only adds:
-- two new tables, new nullable columns and indexes, and one personal workspace per
-- user. It deletes nothing and changes no existing values except filling the new
-- workspace_id columns that are still empty.
--
-- After it runs, every user owns one personal workspace holding exactly the systems,
-- drones and custom drone controls they own today, so nobody sees anything new.
--
-- To undo (only before any shared workspace exists), drop the two new tables and the
-- workspace_id / updated_by columns; the old user_id columns are untouched.

-- 1. Workspaces. personal_for is the user whose personal workspace this is (one each).
CREATE TABLE IF NOT EXISTS grc_workspaces (
  id INT(11) NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  personal_for INT(11) DEFAULT NULL,
  created_by INT(11) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ws_personal (personal_for)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 2. Who belongs to which workspace, and with what role.
CREATE TABLE IF NOT EXISTS grc_workspace_members (
  workspace_id INT(11) NOT NULL,
  user_id INT(11) NOT NULL,
  role ENUM('owner','editor','viewer') NOT NULL DEFAULT 'viewer',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, user_id),
  KEY idx_wsm_user (user_id),
  CONSTRAINT fk_wsm_workspace FOREIGN KEY (workspace_id) REFERENCES grc_workspaces (id) ON DELETE CASCADE,
  CONSTRAINT fk_wsm_user FOREIGN KEY (user_id) REFERENCES grc_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 3. What each workspace owns. drone_controls.workspace_id stays NULL for the shared
--    built-in library (user_id 0).
ALTER TABLE grc_systems
  ADD COLUMN IF NOT EXISTS workspace_id INT(11) DEFAULT NULL AFTER user_id,
  ADD KEY IF NOT EXISTS idx_sys_ws (workspace_id);
ALTER TABLE drone_assets
  ADD COLUMN IF NOT EXISTS workspace_id INT(11) DEFAULT NULL AFTER user_id,
  ADD KEY IF NOT EXISTS idx_drone_ws (workspace_id);
ALTER TABLE drone_controls
  ADD COLUMN IF NOT EXISTS workspace_id INT(11) DEFAULT NULL AFTER user_id,
  ADD UNIQUE KEY IF NOT EXISTS uq_drone_ctrl_ws_code (workspace_id, control_code);

-- 4. Who last changed a shared record (ISM-0585: the relevant user on each event).
ALTER TABLE grc_assessments ADD COLUMN IF NOT EXISTS updated_by INT(11) DEFAULT NULL AFTER evidence_ref;
ALTER TABLE grc_raid_items ADD COLUMN IF NOT EXISTS updated_by INT(11) DEFAULT NULL AFTER mitigation;
ALTER TABLE drone_assessments ADD COLUMN IF NOT EXISTS updated_by INT(11) DEFAULT NULL AFTER notes;

-- 5. Authors may be erased while their work stays in a shared workspace, so these
--    author columns must accept NULL (widening only; existing values are kept).
ALTER TABLE grc_raid_items MODIFY COLUMN user_id INT(11) DEFAULT NULL;
ALTER TABLE drone_assets MODIFY COLUMN user_id INT(11) DEFAULT NULL;

-- 6. One personal workspace per user, with that user as its owner.
INSERT INTO grc_workspaces (name, personal_for, created_by)
SELECT CONCAT(u.username, '''s workspace'), u.id, u.id
FROM grc_users u
WHERE NOT EXISTS (SELECT 1 FROM grc_workspaces w WHERE w.personal_for = u.id);

INSERT IGNORE INTO grc_workspace_members (workspace_id, user_id, role)
SELECT w.id, w.personal_for, 'owner'
FROM grc_workspaces w
JOIN grc_users u ON u.id = w.personal_for;

-- 7. Move what each user owns into their personal workspace.
UPDATE grc_systems s JOIN grc_workspaces w ON w.personal_for = s.user_id
SET s.workspace_id = w.id
WHERE s.workspace_id IS NULL;

UPDATE drone_assets d JOIN grc_workspaces w ON w.personal_for = d.user_id
SET d.workspace_id = w.id
WHERE d.workspace_id IS NULL;

UPDATE drone_controls c JOIN grc_workspaces w ON w.personal_for = c.user_id
SET c.workspace_id = w.id
WHERE c.workspace_id IS NULL AND c.user_id <> 0;

-- 8. Check: every count below should be 0. Anything else is a row with no owner
--    (for example a system created before sign-in existed); report it, don't guess.
SELECT
  (SELECT COUNT(*) FROM grc_systems WHERE workspace_id IS NULL) AS systems_without_workspace,
  (SELECT COUNT(*) FROM drone_assets WHERE workspace_id IS NULL) AS drones_without_workspace,
  (SELECT COUNT(*) FROM drone_controls WHERE workspace_id IS NULL AND user_id <> 0) AS custom_controls_without_workspace,
  (SELECT COUNT(*) FROM grc_users u WHERE NOT EXISTS (
     SELECT 1 FROM grc_workspace_members m WHERE m.user_id = u.id AND m.role = 'owner')) AS users_without_workspace;
