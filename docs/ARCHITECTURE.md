# ARCHITECTURE

## 1. Principes
- **Monolithe modulaire** : un serveur de jeu (FXServer + ressources), une base MariaDB, un service web Node (API + commerce) ; pas de microservices tant que la charge ne le justifie pas.
- **Serveur autoritatif** : le client affiche, prédit et demande ; le serveur décide et persiste.
- **Logique pure isolée** (`packages/domain`) → testable, réutilisée par le jeu, le back-office et le simulateur économique (D-101).
- **Couches** : `domain` (règles) → `repositories` (SQL) → `services` (orchestration, transactions) → `adapters` (événements réseau, exports, NUI).

## 2. Vue d'ensemble

```
 Joueur (client GTA V + FiveM)
   │  Lua client (fw-core/client, gameplay)      NUI React (fw-ui)        LB Phone (escrow)
   │      │ net events (validés, rate-limités)      │ NUI callbacks            │ exports + custom/
   ▼      ▼                                          ▼                          ▼
 FXServer (OneSync Infinity)
   ├─ [core]  fw-core (TS → JS)  identité, sessions, comptes, registre, permissions, présence, callbacks, rate-limit
   ├─ [crews] fw-crews (Lua)      ← exports fw-core
   ├─ [businesses] fw-business    ← moteur générique + périodes d'activité
   ├─ [missions] fw-missions      ← machine à états, routing buckets
   ├─ [police] fw-police          ← directeur serveur + IA client
   ├─ [integrations] fw-phone-bridge (LB Phone), fw-voice (pma-voice), fw-commerce-delivery
   └─ oxmysql ─────────────┐
                           ▼
                       MariaDB ≥ 10.11  ◄──── services/api (Node) ◄── apps/website, apps/administration (Next.js)
                           ▲                    services/commerce ◄── webhooks Tebex (signés)
                           └── tables de file : entitlement_deliveries, admin_commands (D-105)
```

## 3. Ressources de jeu

| Ressource | Langage | Rôle | Statut |
|---|---|---|---|
| `fw-core` | TS serveur, Lua client | Identité, sessions, personnages, registre, permissions, présence/AFK, callbacks, rate-limit, journal d'audit | squelette écrit |
| `fw-ui` | React/Vite (NUI) | HUD, notifications, focus, écrans (créateur…) ; relais `fw-ui:<écran>:<action>` vers les autres ressources, export `Send` | HUD + créateur vérifiés en navigateur |
| `fw-character` | Lua | Créateur de personnage : scène, caméras, aperçu ; UI dans fw-ui | écrit, non testé en jeu |
| `fw-crews` | Lua + exports core | Crews, grades, invitations, banque collective | domaine écrit |
| `fw-business` | Lua + core | Moteur d'entreprises, production | domaine écrit |
| `fw-vehicles` | Lua + core | Garages, immatriculations, sortie unique | à faire |
| `fw-missions` | Lua + core | Moteur de missions | à faire |
| `fw-police` | Lua client + core | Directeur, recherche, surveillance | domaine écrit |
| `fw-phone-bridge` | Lua | Adaptateur LB Phone (`custom/frameworks`) + apps | squelette écrit |
| `fw-voice` | Lua | Façade pma-voice | à faire |
| `fw-commerce-delivery` | via fw-core | Consommation de la file d'attributions Tebex | à faire |

### Interfaces entre modules (contrats)
- **Exports serveur et événements internes** : liste à jour dans « Organisation de fw-core » ci-dessous (les événements internes ne passent jamais par le réseau).
- **State Bags** (lecture client, écriture serveur uniquement) : `player.state['fw:char']` (id public, nom), `player.state['fw:crew']` (id, tag, couleur), `player.state['fw:wanted']` (0–5), `player.state['fw:passive']` (bool), `entity.state['fw:owner']` (véhicules : type/id).
- **Réseau client→serveur** : toujours via `fw-core` RPC (`fw:rpc` avec nom, id, payload) → validation de schéma + rate-limit par nom + vérification de session avant dispatch.

### Organisation de fw-core (serveur)
```
src/server/
  main.ts            câblage : connexion, routes RPC, exports, tâches planifiées
  core/              config (convars), log, bus (événements internes + fw:<nom>), scheduler (1 seul minuteur), rpc, db
  repo/ledger.ts     accès registre (CALL ledger_post)
  services/          identity, sessions, characters, presence, money, crews, audit
```
Règle : `services` ne parle à la base que par `core/db` ou `repo/*` ; les règles métier viennent de `packages/domain` (alias `@domain/*`).

### Routes RPC (client → serveur) — schéma strict, rate-limit par route
`character.list|create|select`, `presence.activity`, `bank.balances|history|deposit|withdraw|transfer`, `cash.give`, `crew.info|create|invite|invitations|respond|leave|kick|setRole|transferLeadership|bank|deposit|withdraw|approvals|vote`.
Codes d'erreur stables renvoyés au client : `NO_CHARACTER`, `INVALID_PAYLOAD`, `RATE_LIMITED`, `NO_PERMISSION`, `INSUFFICIENT_FUNDS`, `NOT_AT_BANK`, `TOO_FAR`, `NAME_TAKEN`, `ALREADY_IN_CREW`, `FOUNDER_MUST_TRANSFER`, `CONFLICT_RETRY`…

### Exports serveur de fw-core
`GetCharacterId(src)`, `GetCrewId(src)`, `GetSourceOfCharacter(charId)`, `HasCrewPermission(charId, perm)`, `EnsureAccount`, `GetBalance`, `SystemAccount`, `Post(req)`, `Reward(charId, amount, reason, key)`, `Charge(charId, 'cash'|'bank', amount, reason, key)`, `Audit(action, details)`, `RegisterRpc(name, handler)` (préfixée par le nom de la ressource appelante).

### Événements serveur émis (AddEventHandler côté Lua)
`fw:session:characterLoaded`, `fw:session:characterUnloaded`, `fw:crew:presenceChanged`, `fw:crew:memberJoined`, `fw:crew:memberLeft`, `fw:crew:roleChanged`, `fw:ledger:posted` — un seul argument (table).

## 4. Flux critiques
- **Connexion** : `playerConnecting` (deferrals) → identifiants serveur (`GetPlayerIdentifierByType` license/license2/fivem/discord) → compte (clé primaire = `license2` si présent sinon `license`) → contrôle des sanctions → session ouverte → sélection/création personnage → `characterLoaded`.
- **Argent** : demande → service (`Transfer`) → domaine (`planTransfer` : validation, équilibre) → dépôt SQL (transaction, verrous ordonnés, idempotence) → événement `posted` → mise à jour NUI.
- **Production** : `presenceChanged` → ouverture/fermeture de période → aucun calcul périodique ; `settle(business, now)` à la lecture (tableau de bord, vente, approvisionnement).
- **Tebex** : webhook signé → `services/commerce` vérifie IP + HMAC → enregistre `commerce_orders` (unique par id de transaction) → crée `entitlement_deliveries` → `fw-core` consomme la file (hors-ligne OK) → attribution idempotente.

## 5. Organisation du monorepo
Voir README. Les applications Next.js et le service API seront initialisés en Phase 7 ; `services/commerce` contient dès maintenant la vérification des webhooks (testée).

## 6. Environnements
`development` (local, données fictives autorisées), `staging` (préproduction, copie anonymisée), `production`. Variable `FW_ENV` (convar `fw_env`). Voir DEPLOYMENT.
