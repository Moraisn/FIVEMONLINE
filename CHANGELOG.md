# CHANGELOG

## [0.0.1] — 2026-11-26 — Initialisation
### Ajouté
- Monorepo, identité configurable (`packages/shared-config/identity.json`), documentation permanente complète.
- Domaine TypeScript testé : registre en partie double, production par périodes d'activité, crews/permissions/plafonds, propriété PLAYER|CREW, police (étoiles, surveillance, directeur), rate-limit, ULID.
- Vérification et classification des webhooks Tebex (`services/commerce`).
- Migrations SQL 0001 (fondations) et 0002 (procédure `ledger_post`) — non exécutées.
- Ressource `fw-core` (serveur TS + client Lua) et `fw-phone-bridge` (adaptateur LB Phone) — non exécutées.
- Simulateur économique (`npm run sim`) et paramètres (`economy.json`).
- Checklist d'acceptation du prototype (`tests/ingame/PROTOTYPE_ACCEPTANCE.md`).
