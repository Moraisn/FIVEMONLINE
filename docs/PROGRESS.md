# PROGRESS — Reprise du développement

## État au 2026-11-26 (session 2 — core)
**Phase 0 ≈ 80 % · Phase 1 ≈ 45 %.** Rien n'est validé en jeu. L'environnement FXServer/MariaDB est en cours d'installation par l'équipe.

### Fait en session 2
- **fw-core restructuré** en couches : `core/` (config, log, bus, scheduler, rpc, db), `repo/ledger.ts`, `services/` (identity, sessions, characters, presence, money, crews, audit), `main.ts` = câblage.
- **RPC** : schéma strict par route (clés inattendues refusées), rate-limit par route, codes d'erreur stables (`RpcError`).
- **Personnages** : liste / création (dotation initiale idempotente) / sélection, une session par compte, position lue et sauvegardée côté serveur (échantillon 30 s, persistance 5 min + à la déconnexion).
- **Argent** : soldes, historique, dépôt/retrait (à une agence), virement, don d'argent liquide (≤ 3 m vérifiés serveur), exports `Reward`/`Charge`.
- **Crews en SQL** : création payante avec remboursement compensatoire, invitations (compare-and-set), acceptation (limite 30), départ, exclusion, grades, transfert de direction, infos ; banque de crew avec plafonds, validations collectives (quorum adapté aux crews solos), exécution unique.
- **Client Lua** : apparition (modèle freemode, apparence), sélection automatique, neutralisation de la police native, rapport d'activité, commandes `/fw*` de test (dev uniquement).
- **Outillage** : runner de migrations (`npm run migrate`, gestion `DELIMITER`, checksums), scripts `build:core` / `typecheck:core`.
- Guide de test en jeu : `tests/ingame/CORE_SMOKE.md`.

### Vérifications réellement exécutées (2026-11-26)
- `npm test` : **51/51** (domaine + validation + découpage des migrations, dont les fichiers 0001/0002 du dépôt).
- `tsc --noEmit` sur fw-core + domaine : **0 erreur**.
- `esbuild` : bundle `dist/server.js` 62 Ko produit.
- `npm run migrate` sans base : sortie propre (`FW_DB_URL manquant`). **Jamais exécuté contre MariaDB.**

### Prochaine tâche
1. **Équipe** : environnement prêt → `npm run migrate`, `npm run build:core`, puis dérouler `tests/ingame/CORE_SMOKE.md` et remonter les échecs.
2. **Dev, en parallèle** : fw-ui (squelette React/Vite, HUD argent, notifications, pile de focus NUI), puis créateur de personnage (fw-character).

## Historique
- Session 1 (2026-11-26) : documentation, domaine testé (40 tests), migrations 0001/0002, squelettes fw-core et fw-phone-bridge, simulateur économique (ratio puits/sources ~5 % pour les grands crews → V-6).
