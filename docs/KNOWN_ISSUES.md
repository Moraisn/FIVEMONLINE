# KNOWN_ISSUES — Problèmes connus et limitations

| ID | Gravité | Description | Piste |
|---|---|---|---|
| K-001 | Haute | **Aucun code de jeu n'a été exécuté** : ni FXServer, ni client FiveM, ni MariaDB dans l'environnement de création. Tout le code Lua/TS de ressource et le SQL sont « écrits, non testés ». | T-01 |
| K-002 | Moyenne | fw-core compile (tsc sans erreur, bundle esbuild CJS node16) mais n'a jamais tourné dans FXServer : version de Node embarquée et exports oxmysql `*_async` supposés. | premier démarrage |
| K-003 | Moyenne | Aucune vérification syntaxique Lua (pas d'interpréteur Lua installé). | installer Lua 5.4 ou luacheck en CI |
| K-004 | Moyenne | LB Phone : fichiers non escrow, routage vocal des appels, schéma des tables non confirmés par la documentation publique. | à réception de la licence |
| K-005 | Moyenne | Tebex Headless : mode d'identification FiveM/Cfx.re non confirmé ; structure exacte du `subject` des webhooks supposée. | T-10 |
| K-006 | **Bloquante (Phase 7)** | Conditions de monétisation Cfx.re/Rockstar non lues (PDF illisible par l'outil). Aucun produit ne peut être défini. | V-5 |
| K-007 | Haute | Pas d'outil officiel de clients headless pour les tests de charge 200–300 joueurs. | Phase 8 : étudier bots/stress via vrais clients |
| K-008 | Moyenne | Procédure `ledger_post` : `JSON_TABLE` en UPDATE multi-table et ordre des verrous à valider ; migration utilisant `DELIMITER` (nécessite un runner qui le gère). | T-02, T-04 |
| K-009 | Basse | Production : arrondi à la milli-unité à chaque règlement (perte ≤ 0,001 unité par règlement). | acceptable ; reliquat si besoin |
| K-010 | Moyenne | Simulateur : ratio puits/sources ~5 % pour crews de 15–30 (inflation probable) ; modèle simplifié (pas de marché, pas de risques). | V-6 |
| K-011 | Basse | `fw-phone-bridge` : crédits/débits LB Phone refusés tant que la contrepartie n'est pas définie (évite la création d'argent). | T-09 |
| K-013 | Basse | Coordonnées des agences bancaires (dépôt/retrait) approximatives, à relever en jeu. | test CORE_SMOKE 2.2 |
| K-014 | Basse | ~~Plafond journalier non atomique~~ → **corrigé** : opérations d'un même crew sérialisées par un verrou par crew (`KeyedMutex`, testé). Limite : protège un seul processus fw-core ; un autre service écrivant sur la banque d'un crew devra passer par fw-core. | — |
| K-015 | Basse | ~~Changement de grade pendant une opération~~ → **corrigé** par le même verrou (retraits, votes, grades, exclusions, départs, transferts, adhésions). | — |
| K-018 | Moyenne | fw-ui : version exacte du CEF de FiveM non confirmée (build ciblant Chrome 103) ; `backdrop-filter` et polices à vérifier en jeu. Rendu vérifié uniquement dans un navigateur de bureau. | test en jeu |
| K-016 | Basse | Création de crew : en cas d'échec après paiement, le crew partiel est marqué `dissolved` et renommé, puis remboursé (compensation) — laisse une ligne orpheline. | acceptable |
| K-017 | Info | Dissolution de crew non disponible (le fondateur seul ne peut pas quitter) en attente de V-4. | V-4 |
| K-019 | Moyenne | Sérialisation Lua → serveur d'une table vide (`overlays = {}`) supposée en tableau JSON ; si elle arrive en objet, `character.create` répondra `INVALID_PAYLOAD`. | test CORE_SMOKE 6.2 |
| K-020 | Basse | Créateur : lieu de la scène (arrivée LSIA) et cadrage des caméras à ajuster visuellement ; pas encore d'intérieur dédié. | test en jeu |
| K-012 | Basse | Rapport d'activité AFK basé sur un indice client (falsifiable par un client modifié) ; à recouper avec la position serveur. | Phase 1 |
