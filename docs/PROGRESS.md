# PROGRESS — Reprise du développement

## État au 2026-11-26 (session 4 — créateur de personnage)
**Phase 1 ≈ 65 %.** Toujours aucun test en jeu.

### Fait
- Format d'apparence v1 strict et testé (5 tests), appliqué par le serveur à `character.create` et par `fw-core/client/appearance.lua`.
- Écran de création (fw-ui) : 5 étapes, curseurs/sélecteurs, validation du nom, erreurs serveur traduites ; limites (coupes, vêtements, pilosité) lues sur le ped réel par le client.
- `fw-character` : scène éclairée (heure/météo locales), caméras avec transitions, rotation, aperçu en direct, création puis apparition.
- Instance privée (bucket `100000 + src`) jusqu'au chargement du personnage.

### Vérifications réellement exécutées
- `npm test` : **59/59** · `tsc` fw-core : 0 erreur · build fw-ui : OK.
- Créateur vérifié dans le navigateur (données fictives) : navigation des étapes, saisie du nom, limites affichées, état « Enregistrement… », message « nom déjà porté » ; aucune erreur console. **Rien de vérifié en jeu** (natives, caméras, sérialisation K-019).

### Prochaine tâche
T-13 écran de chargement + cinématique d'arrivée, puis interface Banque / Crew (Phase 2) sur les RPC existantes. En parallèle côté équipe : CORE_SMOKE (sections 1 à 6).

## État au 2026-11-26 (session 3 — interface et robustesse)
**Phase 1 ≈ 55 %.** Toujours aucun test en jeu (environnement en cours d'installation par l'équipe).

### Fait en session 3
- **T-12** : verrou par crew (`packages/domain/src/util/keyed-mutex.ts`, 3 tests) appliqué aux retraits, votes, grades, exclusions, départs, transferts et adhésions → K-014/K-015 corrigés.
- **Soldes temps réel** : le serveur pousse `fw:money:balances` après chaque mouvement (y compris `Reward`/`Charge`).
- **fw-ui** (`game-server/resources/[interface]/fw-ui`) : HUD argent + variation animée, puce de crew (couleur du crew), étoiles de recherche avec gyrophare, notifications, pile de focus NUI (exports `Open`/`Close`/`HasFocus`, Échap ferme toujours), proxy RPC NUI → fw-core, réglages « animations réduites / transparence réduite ».
- Prévisualisation : `.claude/launch.json` (« fw-ui », `vite preview` port 4173) ; `http://localhost:4173/?mock` ouvre un panneau de données fictives.

### Vérifications réellement exécutées
- `npm test` : **54/54** · `tsc` fw-core : 0 erreur · `tsc` + `vite build` fw-ui : OK (JS 264 Ko, 86 Ko gzip).
- Rendu du HUD vérifié dans le navigateur intégré (1280×720, données fictives) : crew, soldes, variation, 3 étoiles, notification ; aucune erreur console. **Pas vérifié dans le CEF de FiveM.**

### Prochaine tâche
Créateur de personnage (fw-character : NUI + caméras + natives d'apparence) branché sur `character.create`, puis écran de chargement.

## Session 2 — core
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
