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
| `fw-ui` | React/Vite (NUI) | HUD, notifications, menus, créateur de personnage | à faire |
| `fw-character` | Lua | Créateur de personnage (natives freemode) | à faire |
| `fw-crews` | Lua + exports core | Crews, grades, invitations, banque collective | domaine écrit |
| `fw-business` | Lua + core | Moteur d'entreprises, production | domaine écrit |
| `fw-vehicles` | Lua + core | Garages, immatriculations, sortie unique | à faire |
| `fw-missions` | Lua + core | Moteur de missions | à faire |
| `fw-police` | Lua client + core | Directeur, recherche, surveillance | domaine écrit |
| `fw-phone-bridge` | Lua | Adaptateur LB Phone (`custom/frameworks`) + apps | squelette écrit |
| `fw-voice` | Lua | Façade pma-voice | à faire |
| `fw-commerce-delivery` | via fw-core | Consommation de la file d'attributions Tebex | à faire |

### Interfaces entre modules (contrats)
- **Exports serveur `fw-core`** (appelables depuis Lua) : `GetCharacterId(src)`, `GetAccountId(ownerType, ownerId, kind)`, `Transfer(req)` → `{ok, txId, error}`, `GetBalance(accountId)`, `HasCrewPermission(src, perm)`, `GetCrewId(src)`, `AuditLog(entry)`, `RegisterCallback(name, fn)`.
- **Événements serveur internes** (`TriggerEvent`, jamais réseau) : `fw:session:characterLoaded(src, characterId)`, `fw:session:characterUnloaded(src, characterId, reason)`, `fw:crew:presenceChanged(crewId, activeCount)`, `fw:ledger:posted(tx)`.
- **State Bags** (lecture client, écriture serveur uniquement) : `player.state['fw:char']` (id public, nom), `player.state['fw:crew']` (id, tag, couleur), `player.state['fw:wanted']` (0–5), `player.state['fw:passive']` (bool), `entity.state['fw:owner']` (véhicules : type/id).
- **Réseau client→serveur** : toujours via `fw-core` RPC (`fw:rpc` avec nom, id, payload) → validation de schéma + rate-limit par nom + vérification de session avant dispatch.

## 4. Flux critiques
- **Connexion** : `playerConnecting` (deferrals) → identifiants serveur (`GetPlayerIdentifierByType` license/license2/fivem/discord) → compte (clé primaire = `license2` si présent sinon `license`) → contrôle des sanctions → session ouverte → sélection/création personnage → `characterLoaded`.
- **Argent** : demande → service (`Transfer`) → domaine (`planTransfer` : validation, équilibre) → dépôt SQL (transaction, verrous ordonnés, idempotence) → événement `posted` → mise à jour NUI.
- **Production** : `presenceChanged` → ouverture/fermeture de période → aucun calcul périodique ; `settle(business, now)` à la lecture (tableau de bord, vente, approvisionnement).
- **Tebex** : webhook signé → `services/commerce` vérifie IP + HMAC → enregistre `commerce_orders` (unique par id de transaction) → crée `entitlement_deliveries` → `fw-core` consomme la file (hors-ligne OK) → attribution idempotente.

## 5. Organisation du monorepo
Voir README. Les applications Next.js et le service API seront initialisés en Phase 7 ; `services/commerce` contient dès maintenant la vérification des webhooks (testée).

## 6. Environnements
`development` (local, données fictives autorisées), `staging` (préproduction, copie anonymisée), `production`. Variable `FW_ENV` (convar `fw_env`). Voir DEPLOYMENT.
