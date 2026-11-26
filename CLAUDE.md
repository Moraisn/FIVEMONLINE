# CLAUDE.md — Règles permanentes du projet

Projet : jeu multijoueur persistant sur FiveM (nom de code temporaire **MERIDIAN**, configurable dans `packages/shared-config/identity.json`). Ne jamais coder le nom en dur ailleurs.

## À lire avant toute session
1. `docs/PROGRESS.md` — où on en est, prochaine tâche.
2. `docs/DECISIONS.md` — décisions validées (D-001…). **Ne jamais modifier une décision structurante sans validation explicite des porteurs du projet.**
3. `docs/KNOWN_ISSUES.md` — limitations connues.
4. `docs/TASKS.md` — backlog actif.

## Règles non négociables
- **Le serveur est l'autorité.** Aucune donnée client (identifiant, montant, position déclarée, résultat de mission) n'est une preuve. Tout événement réseau client→serveur est validé (schéma, rate-limit, permission, cohérence d'état).
- **Argent = registre en partie double** (`packages/domain/src/ledger`). Jamais d'`UPDATE balance = balance + x` hors du dépôt du registre. Chaque opération a une clé d'idempotence.
- **Production = périodes d'activité de crew** (`packages/domain/src/production`). Jamais de boucle par entreprise. Jamais de multiplication par le nombre de membres connectés.
- **Propriété = (owner_type, owner_id)** avec `PLAYER | CREW`. L'accès aux biens de crew se vérifie à chaque opération côté serveur.
- **Police 100 % PNJ** pilotée par un directeur serveur avec budget d'entités. Pas de spawn de policiers par joueur indépendamment.
- **Pas de code propriétaire fuité, pas de ressource piratée, pas de contournement d'escrow/licence** (LB Phone inclus : on n'utilise que ses exports et fichiers `custom/` documentés).
- **Ne jamais prétendre qu'un comportement en jeu est validé** sans exécution réelle sur un client FiveM. Distinguer : `code écrit` / `testé unitairement` / `testé en jeu`.
- **Aucune suppression de données de production** sans sauvegarde, procédure écrite et validation. Migrations SQL uniquement additives ou avec chemin de rollback.
- **Secrets** (Tebex, DB, Discord) uniquement côté serveur, jamais dans le dépôt ni dans le NUI.
- Pas de bouton d'interface présenté comme fonctionnel s'il ne l'est pas. Données fictives uniquement en environnement `development`.

## Demander validation avant
Changement majeur de gameplay, de stack, achat de ressource, service payant, règles économiques principales, opération destructive, politique commerciale, déploiement production.

## Conventions
- Logique métier pure en TypeScript dans `packages/domain` (aucune dépendance FiveM/IO), testée par `npm test` (runner natif Node, type-stripping → **syntaxe TS effaçable uniquement** : pas d'`enum`, pas de `namespace`, pas de propriétés de paramètres de constructeur).
- Ressources de jeu : client en Lua 5.4 (`lua54 'yes'`), serveur autoritatif en TypeScript compilé (ressource `fw-core`), ressources gameplay en Lua qui appellent les exports de `fw-core`.
- Noms de ressources préfixés `fw-` (préfixe neutre, indépendant du nom commercial).
- Montants monétaires : **entiers** (dollars fictifs entiers). Jamais de flottants pour l'argent.
- Horodatages : UTC, millisecondes epoch côté code, `DATETIME(3)` UTC côté SQL. Source de vérité = horloge serveur.
- Événements réseau nommés `fw:<module>:<action>`. Callbacks via `fw-core` (requête/réponse avec id + timeout).
- Documentation mise à jour à chaque évolution significative (PROGRESS, CHANGELOG, KNOWN_ISSUES, DECISIONS si décision).

## Fin de session
Compte rendu : développé / fichiers / tests réellement exécutés / résultats / validé / non validé / problèmes / décisions / prochaines tâches / avancement roadmap. Mettre à jour `docs/PROGRESS.md`.
