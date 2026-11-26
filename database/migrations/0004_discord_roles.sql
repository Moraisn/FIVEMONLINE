-- 0004 — Liaison grades staff ↔ rôles Discord (D-116). ADDITIVE.
-- Rollback : ALTER TABLE staff_roles DROP INDEX ux_staff_role_discord, DROP COLUMN discord_role_id;
ALTER TABLE staff_roles
  ADD COLUMN discord_role_id VARCHAR(20) NULL AFTER color,
  ADD UNIQUE KEY ux_staff_role_discord (discord_role_id);
