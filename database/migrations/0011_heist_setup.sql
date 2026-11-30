-- Gros braquages v2 (D-124) : état de planification (mise en place, repérage, cible, approche, préparations).
-- Additive. Rollback : ALTER TABLE heist_progress DROP COLUMN setup;
ALTER TABLE heist_progress ADD COLUMN IF NOT EXISTS setup JSON NULL AFTER preps_done;
