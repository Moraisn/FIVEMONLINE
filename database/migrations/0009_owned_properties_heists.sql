-- 0009 — Biens possédés (modèle « chacun son exemplaire », D-120) et progression des gros braquages. ADDITIVE.
-- La table `properties` de 0001 (un propriétaire par lieu) reste en place, inutilisée par ce modèle.
-- Rollback : DROP TABLE heist_progress; DROP TABLE owned_properties;

CREATE TABLE IF NOT EXISTS owned_properties (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  catalog_key    VARCHAR(64) NOT NULL,                  -- identifiant du bien (Gestion → Propriétés)
  owner_type     ENUM('PLAYER','CREW') NOT NULL,
  owner_id       BIGINT UNSIGNED NOT NULL,
  purchase_price BIGINT UNSIGNED NOT NULL,
  purchase_key   VARCHAR(96) NOT NULL,                  -- clé d'idempotence de l'achat (registre)
  purchased_by   BIGINT UNSIGNED NOT NULL,              -- personnage acheteur
  purchased_at   DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),
  UNIQUE KEY uq_owner_property (owner_type, owner_id, catalog_key),
  UNIQUE KEY uq_purchase_key (purchase_key),
  KEY ix_catalog (catalog_key)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS heist_progress (
  leader_character BIGINT UNSIGNED NOT NULL,
  heist_id         VARCHAR(40) NOT NULL,
  preps_done       JSON NOT NULL,
  cooldown_until   DATETIME(3) NULL,
  updated_at       DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3), -- mis à jour par fw-core
  PRIMARY KEY (leader_character, heist_id)
) ENGINE=InnoDB;
