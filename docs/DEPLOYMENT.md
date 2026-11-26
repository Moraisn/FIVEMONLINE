# DEPLOYMENT

## Environnements
| | development | staging | production |
|---|---|---|---|
| `fw_env` | `development` | `staging` | `production` |
| Données | fictives autorisées | copie anonymisée | réelles |
| Déploiement | manuel | auto depuis `develop` après CI verte | **manuel, validation requise** depuis tag `vX.Y.Z` |

## Branches
`main` (production), `develop` (intégration), `feature/*`, `fix/*`, `hotfix/*`. Tags semver. PR obligatoires avec CI (tests unitaires + lint + vérif. migrations).

## Poste de développement actuel (installé le 2026-11-26)
| Élément | Emplacement | Versionné ? |
|---|---|---|
| FXServer (artefacts Windows, signés Rockstar) | `fxserver/` | non (`.gitignore`) |
| MariaDB 12.2 dédiée MERIDIAN, port **3307** | données `database/local/mariadb-data`, mot de passe root `database/local/root.secret` | non |
| Base `meridian`, utilisateur `fw_game` (droits limités à `meridian`, dont TRIGGER pour LB Phone) | — | — |
| Secrets (clé Cfx.re, chaîne MySQL, sel IP, jeton Discord) | `game-server/config/secrets.cfg` | non |
| oxmysql 2.14.1 (copie Vision) | `game-server/resources/[deps]/oxmysql` | non |
| Contenus streamés Vision : `[contrib]` (vêtements, tatouages, véhicules 911 / civils / autres / ONX, VisionWeapons copié sans l'anti-triche Vision) et `[mapping]` (bob74_ipl, cfx_vision_maps) | jonctions vers `Bureau\[CONTRIB]` et `Bureau\[Mapping]` (ne pas déplacer ces dossiers) | non |
| LB Phone 2.7.3 (copie Vision, licence escrow du compte Cfx.re) | `game-server/resources/[integrations]/lb-phone` | non |

Le MySQL de XAMPP (MariaDB 10.4, port 3306) reste celui de Vision : trop ancien pour nous (`JSON_TABLE` requis par `ledger_post` → MariaDB ≥ 10.6).

**Démarrer** : `database\start-mariadb-dev.cmd` puis `game-server\start-dev.cmd` (OneSync passé en ligne de commande). Se connecter : F8 → `connect 127.0.0.1:30120`.
**Discord** : `server.cfg` → `fw_discord_guild` (serveur lié, active la synchro) et `fw_discord_admin_role` (lié au démarrage au grade Fondateur « * » s'il est libre) ; jeton du bot dans `secrets.cfg`. Le joueur doit avoir Discord ouvert pour que FiveM transmette son identifiant `discord:`. Rôles relus toutes les 5 min (et à la connexion).
**Devenir staff (sans Discord)** : après une 1re connexion, lire son identifiant dans `account_identifiers` puis ajouter dans `secrets.cfg` : `add_principal identifier.license:<…> group.admin` (ACE `fw.admin` = toutes les permissions).

## Prérequis serveur (production)
1. Artefacts FXServer récents (Windows ou Linux), licence Cfx.re (`sv_licenseKey`).
2. MariaDB ≥ 10.11 (exigence LB Phone), utilisateur dédié, `utf8mb4`.
3. Ressources tierces : `oxmysql` (LGPL-3.0), `pma-voice` (GPL-3.0, si D-106 validée), `lb-phone` (licence achetée), `loaf_bcrypt`.
4. Node ≥ 22.6 sur la machine de build.

## Configuration
- `game-server/config/server.cfg` (versionné, sans secret) inclut `exec config/secrets.cfg` (non versionné ; modèle `secrets.example.cfg`).
- OneSync : ConVar interne → `+set onesync on` en ligne de commande (ignorée dans server.cfg) ; `set onesync_population true` ; `sv_enforceGameBuild 3095` (même build que Vision).

## Migrations
`database/migrations/NNNN_description.sql`, appliquées dans l'ordre, enregistrées dans `schema_migrations`. Jamais de modification d'une migration déjà appliquée. Chaque migration destructrice exige une sauvegarde vérifiée et une note de rollback.

## Sauvegardes
`mariadb-dump --single-transaction` quotidienne + binlogs (PITR), rétention 30 j, copie hors site, **test de restauration mensuel** sur staging (procédure à écrire Phase 8).

## Mise en route d'un environnement de développement
1. `npm install` à la racine (outillage : mysql2 pour les migrations).
2. `npm install` dans `game-server/resources/[core]/fw-core` (esbuild, typescript).
3. Base : créer la base `fw` (utf8mb4) et un utilisateur dédié, puis :
```powershell
$env:FW_DB_URL = "mysql://fw_game:MOTDEPASSE@127.0.0.1:3306/fw"
```
```powershell
npm run migrate
```
4. Compiler le core et l'interface (les dossiers `dist/` ne sont pas versionnés ; `npm install` préalable dans `fw-ui/web`) :
```powershell
npm run build:core
```
```powershell
npm run build:ui
```
5. Copier `config/secrets.example.cfg` en `secrets.cfg`, renseigner `sv_licenseKey`, `mysql_connection_string` (même base), `fw_ip_salt`.
6. Ne PAS démarrer `spawnmanager` (fw-core gère l'apparition). Lancer FXServer avec `+exec config/server.cfg`.
7. Suivre `tests/ingame/CORE_SMOKE.md`.

`npm run migrate -- --status` affiche l'état sans rien appliquer. Le DDL MariaDB n'est pas transactionnel : si une migration échoue au milieu, corriger la base à la main avant de relancer (la migration n'est enregistrée qu'une fois entièrement appliquée).
