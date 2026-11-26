# PROGRESS — Reprise du développement

## État au 2026-11-26 (session 1)
**Phase 0 ≈ 80 % · Phase 1 ≈ 25 %.** Rien n'est validé en jeu.

### Fait
- Dépôt git initialisé (branche `main`, **aucun commit**).
- Documentation permanente (19 fichiers), décisions D-001…D-110.
- `packages/domain` : registre, production, crews, propriété, police, rate-limit — **40 tests unitaires, 40 réussis** (`npm test`, Node 25.5, 2026-11-26).
- `services/commerce/src/tebex-webhook.ts` (signature, IP, classification) — testé.
- SQL 0001/0002, `fw-core`, `fw-phone-bridge`, `server.cfg` — écrits, **non exécutés**. Contrôle réalisé : les modules serveur TS de fw-core se chargent sous Node (syntaxe + résolution des imports OK ; `main.ts` s'arrête sur l'absence des globales FiveM, attendu). Lua non vérifié (K-003).

### Résultat de la simulation économique (120 j, `npm run sim`, graines fixes)
| Crew | 1re entreprise | Patrimoine/membre J30 | J120 | Puits/sources |
|---|---|---|---|---|
| 1 | jour 11 | 1,72 M$ | 13,5 M$ | 47,8 % |
| 5 | jour 5 | 2,70 M$ | 17,5 M$ | 10,4 % |
| 15 | jour 2 | 4,03 M$ | 18,0 M$ | 5,9 % |
| 30 | jour 1 | 2,87 M$ | 12,8 M$ | 4,8 % |
Lecture : la progression solo reste compétitive par membre (objectif atteint) ; en revanche les puits ne suivent pas la croissance des revenus dans les grands crews (le nombre d'entreprises est plafonné, les revenus de mission croissent avec l'effectif) → risque d'inflation (K-010, V-6). Le solo atteint aussi le plafond de 7 entreprises en 120 jours : la progression est probablement trop rapide pour un objectif de plusieurs mois. Chiffres indicatifs (modèle simplifié).

### Prochaine tâche
T-01 → T-02 → T-03 (environnement exécutable), puis T-04 et T-05. Voir TASKS.md. Attendre les validations V-1…V-6 pour les sujets concernés.
