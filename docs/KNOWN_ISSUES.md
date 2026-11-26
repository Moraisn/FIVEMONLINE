# KNOWN_ISSUES — Problèmes connus et limitations

| ID | Gravité | Description | Piste |
|---|---|---|---|
| K-001 | Haute | **Aucun code de jeu n'a été exécuté** : ni FXServer, ni client FiveM, ni MariaDB dans l'environnement de création. Tout le code Lua/TS de ressource et le SQL sont « écrits, non testés ». | T-01 |
| K-002 | Haute | fw-core n'est pas compilé (esbuild non installé) ; version de Node embarquée par FXServer à confirmer (cible node16 par prudence). Les `exports` oxmysql `*_async` sont supposés présents. | T-03 |
| K-003 | Moyenne | Aucune vérification syntaxique Lua (pas d'interpréteur Lua installé). | installer Lua 5.4 ou luacheck en CI |
| K-004 | Moyenne | LB Phone : fichiers non escrow, routage vocal des appels, schéma des tables non confirmés par la documentation publique. | à réception de la licence |
| K-005 | Moyenne | Tebex Headless : mode d'identification FiveM/Cfx.re non confirmé ; structure exacte du `subject` des webhooks supposée. | T-10 |
| K-006 | **Bloquante (Phase 7)** | Conditions de monétisation Cfx.re/Rockstar non lues (PDF illisible par l'outil). Aucun produit ne peut être défini. | V-5 |
| K-007 | Haute | Pas d'outil officiel de clients headless pour les tests de charge 200–300 joueurs. | Phase 8 : étudier bots/stress via vrais clients |
| K-008 | Moyenne | Procédure `ledger_post` : `JSON_TABLE` en UPDATE multi-table et ordre des verrous à valider ; migration utilisant `DELIMITER` (nécessite un runner qui le gère). | T-02, T-04 |
| K-009 | Basse | Production : arrondi à la milli-unité à chaque règlement (perte ≤ 0,001 unité par règlement). | acceptable ; reliquat si besoin |
| K-010 | Moyenne | Simulateur : ratio puits/sources ~5 % pour crews de 15–30 (inflation probable) ; modèle simplifié (pas de marché, pas de risques). | V-6 |
| K-011 | Basse | `fw-phone-bridge` : crédits/débits LB Phone refusés tant que la contrepartie n'est pas définie (évite la création d'argent). | T-09 |
| K-012 | Basse | Rapport d'activité AFK basé sur un indice client (falsifiable par un client modifié) ; à recouper avec la position serveur. | Phase 1 |
