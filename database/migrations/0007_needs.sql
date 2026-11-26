-- 0007 — Faim et soif (repris de Vision). ADDITIVE.
-- Rollback : ALTER TABLE characters DROP COLUMN needs;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS needs JSON NULL COMMENT 'faim / soif 0-100 (fw-core services/needs.ts)';
