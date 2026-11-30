-- 0012 — Descentes de police sur les biens (D-129). ADDITIVE.
-- Rollback : DROP TABLE police_raids;
CREATE TABLE IF NOT EXISTS police_raids (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  property_id  BIGINT UNSIGNED NOT NULL,                 -- owned_properties.id
  owner_type   ENUM('PLAYER','CREW') NOT NULL,
  owner_id     BIGINT UNSIGNED NOT NULL,
  at           DATETIME(3) NOT NULL,
  seized       JSON NOT NULL,                            -- [{ name, count, label }]
  reason       VARCHAR(32) NOT NULL,                     -- heat | staff
  KEY ix_property_time (property_id, at)
) ENGINE=InnoDB;
