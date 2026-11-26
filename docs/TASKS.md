# TASKS — Backlog actif

## Bloqué par les porteurs du projet (validation / accès)
- [ ] **V-1** Valider D-104 (AFK ne maintient pas la production, seuil 15 min).
- [ ] **V-2** Valider D-106 (pma-voice).
- [ ] **V-3** Valider D-110 (règles de guerre) — requis avant toute implémentation des guerres.
- [ ] **V-4** Règle de répartition des actifs à la dissolution d'un crew (GAME_DESIGN §4).
- [ ] **V-5** Lire les conditions Cfx.re / Rockstar (PDF platform-license-agreement 10 sept. 2026) et Tebex → cadre du catalogue.
- [ ] **V-6** Économie : les grands crews font tomber le ratio puits/sources à ~5 % (simulation). Arbitrer l'ajout de puits proportionnels au nombre de joueurs (ECONOMY §6) — modification des règles principales.
- [ ] **A-1** Accès : clé de licence FXServer, serveur de dev, licence LB Phone, compte Tebex (secret webhook de test).

## Prêt à faire (aucune validation requise)
- [ ] T-01 Installer l'environnement de dev : FXServer, MariaDB 10.11, oxmysql — **en cours (équipe)**.
- [x] T-02 Runner de migrations (`tools/migrate/run.ts`) — écrit et testé unitairement, jamais exécuté contre une base.
- [x] T-03 Compilation et typecheck de fw-core.
- [ ] T-11 Dérouler `tests/ingame/CORE_SMOKE.md` (dépend de T-01).
- [x] T-12 Corriger K-014/K-015 (plafond journalier et permissions vérifiés dans la même transaction que l'écriture).
- [ ] T-04 Tests d'intégration SQL du registre (concurrence réelle, rejeu, verrous) contre MariaDB.
- [ ] T-05 Tests natifs prioritaires (liste dans NATIVE_RESEARCH).
- [x] T-06 fw-ui : squelette Vite + React + Tailwind + Motion, HUD argent/crew/étoiles, notifications, pile de focus NUI.
- [x] T-07 fw-character : créateur branché sur `character.create` (code écrit, interface vérifiée en navigateur, non testé en jeu).
- [ ] T-13 Écran de chargement (`loadscreen` NUI) et cinématique d'arrivée.
- [x] T-08 Service crews SQL (création, invitations, grades, exclusion, transfert) reprenant `CrewRegistry`.
- [ ] T-09 Implémenter la contrepartie des crédits/débits LB Phone (actuellement refusés).
- [ ] T-10 Vérifier la forme exacte du `subject` des webhooks Tebex (`transaction_id`, `last_payment`) sur un webhook de test réel.
