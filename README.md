# Project MERIDIAN (nom de code temporaire)

Jeu multijoueur persistant sur FiveM : monde ouvert commun, organisations (crews) de 1 à 30 joueurs qui bâtissent un empire collectif, économie de marché, police 100 % PNJ, missions instanciées, aucune whitelist, aucun wipe.

> Statut : **Phase 0 (conception) + début Phase 1 (fondations)**. Rien n'a encore été testé en jeu. Voir [docs/PROGRESS.md](docs/PROGRESS.md).

## Structure

```
game-server/        FXServer : resources/[core|crews|businesses|police|integrations|...], config/
apps/               website (Next.js), store, administration (back-office)  — à venir
services/           api (Node), commerce (Tebex webhooks), analytics        — commerce démarré
packages/
  domain/           Logique métier pure TypeScript (registre, production, crews, police) — testée
  shared-types/     Types partagés jeu / web
  shared-config/    Identité du projet, paramètres économiques
  design-system/    Tokens et composants UI partagés
database/           migrations SQL versionnées (MariaDB), seeds
tools/              simulateur économique, vérifications
tests/              unit (exécutables), integration, ingame (checklists manuelles)
docs/               documentation permanente
```

## Démarrage rapide (développement)

Prérequis : Node.js ≥ 22.6 (type-stripping TS natif). Aucune dépendance npm requise pour les tests du domaine.

```powershell
npm test
```

```powershell
npm run sim
```

Serveur de jeu : voir [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) (FXServer, MariaDB ≥ 10.11, oxmysql, pma-voice, LB Phone — non encore installés).

## Documentation
[ARCHITECTURE](docs/ARCHITECTURE.md) · [GAME_DESIGN](docs/GAME_DESIGN.md) · [ECONOMY](docs/ECONOMY.md) · [DATABASE](docs/DATABASE.md) · [NATIVE_RESEARCH](docs/NATIVE_RESEARCH.md) · [INTEGRATIONS](docs/INTEGRATIONS.md) · [SECURITY](docs/SECURITY.md) · [PERFORMANCE](docs/PERFORMANCE.md) · [TESTING](docs/TESTING.md) · [DEPLOYMENT](docs/DEPLOYMENT.md) · [DESIGN_SYSTEM](docs/DESIGN_SYSTEM.md) · [ROADMAP](docs/ROADMAP.md) · [TASKS](docs/TASKS.md) · [DECISIONS](docs/DECISIONS.md) · [KNOWN_ISSUES](docs/KNOWN_ISSUES.md) · [CHANGELOG](CHANGELOG.md)
