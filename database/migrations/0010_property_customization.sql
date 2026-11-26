-- 0010 — Personnalisation des biens possédés (style d'intérieur, améliorations), D-120. ADDITIVE.
-- Rollback : ALTER TABLE owned_properties DROP COLUMN customization;
ALTER TABLE owned_properties ADD COLUMN IF NOT EXISTS customization JSON NULL COMMENT '{ style, upgrades[] } (fw-core services/properties.ts)';
