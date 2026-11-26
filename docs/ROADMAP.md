# ROADMAP

Légende : ✅ fait et vérifié · 🟡 code écrit, non vérifié en jeu · ⬜ à faire. Jalon majeur : **M1 = prototype jouable** (`tests/ingame/PROTOTYPE_ACCEPTANCE.md`).

## Phase 0 — Recherche et conception (≈ 80 %)
- ✅ Documentation permanente, décisions, règles (CLAUDE.md)
- 🟡 Recherche natives (documentaire ; aucun test en jeu) · ✅ Recherche LB Phone et Tebex (docs lues)
- ✅ Architecture, modèle de données v1, interfaces entre modules
- ✅ Game design v1 (guerres = proposition D-110) · ✅ Modèle économique v1 + simulateur
- ⬜ Lecture humaine des conditions Cfx.re/Rockstar/Tebex (bloquant Phase 7)
- ⬜ Tests natifs prioritaires (NATIVE_RESEARCH, fin de document)

## Phase 1 — Fondations (≈ 70 %)
- ✅ Domaine : registre, permissions, rate-limit (testés unitairement)
- 🟡 fw-core : identité, sessions, personnages, argent, crews, RPC, présence, registre SQL (compilé et typé, non exécuté sur FXServer)
- 🟡 Migrations 0001–0002 (non exécutées)
- ✅ Runner de migrations (testé unitairement) · ⬜ Docker MariaDB de dev · ⬜ CI
- 🟡 fw-ui : HUD, notifications, focus (rendu vérifié en navigateur, pas en jeu) · 🟡 écran de chargement + cinématique d'arrivée · 🟡 Créateur de personnage (fw-character)
- 🟡 Sauvegarde position (serveur), journal d'audit côté service

## Phase 2 — Gameplay collectif (≈ 30 %)
- ✅ Domaine crews, propriété, plafonds/validations
- 🟡 Crews SQL + RPC (dans fw-core) · ⬜ UI crew · 🟡 Banque collective (serveur) · ⬜ UI banque · ⬜ fw-vehicles (garage, anti-duplication) · ⬜ Inventaires · ⬜ Progression

## Phase 3 — Entreprises (≈ 15 %)
- ✅ Domaine production (périodes, règlement, fournitures, capacité, arrêts)
- ⬜ fw-business (moteur générique SQL) · ⬜ Laboratoire · ⬜ Boîte de nuit · ⬜ Approvisionnement/vente (missions)

## Phase 4 — Missions ⬜ (moteur à états, buckets, récompenses idempotentes, braquages)
## Phase 5 — Police (≈ 10 %)
- ✅ Domaine : étoiles, surveillance, directeur/budget · ⬜ IA client, poursuites, arrestations, prison, évasion, descentes
## Phase 6 — Monde social ⬜ (LB Phone apps, pma-voice, marché, diplomatie, guerres après validation D-110, territoires)
## Phase 7 — Commercial (≈ 5 %)
- ✅ Vérification webhooks Tebex (testée) · ⬜ service HTTP, file de livraison, site Next.js, back-office
## Phase 8 — Qualité / alpha ⬜ · Phase 9 — Lancement ⬜

## Ordre de priorité vers M1
1. Environnement de dev exécutable (FXServer + MariaDB + oxmysql) → exécuter 0001/0002, compiler fw-core.
2. Tests natifs police (neutralisation du wanted natif, migration d'owner).
3. fw-ui minimal + créateur de personnage.
4. fw-crews + banque crew + fw-vehicles.
5. fw-business (1 laboratoire) + mission d'approvisionnement.
6. Moteur de missions v0 (1 mission) + directeur police v0.
7. Exécution de la checklist M1.
