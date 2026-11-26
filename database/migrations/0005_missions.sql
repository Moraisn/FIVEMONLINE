-- 0005 — Historique des missions (Phase 4) : décroissance de répétition, recharges persistantes, audit économique.
-- ADDITIVE. Rollback : DROP TABLE mission_runs;
CREATE TABLE mission_runs (
  id               CHAR(26) PRIMARY KEY,                -- ULID du run
  mission_id       VARCHAR(40) NOT NULL,
  leader_character BIGINT UNSIGNED NOT NULL,
  crew_id          BIGINT UNSIGNED NULL,
  participants     JSON NOT NULL,
  status           ENUM('active','success','failed','abandoned') NOT NULL DEFAULT 'active',
  fail_reason      VARCHAR(32) NULL,
  reward_total     INT UNSIGNED NULL,
  started_at       DATETIME(3) NOT NULL,
  ended_at         DATETIME(3) NULL,
  KEY ix_mission_leader (leader_character, mission_id, ended_at),
  KEY ix_mission_status (status, started_at)
) ENGINE=InnoDB;
