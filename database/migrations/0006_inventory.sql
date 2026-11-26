-- 0006 — Items et inventaires (repris de Vision, adaptés). ADDITIVE.
-- Rollback : DROP TABLE inventories; DROP TABLE items;

-- Catalogue des items (éditable dans la Gestion → Items). Données importées de Vision par tools/import/vision-items.ts.
CREATE TABLE IF NOT EXISTS items (
  name       VARCHAR(50) PRIMARY KEY,                 -- identifiant technique (ex. water, weapon_pistol)
  label      VARCHAR(60) NOT NULL,
  weight     DECIMAL(8,3) NOT NULL DEFAULT 0.1,       -- kg
  type       ENUM('objects','consumable','weapon','ammo','gpb','drugs','clothes','keys') NOT NULL DEFAULT 'objects',
  data       JSON NOT NULL,                           -- paramètres propres au type (faim, soif, prop, anim, munitions…)
  image      VARCHAR(512) NULL,                       -- chemin CDN (assets/items/x.webp) ou URL https
  stackable  TINYINT(1) NOT NULL DEFAULT 1,
  usable     TINYINT(1) NOT NULL DEFAULT 0,
  enabled    TINYINT(1) NOT NULL DEFAULT 1,
  updated_at DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3)   -- mis à jour par fw-core
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Inventaires (personnage, coffre de véhicule, coffre de crew…) : contenu JSON + version (compare-and-set).
-- Le contenu est validé et réécrit uniquement par fw-core (services/inventory.ts), sous verrou par inventaire.
CREATE TABLE IF NOT EXISTS inventories (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_type  ENUM('CHARACTER','VEHICLE','CREW','STASH') NOT NULL,
  owner_id    BIGINT UNSIGNED NOT NULL,
  max_weight  DECIMAL(8,3) NOT NULL DEFAULT 30,
  slots       JSON NOT NULL,
  version     INT UNSIGNED NOT NULL DEFAULT 1,
  updated_at  DATETIME(3) NOT NULL DEFAULT UTC_TIMESTAMP(3),  -- mis à jour par fw-core
  UNIQUE KEY ux_inventory_owner (owner_type, owner_id)
) ENGINE=InnoDB;
