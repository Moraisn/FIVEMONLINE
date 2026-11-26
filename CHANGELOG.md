# CHANGELOG

## [0.3.0] — 2026-11-26 — Créateur de personnage
### Ajouté
- Format d'apparence v1 strict (`packages/domain/src/character/appearance.ts`) validé côté serveur : modèle freemode uniquement, bornes des natives, tableaux uniquement, pas de doublons.
- Écran de création dans fw-ui (identité, hérédité, 20 traits du visage, pilosité/yeux, tenue) avec limites lues sur le ped réel.
- Ressource `fw-character` : scène, caméras visage/silhouette avec transitions, rotation, aperçu en direct, envoi à `character.create`.
- Instance privée (routing bucket) avant le chargement du personnage ; retour au monde commun à la sélection.
- fw-ui : relais d'événements locaux `fw-ui:<écran>:<action>`, export `Send`, écrans verrouillés (Échap inactif).

## [0.2.0] — 2026-11-26 — Interface et robustesse
### Ajouté
- Ressource `fw-ui` : React 18 + Vite 5 + Tailwind 3 + Framer Motion, tokens du design system, polices locales (OFL).
  HUD (argent liquide/banque avec variation animée, crew, étoiles de recherche), notifications, pile de focus NUI, proxy RPC, mode « animations réduites ».
- Outils de prévisualisation navigateur (`?mock`, données fictives signalées, inactifs dans FiveM).
- Soldes poussés au client après chaque mouvement d'argent (`fw:money:balances`).
### Corrigé
- K-014/K-015 : opérations d'un même crew sérialisées (`KeyedMutex`).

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
