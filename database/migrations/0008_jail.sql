-- 0008 — Prison (D-013) : peine en cours par personnage, temps restant compté uniquement en ligne. ADDITIVE.
-- Rollback : DROP TABLE jail_sentences;
CREATE TABLE IF NOT EXISTS jail_sentences (
  character_id  BIGINT UNSIGNED PRIMARY KEY,          -- une peine en cours au plus
  remaining_ms  INT UNSIGNED NOT NULL,                  -- temps restant (décompté par fw-core quand le joueur est connecté)
  initial_ms    INT UNSIGNED NOT NULL,
  reason        VARCHAR(120) NOT NULL,                  -- arrest | staff:<raison>
  wanted_level  TINYINT UNSIGNED NOT NULL DEFAULT 0,
  issued_by     BIGINT UNSIGNED NULL,                   -- compte staff (jail manuel) sinon NULL
  started_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3), -- mis à jour par fw-core
  CONSTRAINT fk_jail_char FOREIGN KEY (character_id) REFERENCES characters(id)
) ENGINE=InnoDB;
