-- 0001_foundations.sql — Identité, sessions, personnages, crews, registre, propriété, audit.
-- MariaDB >= 10.11, InnoDB, utf8mb4. Horodatages UTC DATETIME(3). Montants BIGINT (dollars entiers).
-- STATUT : écrite, NON exécutée sur une base réelle (aucune MariaDB disponible dans la session de création).

CREATE TABLE IF NOT EXISTS schema_migrations (
  version      VARCHAR(64) PRIMARY KEY,
  applied_at   DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  checksum     CHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ───────────── Comptes joueurs ─────────────
CREATE TABLE user_accounts (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id      CHAR(26) NOT NULL UNIQUE,            -- ULID exposé (web, support)
  primary_license VARCHAR(64) NOT NULL UNIQUE,        -- license2 sinon license (D-…)
  created_at     DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  last_seen_at   DATETIME(3) NULL,
  settings       JSON NOT NULL DEFAULT (JSON_OBJECT()),
  status         ENUM('active','suspended','deleted') NOT NULL DEFAULT 'active'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE account_identifiers (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id   BIGINT UNSIGNED NOT NULL,
  kind         ENUM('license','license2','fivem','discord','steam','xbl','live','token') NOT NULL,
  value        VARCHAR(128) NOT NULL,
  first_seen_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  last_seen_at  DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_identifier (kind, value),             -- conflit d'identifiant → détecté, traité par le support
  KEY ix_account (account_id),
  CONSTRAINT fk_ai_account FOREIGN KEY (account_id) REFERENCES user_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sanctions (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id   BIGINT UNSIGNED NOT NULL,
  kind         ENUM('warn','kick','ban','mute','economy_freeze') NOT NULL,
  reason       VARCHAR(500) NOT NULL,
  issued_by    BIGINT UNSIGNED NULL,                  -- admin_users.id (back-office)
  issued_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  expires_at   DATETIME(3) NULL,                      -- NULL = permanent
  revoked_at   DATETIME(3) NULL,
  KEY ix_active (account_id, kind, revoked_at, expires_at),
  CONSTRAINT fk_sanction_account FOREIGN KEY (account_id) REFERENCES user_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE game_sessions (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id    BIGINT UNSIGNED NOT NULL,
  character_id  BIGINT UNSIGNED NULL,
  started_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  ended_at      DATETIME(3) NULL,
  end_reason    VARCHAR(64) NULL,                     -- quit, drop, kick, server_restart
  ip_hash       CHAR(64) NULL,                        -- SHA-256 salé, jamais l'IP brute
  KEY ix_account_time (account_id, started_at),
  KEY ix_open (ended_at),
  CONSTRAINT fk_session_account FOREIGN KEY (account_id) REFERENCES user_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Battement serveur : permet de fermer les périodes ouvertes après un arrêt brutal (D-103).
CREATE TABLE server_heartbeat (
  id           TINYINT UNSIGNED PRIMARY KEY,          -- toujours 1
  boot_id      CHAR(26) NOT NULL,
  last_beat_at DATETIME(3) NOT NULL
) ENGINE=InnoDB;

-- ───────────── Personnages ─────────────
CREATE TABLE characters (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id    BIGINT UNSIGNED NOT NULL,
  slot          TINYINT UNSIGNED NOT NULL,
  first_name    VARCHAR(32) NOT NULL,
  last_name     VARCHAR(32) NOT NULL,
  appearance    JSON NOT NULL,
  level         SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  xp            BIGINT UNSIGNED NOT NULL DEFAULT 0,
  position      JSON NULL,
  tutorial_step VARCHAR(32) NOT NULL DEFAULT 'intro',
  created_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  deleted_at    DATETIME(3) NULL,
  UNIQUE KEY uq_slot (account_id, slot),
  UNIQUE KEY uq_name (first_name, last_name),
  CONSTRAINT fk_char_account FOREIGN KEY (account_id) REFERENCES user_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE character_skills (
  character_id BIGINT UNSIGNED NOT NULL,
  skill        VARCHAR(32) NOT NULL,
  xp           INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (character_id, skill),
  CONSTRAINT fk_skill_char FOREIGN KEY (character_id) REFERENCES characters(id)
) ENGINE=InnoDB;

-- ───────────── Crews ─────────────
CREATE TABLE crews (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id     CHAR(26) NOT NULL UNIQUE,
  name          VARCHAR(40) NOT NULL UNIQUE,
  tag           VARCHAR(5) NOT NULL UNIQUE,
  description   VARCHAR(1000) NOT NULL DEFAULT '',
  logo_url      VARCHAR(255) NULL,
  color_primary CHAR(7) NOT NULL DEFAULT '#FF3D6E',
  color_secondary CHAR(7) NOT NULL DEFAULT '#0E1017',
  level         SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  xp            BIGINT UNSIGNED NOT NULL DEFAULT 0,
  reputation    INT NOT NULL DEFAULT 0,
  founder_character_id BIGINT UNSIGNED NOT NULL,
  approval_threshold BIGINT UNSIGNED NOT NULL DEFAULT 500000,  -- validation collective au-delà
  approvals_required TINYINT UNSIGNED NOT NULL DEFAULT 2,
  status        ENUM('active','dissolving','dissolved') NOT NULL DEFAULT 'active',
  created_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  dissolved_at  DATETIME(3) NULL,
  CONSTRAINT fk_crew_founder FOREIGN KEY (founder_character_id) REFERENCES characters(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE crew_roles (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  crew_id       BIGINT UNSIGNED NOT NULL,
  name          VARCHAR(32) NOT NULL,
  rank_order    SMALLINT UNSIGNED NOT NULL,           -- 0 = fondateur ; plus grand = plus bas
  permissions   JSON NOT NULL,                        -- liste de clés (packages/domain/src/crews/permissions.ts)
  spend_limit_per_tx  BIGINT UNSIGNED NOT NULL DEFAULT 0,
  spend_limit_per_day BIGINT UNSIGNED NOT NULL DEFAULT 0,
  is_founder    BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE KEY uq_role_name (crew_id, name),
  CONSTRAINT fk_role_crew FOREIGN KEY (crew_id) REFERENCES crews(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE crew_members (
  character_id  BIGINT UNSIGNED PRIMARY KEY,          -- PK = un seul crew par joueur (D-007)
  crew_id       BIGINT UNSIGNED NOT NULL,
  role_id       BIGINT UNSIGNED NOT NULL,
  joined_at     DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  KEY ix_crew (crew_id),
  CONSTRAINT fk_cm_char FOREIGN KEY (character_id) REFERENCES characters(id),
  CONSTRAINT fk_cm_crew FOREIGN KEY (crew_id) REFERENCES crews(id),
  CONSTRAINT fk_cm_role FOREIGN KEY (role_id) REFERENCES crew_roles(id)
) ENGINE=InnoDB;

CREATE TABLE crew_membership_history (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  crew_id       BIGINT UNSIGNED NOT NULL,
  character_id  BIGINT UNSIGNED NOT NULL,
  event         ENUM('joined','left','kicked','role_changed','leadership_transferred') NOT NULL,
  actor_character_id BIGINT UNSIGNED NULL,
  details       JSON NULL,
  at            DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  KEY ix_crew_time (crew_id, at)
) ENGINE=InnoDB;

CREATE TABLE crew_invitations (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  crew_id       BIGINT UNSIGNED NOT NULL,
  character_id  BIGINT UNSIGNED NOT NULL,
  kind          ENUM('invitation','application') NOT NULL,
  created_by    BIGINT UNSIGNED NOT NULL,
  status        ENUM('pending','accepted','declined','expired','cancelled') NOT NULL DEFAULT 'pending',
  created_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  expires_at    DATETIME(3) NOT NULL,
  KEY ix_target (character_id, status),
  CONSTRAINT fk_inv_crew FOREIGN KEY (crew_id) REFERENCES crews(id)
) ENGINE=InnoDB;

-- Périodes où au moins un membre actif (non AFK) est connecté (D-008 / D-103).
CREATE TABLE crew_activity_periods (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  crew_id       BIGINT UNSIGNED NOT NULL,
  started_at    DATETIME(3) NOT NULL,
  ended_at      DATETIME(3) NULL,
  end_reason    ENUM('last_member_left','server_stop','recovered_after_crash') NULL,
  KEY ix_crew_time (crew_id, started_at),
  KEY ix_open (ended_at),
  CONSTRAINT fk_cap_crew FOREIGN KEY (crew_id) REFERENCES crews(id)
) ENGINE=InnoDB;
-- Invariant applicatif : au plus une période ouverte par crew (ended_at IS NULL).
-- MariaDB n'a pas d'index partiel : colonne générée unique.
ALTER TABLE crew_activity_periods
  ADD COLUMN open_marker BIGINT UNSIGNED AS (IF(ended_at IS NULL, crew_id, NULL)) PERSISTENT,
  ADD UNIQUE KEY uq_one_open_period (open_marker);

-- ───────────── Registre comptable (D-102) ─────────────
CREATE TABLE ledger_accounts (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_type    ENUM('PLAYER','CREW','ESCROW','SYSTEM') NOT NULL,
  owner_id      BIGINT UNSIGNED NOT NULL,             -- character_id / crew_id / contract_id / 0
  kind          VARCHAR(24) NOT NULL,                 -- cash, bank, MINT, SINK, NPC_MARKET, escrow
  balance       BIGINT NOT NULL DEFAULT 0,
  allow_negative BOOLEAN NOT NULL DEFAULT FALSE,      -- TRUE uniquement pour SYSTEM/MINT
  frozen        BOOLEAN NOT NULL DEFAULT FALSE,
  version       BIGINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_owner_kind (owner_type, owner_id, kind),
  CONSTRAINT ck_balance CHECK (allow_negative OR balance >= 0)
) ENGINE=InnoDB;

CREATE TABLE ledger_transactions (
  id              CHAR(26) PRIMARY KEY,               -- ULID
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  reason          VARCHAR(64) NOT NULL,               -- ex. mission.reward, vehicle.purchase
  origin          VARCHAR(64) NOT NULL,               -- ressource / service émetteur
  actor_character_id BIGINT UNSIGNED NULL,
  metadata        JSON NULL,
  created_at      DATETIME(3) NOT NULL,
  KEY ix_reason_time (reason, created_at),
  KEY ix_actor (actor_character_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE ledger_entries (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tx_id         CHAR(26) NOT NULL,
  account_id    BIGINT UNSIGNED NOT NULL,
  amount        BIGINT NOT NULL,                      -- signé ; somme par tx = 0
  balance_after BIGINT NOT NULL,
  KEY ix_account_time (account_id, id),
  KEY ix_tx (tx_id),
  CONSTRAINT fk_le_tx FOREIGN KEY (tx_id) REFERENCES ledger_transactions(id),
  CONSTRAINT fk_le_account FOREIGN KEY (account_id) REFERENCES ledger_accounts(id)
) ENGINE=InnoDB;

INSERT INTO ledger_accounts (owner_type, owner_id, kind, allow_negative) VALUES
  ('SYSTEM', 0, 'MINT', TRUE),
  ('SYSTEM', 0, 'SINK', FALSE),
  ('SYSTEM', 0, 'NPC_MARKET', FALSE);

-- Validations collectives des dépenses importantes.
CREATE TABLE crew_spend_approvals (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  crew_id       BIGINT UNSIGNED NOT NULL,
  requested_by  BIGINT UNSIGNED NOT NULL,
  action        VARCHAR(64) NOT NULL,
  amount        BIGINT UNSIGNED NOT NULL,
  payload       JSON NOT NULL,
  status        ENUM('pending','approved','rejected','expired','executed') NOT NULL DEFAULT 'pending',
  created_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  expires_at    DATETIME(3) NOT NULL,
  KEY ix_crew_status (crew_id, status)
) ENGINE=InnoDB;

CREATE TABLE crew_spend_approval_votes (
  approval_id   BIGINT UNSIGNED NOT NULL,
  character_id  BIGINT UNSIGNED NOT NULL,
  vote          ENUM('approve','reject') NOT NULL,
  at            DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  PRIMARY KEY (approval_id, character_id),
  CONSTRAINT fk_vote_approval FOREIGN KEY (approval_id) REFERENCES crew_spend_approvals(id)
) ENGINE=InnoDB;

-- ───────────── Biens (propriété générique PLAYER | CREW) ─────────────
CREATE TABLE vehicles (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_type    ENUM('PLAYER','CREW') NOT NULL,
  owner_id      BIGINT UNSIGNED NOT NULL,
  model         VARCHAR(48) NOT NULL,
  plate         VARCHAR(8) NOT NULL UNIQUE,
  status        ENUM('stored','out','destroyed','impounded','delivering') NOT NULL DEFAULT 'stored',
  garage_id     BIGINT UNSIGNED NULL,
  props         JSON NOT NULL,                        -- mods, couleurs, état
  out_session_id BIGINT UNSIGNED NULL,               -- session qui l'a sorti (anti-duplication)
  purchased_by  BIGINT UNSIGNED NULL,                 -- character_id (historique seulement, pas un droit)
  created_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  KEY ix_owner (owner_type, owner_id)
) ENGINE=InnoDB;

CREATE TABLE properties (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  catalog_key   VARCHAR(64) NOT NULL,                 -- référence au catalogue configurable
  owner_type    ENUM('PLAYER','CREW') NULL,           -- NULL = à vendre
  owner_id      BIGINT UNSIGNED NULL,
  purchased_at  DATETIME(3) NULL,
  purchase_price BIGINT UNSIGNED NULL,
  customization JSON NOT NULL DEFAULT (JSON_OBJECT()),
  UNIQUE KEY uq_catalog (catalog_key),
  KEY ix_owner (owner_type, owner_id)
) ENGINE=InnoDB;

CREATE TABLE businesses (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  crew_id       BIGINT UNSIGNED NOT NULL,             -- les entreprises appartiennent aux crews
  type_key      VARCHAR(48) NOT NULL,                 -- nightclub, lab_alpha, warehouse…
  location_key  VARCHAR(64) NOT NULL,
  level         SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  upgrades      JSON NOT NULL DEFAULT (JSON_ARRAY()),
  supplies      BIGINT UNSIGNED NOT NULL DEFAULT 0,   -- en milli-unités
  stock         BIGINT UNSIGNED NOT NULL DEFAULT 0,   -- en milli-unités
  settled_at    DATETIME(3) NOT NULL,                 -- dernier règlement de production
  status        ENUM('operating','halted','raided','sabotaged') NOT NULL DEFAULT 'operating',
  halted_until  DATETIME(3) NULL,
  popularity    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  version       BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_location (location_key),
  KEY ix_crew (crew_id),
  CONSTRAINT fk_biz_crew FOREIGN KEY (crew_id) REFERENCES crews(id)
) ENGINE=InnoDB;

-- ───────────── Police persistante ─────────────
CREATE TABLE police_heat (
  subject_type  ENUM('PLAYER','CREW') NOT NULL,
  subject_id    BIGINT UNSIGNED NOT NULL,
  heat          INT UNSIGNED NOT NULL DEFAULT 0,      -- 0..1000, valeur au moment updated_at
  updated_at    DATETIME(3) NOT NULL,
  PRIMARY KEY (subject_type, subject_id)
) ENGINE=InnoDB;

-- ───────────── Audit ─────────────
CREATE TABLE audit_logs (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  at            DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  actor_type    ENUM('PLAYER','ADMIN','SYSTEM','SERVICE') NOT NULL,
  actor_id      VARCHAR(64) NULL,
  action        VARCHAR(64) NOT NULL,
  target_type   VARCHAR(32) NULL,
  target_id     VARCHAR(64) NULL,
  details       JSON NULL,
  KEY ix_action_time (action, at),
  KEY ix_target (target_type, target_id)
) ENGINE=InnoDB;

-- ───────────── Commerce (Tebex) ─────────────
CREATE TABLE commerce_webhook_events (
  webhook_id    VARCHAR(64) PRIMARY KEY,              -- id du webhook Tebex → idempotence
  type          VARCHAR(64) NOT NULL,
  received_at   DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  payload       JSON NOT NULL,
  processed_at  DATETIME(3) NULL,
  error         VARCHAR(500) NULL
) ENGINE=InnoDB;

CREATE TABLE entitlements (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id    BIGINT UNSIGNED NOT NULL,
  product_key   VARCHAR(64) NOT NULL,
  source_transaction VARCHAR(64) NOT NULL,            -- transaction_id Tebex
  status        ENUM('active','revoked','expired') NOT NULL DEFAULT 'active',
  granted_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  expires_at    DATETIME(3) NULL,
  UNIQUE KEY uq_grant (source_transaction, product_key),
  KEY ix_account (account_id, status),
  CONSTRAINT fk_ent_account FOREIGN KEY (account_id) REFERENCES user_accounts(id)
) ENGINE=InnoDB;

CREATE TABLE entitlement_deliveries (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entitlement_id BIGINT UNSIGNED NOT NULL,
  action        ENUM('grant','revoke') NOT NULL,
  status        ENUM('pending','delivered','failed') NOT NULL DEFAULT 'pending',
  attempts      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  last_error    VARCHAR(500) NULL,
  created_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  delivered_at  DATETIME(3) NULL,
  UNIQUE KEY uq_delivery (entitlement_id, action),
  KEY ix_pending (status, created_at),
  CONSTRAINT fk_del_ent FOREIGN KEY (entitlement_id) REFERENCES entitlements(id)
) ENGINE=InnoDB;
