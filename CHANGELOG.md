# CHANGELOG

## [0.1.0] — 2026-11-26 — Core
### Ajouté
- fw-core en couches (core / repo / services), RPC à schéma strict et rate-limit par route, planificateur unique, bus d'événements.
- Services : personnages (création, sélection, position serveur), argent (banque, virements, liquide), crews SQL (cycle de vie complet, banque, plafonds, validations collectives), audit.
- Client : apparition, apparence, commandes de test `/fw*` (dev).
- Bibliothèque de validation `packages/domain/src/security/schema.ts`, runner de migrations, guide `tests/ingame/CORE_SMOKE.md`.
### Modifié
- `fw_env` devient une convar répliquée (`setr`) ; gestionnaire de paquets : npm (D-111).

## [0.0.1] — 2026-11-26 — Initialisation
### Ajouté
- Monorepo, identité configurable (`packages/shared-config/identity.json`), documentation permanente complète.
- Domaine TypeScript testé : registre en partie double, production par périodes d'activité, crews/permissions/plafonds, propriété PLAYER|CREW, police (étoiles, surveillance, directeur), rate-limit, ULID.
- Vérification et classification des webhooks Tebex (`services/commerce`).
- Migrations SQL 0001 (fondations) et 0002 (procédure `ledger_post`) — non exécutées.
- Ressource `fw-core` (serveur TS + client Lua) et `fw-phone-bridge` (adaptateur LB Phone) — non exécutées.
- Simulateur économique (`npm run sim`) et paramètres (`economy.json`).
- Checklist d'acceptation du prototype (`tests/ingame/PROTOTYPE_ACCEPTANCE.md`).
