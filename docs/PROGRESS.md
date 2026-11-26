# PROGRESS — Reprise du développement

## État au 2026-11-26 (session 13 — inventaire, vêtements, banque repris de Vision)
- **Inventaire Vision** (TAB) sur un inventaire serveur autoritatif : table `inventories` (migration 0006, JSON + version, verrou par personnage), catalogue `items` importé de Vision (1143 + 3 items vêtements), règles `packages/domain/src/inventory/inventory.ts`. Déplacer, diviser, utiliser (consommable, arme, munitions, gilet, vêtement), donner (≤ 3 m), jeter au sol / ramasser, renommer, note, raccourcis d'armes 1–5.
- **Armes** : données au ped par le serveur, munitions portées par l'item (le client ne peut signaler qu'une baisse). **Roulette d'armes désactivée** (TAB, chiffres, molette). **HUD de l'arme** (composant Vision : image, chargeur).
- **Gestion → Items** (écran Vision) : catalogue éditable, désactivation (jamais de suppression), « me le donner ». Permissions `gestion.items`, `items.give`.
- **Vêtements en item + magasins** : catalogue NewGrandMenu de Vision, essayage, achat (prix serveur, liquide, remboursé si l'inventaire est plein), « enregistrer ma tenue » ; porter / retirer depuis l'inventaire modifie l'apparence persistée. Gestion → **Vêtements** (magasins, prix). Ressource `fw-clothing`.
- **Banque Vision** aux agences : compte personnel et compte du crew (permissions du grade), dépôt, retrait, virement par **IBAN** (dérivé de l'identifiant, clé mod 97), historique et graphique 7 jours.
- Images : 1107/1143 images d'items rapatriées sur notre CDN (`npm run cdn:items`, 623 URL externes réécrites) + icônes inventaire, Gestion → Items, banque.
- Tests 88/88 (`npm test`), typecheck + build fw-core et fw-ui OK, Lua analysé syntaxiquement (luaparse). **Rien testé en jeu** (K-036…K-038).
- Prochaine tâche : test en jeu (CORE_SMOKE §14–16 à écrire), puis mort / hôpital et arrestation / prison.

## État au 2026-11-26 (session 12 — véhicules)
- Véhicules personnels et de crew : concession, garages, anti-duplication, verrouillage, module Gestion. Tests 81/81. Non testé en jeu (CORE_SMOKE §13, K-035).
- Prochaine tâche : mort / hôpital (frais médicaux, perte de marchandise) puis arrestation / prison (D-012, D-013) ; ensuite entreprises (critères M1 n° 9 à 11).

## État au 2026-11-26 (session 11 — police PNJ v0)
- Directeur de police serveur + ressource fw-police + module Gestion « Police » ; le niveau de recherche provisoire est remplacé. Tests 78/78. Serveur redémarré (voir ci-dessous). Rien testé avec un client (CORE_SMOKE §12, K-034).
- Prochaine tâche : fw-vehicles (véhicules personnels et de crew, garage, anti-duplication — critère M1 n° 8), puis mort/hôpital et arrestation/prison.

## État au 2026-11-26 (session 10 — environnement réel)
- **Premier démarrage réel** : FXServer (licence authentifiée, OneSync), MariaDB 12.2 dédiée (port 3307), migrations 0001→0005 appliquées pour de vrai, LB Phone (copie Vision, nettoyée de VFW / webhooks / jobs Vision) + adaptateur « fw », 11 ressources démarrées **sans erreur de script**. `ledger_post` répond (refus d'une écriture vide).
- XAMPP de Vision réparé (tables système corrompues), cf. K-033.
- **Toujours non testé avec un client FiveM** : prochaine étape = se connecter (`connect 127.0.0.1:30120`) et dérouler CORE_SMOKE §1→§11.

## État au 2026-11-26 (session 9 — moteur de missions v0)
- Missions de contact configurables dans la Gestion, déroulé serveur, paiements idempotents (crew inclus), historique `mission_runs` (0005). Rien testé en jeu (CORE_SMOKE §11, K-031).
- Prochaine tâche : directeur de police PNJ v0 (Phase 5) pour remplacer le niveau de recherche provisoire, puis fw-vehicles (véhicules collectifs, critère M1 n° 8).

## État au 2026-11-26 (session 8 — moteur de braquage)
- Braquages jouables (code) à partir des lieux de la Gestion : domaine testé (74/74), service fw-core, ressource fw-robbery. Rien testé en jeu (CORE_SMOKE §10, K-030).
- Prochaine tâche : moteur de missions v0 (Phase 4) et directeur de police v0 (Phase 5) pour remplacer le niveau de recherche provisoire.

## État au 2026-11-26 (session 7 — Gestion G)
### Fait
- Gestion (touche G) au style Vision : modules générés depuis des schémas, Permissions (grades ↔ rôles Discord), Serveur (ressources, redémarrage), écran de chargement personnalisable, braquages configurables (données seulement).
### Vérifié
- `npm test` 70/70 · tsc fw-core et fw-ui OK · builds OK · navigateur : tableau de bord, Braquages (ajout, positions, caisses), Permissions, écran de chargement personnalisé. **Rien en jeu**, migrations 0003/0004 non exécutées, Discord non appelé réellement.
### Prochaine tâche
Moteur de braquage en jeu (lit le module `robberies`), puis Phase 4 (missions). Commit de tout le travail en attente.

## État au 2026-11-26 (session 6 — interfaces Vision, phase 1)
**Phase 1 ≈ 75 %.** Toujours aucun test en jeu.

### Fait
- Décisions : D-017 révisée (boutique identique à Vision, achats bloqués tant que V-5), D-116 (gestion serveur : config + ressources), D-117 (ordre de portage). Plan : `docs/VISION_PORT.md`.
- Visuels du créateur rapatriés : **55 735 fichiers** dans `cdn-mirror/` (le CDN Vision renvoie une image de remplacement pour les absents, détectée par ETag).
- Notifications Vision, menu Échap Vision, fw-vui (VUI), staff : migration 0003, domaine `staff/permissions.ts`, service + routes fw-core, fw-admin (F10, /report).

### Vérifications réellement exécutées
- `npm test` : **63/63** · `tsc` fw-core : 0 erreur · `tsc` + build fw-ui : OK · build fw-vui : OK · build fw-core : OK · découpage de 0003 : 6 instructions.
- Navigateur (données fictives, CDN local) : notifications (argent, crew, erreur, texte malveillant échappé, au-dessus du créateur sans bloquer les clics), annonce staff, alerte report, menu Échap (tuiles, « Bientôt », sigle du projet). **Non vérifié** : rendu VUI (nécessite le jeu), tout le Lua, migration 0003 contre MariaDB.

### Prochaine tâche
T-18 Gestion (phase 2). En parallèle côté équipe : CORE_SMOKE §1 à §9.

## État au 2026-11-26 (session 5 bis — créateur Vision, D-114)
**Phase 1 ≈ 70 %.** Toujours aucun test en jeu.

### Fait
- Créateur de personnage de l'interface Vision importé dans fw-ui (`web/src/vision/`), à la demande des porteurs (droits attestés). Musique, CDN Vision, Google Fonts, MUI, peds, tatouages, XML et sélection de personnage non repris.
- Relais NUI `fw-ui/client/vision.lua` ; `fw-character` réécrit pour convertir les données de l'écran en apparence v1.
- Ancien créateur fw-ui supprimé.

### Vérifications réellement exécutées
- `npm test` : **59/59** · `tsc` fw-ui (code Vision inclus, mode strict) : 0 erreur · `tsc` fw-core : 0 erreur · build fw-ui : OK (dist 12 Mo : polices, sons, images locales).
- Navigateur (données fictives) : Identité (bannière de repli, pas d'option Peds, pas d'import XML), Héritage, Visage, Apparence (sans tatouages), Vêtements (Hauts / Sous-Hauts / Bras, libellés), bouton final « Valider » ; aucune erreur console. **Rien de vérifié en jeu** (K-023, K-024, CORE_SMOKE §6).

- Visuels : rapatriés du CDN Vision dans `cdn-mirror/` (hors dépôt), servis par CDN via `fw_cdn_url` (D-115) ; en dev `npm run cdn:serve`.

### Prochaine tâche
T-16 (validation : CDN de production), puis T-14 interface Banque et T-15 interface Crew.

## État au 2026-11-26 (session 5 — écran de chargement et arrivée)
**Phase 1 ≈ 70 %.** Toujours aucun test en jeu.

### Fait
- `fw-loadscreen` (`game-server/resources/[interface]/fw-loadscreen`) : HTML statique, identité transmise par le serveur (`deferrals.handover`), progression réelle, étapes, astuces (règles déjà implémentées uniquement), fermeture manuelle par fw-core.
- Cinématique d'arrivée (`fw-core/client/arrival.lua`) + carte d'arrivée fw-ui ; HUD masqué pendant la cinématique.
- `server.cfg` : `ensure fw-loadscreen` en tête. Prévisualisation : configuration « fw-loadscreen » (`http://localhost:4174/?mock`, `?mock=hold` pour figer l'étape Personnage).

### Vérifications réellement exécutées
- `npm test` : **59/59** · `tsc` fw-core : 0 erreur · build fw-core (67 Ko) et fw-ui : OK.
- Navigateur (1280×720, données fictives) : écran de chargement (nom, étapes, progression jusqu'à « Bienvenue » 100 %, astuces), carte d'arrivée (apparition puis retrait) ; aucune erreur console. **Rien de vérifié en jeu** (K-021, K-022, CORE_SMOKE §7).

### Prochaine tâche
T-14 interface Banque, puis T-15 interface Crew, sur les RPC existantes. En parallèle côté équipe : CORE_SMOKE (sections 1 à 7).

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
