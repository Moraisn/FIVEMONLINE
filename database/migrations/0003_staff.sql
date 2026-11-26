-- 0003 — Staff (D-114 / D-116) : grades, attribution, reports, configuration à chaud.
-- Migration ADDITIVE uniquement. Rollback : DROP des 5 tables ci-dessous (aucune donnée existante touchée).

CREATE TABLE staff_roles (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(32) NOT NULL,
  rank_level   SMALLINT UNSIGNED NOT NULL,            -- plus grand = plus haut ; unique pour une hiérarchie stricte
  color        CHAR(7) NOT NULL DEFAULT '#FFFFFF',
  permissions  JSON NOT NULL,                         -- liste validée par packages/domain/src/staff/permissions.ts
  created_at   DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY ux_staff_role_name (name),
  UNIQUE KEY ux_staff_role_rank (rank_level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE account_staff_roles (
  account_id   BIGINT UNSIGNED PRIMARY KEY,           -- un seul grade par compte
  role_id      INT UNSIGNED NOT NULL,
  granted_by   BIGINT UNSIGNED NULL,                  -- compte ayant attribué (NULL = console / ACE)
  granted_at   DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  CONSTRAINT fk_asr_account FOREIGN KEY (account_id) REFERENCES user_accounts(id),
  CONSTRAINT fk_asr_role FOREIGN KEY (role_id) REFERENCES staff_roles(id)
) ENGINE=InnoDB;

CREATE TABLE staff_reports (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reporter_account BIGINT UNSIGNED NOT NULL,
  reporter_character BIGINT UNSIGNED NULL,
  message         VARCHAR(500) NOT NULL,
  status          ENUM('open','claimed','closed') NOT NULL DEFAULT 'open',
  claimed_by      BIGINT UNSIGNED NULL,
  created_at      DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  closed_at       DATETIME(3) NULL,
  KEY ix_report_status (status, created_at),
  CONSTRAINT fk_report_account FOREIGN KEY (reporter_account) REFERENCES user_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Configuration à chaud (équivalent ConfigManager de Vision), historisée.
CREATE TABLE server_config (
  config_key   VARCHAR(64) PRIMARY KEY,
  value        JSON NOT NULL,
  version      INT UNSIGNED NOT NULL DEFAULT 1,
  updated_by   BIGINT UNSIGNED NULL,
  updated_at   DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3)
) ENGINE=InnoDB;

CREATE TABLE server_config_history (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  config_key   VARCHAR(64) NOT NULL,
  version      INT UNSIGNED NOT NULL,
  value        JSON NOT NULL,
  updated_by   BIGINT UNSIGNED NULL,
  updated_at   DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY ux_config_version (config_key, version)
) ENGINE=InnoDB;

-- Grades par défaut (modifiables ensuite depuis la Gestion).
INSERT INTO staff_roles (name, rank_level, color, permissions) VALUES
  ('Fondateur',      100, '#FF3D6E', JSON_ARRAY('*')),
  ('Administrateur',  80, '#FFB23D', JSON_ARRAY('menu','players.*','sanctions.*','money.give','reports.handle','tools.*','announce','staff.manage','gestion.view','gestion.config','gestion.logs','gestion.boutique')),
  ('Modérateur',      50, '#2E7BFF', JSON_ARRAY('menu','players.view','players.teleport','players.freeze','players.heal','players.spectate','players.kick','sanctions.warn','sanctions.ban','reports.handle','tools.*','announce')),
  ('Support',         20, '#3DFFB1', JSON_ARRAY('menu','players.view','players.teleport','reports.handle','tools.noclip','sanctions.warn'));
