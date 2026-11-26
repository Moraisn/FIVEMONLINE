# DEPLOYMENT

## Environnements
| | development | staging | production |
|---|---|---|---|
| `fw_env` | `development` | `staging` | `production` |
| Données | fictives autorisées | copie anonymisée | réelles |
| Déploiement | manuel | auto depuis `develop` après CI verte | **manuel, validation requise** depuis tag `vX.Y.Z` |

## Branches
`main` (production), `develop` (intégration), `feature/*`, `fix/*`, `hotfix/*`. Tags semver. PR obligatoires avec CI (tests unitaires + lint + vérif. migrations).

## Prérequis serveur (à installer — rien n'est installé à ce jour)
1. Artefacts FXServer récents (Windows ou Linux), licence Cfx.re (`sv_licenseKey`).
2. MariaDB ≥ 10.11 (exigence LB Phone), utilisateur dédié, `utf8mb4`.
3. Ressources tierces : `oxmysql` (LGPL-3.0), `pma-voice` (GPL-3.0, si D-106 validée), `lb-phone` (licence achetée), `loaf_bcrypt`.
4. Node ≥ 22.6 sur la machine de build.

## Configuration
- `game-server/config/server.cfg` (versionné, sans secret) inclut `exec config/secrets.cfg` (non versionné ; modèle `secrets.example.cfg`).
- OneSync : `set onesync on`, `set onesync_population true`, `sv_enforceGameBuild` (build à fixer selon les intérieurs DLC requis).

## Migrations
`database/migrations/NNNN_description.sql`, appliquées dans l'ordre, enregistrées dans `schema_migrations`. Jamais de modification d'une migration déjà appliquée. Chaque migration destructrice exige une sauvegarde vérifiée et une note de rollback.

## Sauvegardes
`mariadb-dump --single-transaction` quotidienne + binlogs (PITR), rétention 30 j, copie hors site, **test de restauration mensuel** sur staging (procédure à écrire Phase 8).

## Démarrage (prévu)
```powershell
npm test
```
Build de `fw-core` : `esbuild` (à installer, voir K-002) → `game-server/resources/[core]/fw-core/dist/server.js`.
