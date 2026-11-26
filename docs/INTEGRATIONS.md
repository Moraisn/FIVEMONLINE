# INTEGRATIONS

## 1. LB Phone (commercial — non présent dans le dépôt)
Sources lues le 2026-11-26 : https://docs.lbscripts.com/phone/ , `/installation/`, `/configuration/`, `/configuration/webrtc/`, `/custom-framework/` (+ `client/`, `server/`), `/custom-apps/`, `/exports/client-exports/`, `/exports/server-exports/`, `/exports/client-events/`, `/exports/server-events/`.

### Dépendances
MariaDB ≥ 10.11, **oxmysql** (requis), `loaf_bcrypt` (recommandé, `add_unsafe_worker_permission loaf_bcrypt` avant `start lb-phone`), OneSync Infinity (AirShare), artefacts serveur à jour. Ordre de démarrage : framework → oxmysql → inventaire → lb-phone → apps personnalisées. Import de `lb-phone/phone.sql` (tables `phone_*`).

### Intégration framework personnalisé (documentée)
Fichiers modèles : `lb-phone/client/custom/frameworks/standalone.lua` et `lb-phone/server/custom/frameworks/standalone.lua` ; on peut créer ses propres fichiers (`Config.Framework = "fw"`, chaque fichier commence par `if Config.Framework ~= "fw" then return end`).
- Serveur à implémenter : `GetIdentifier(source)`, `HasPhoneItem(source, number)`, `GetCharacterName(source)`, `GetBalance(source)`, `AddMoney`, `AddMoneyOffline(identifier, amount)`, `RemoveMoney`, `GetPlayerVehicles`, `GetVehicle(source, plate)`, `IsAdmin`, `GetJob`, `GetEmployees`, `GetAllEmployees`, `RefreshCompanies`, `CreateUsableItem` (opt.).
- Client à implémenter : `loaded = true` au chargement, `FetchPhone()`, `LogOut()` au déchargement, `SendReactMessage("wallet:setBalance", n)`, `HasPhoneItem`, `HasJob`, `ApplyVehicleMods`, `CreateFrameworkVehicle`, `GetCompanyData`, `DepositMoney`, `WithdrawMoney`, `HireEmployee`, `FireEmployee`, `SetGrade`, `ToggleDuty`.

**Stratégie** : `fw-phone-bridge/lbphone/` contient nos deux fichiers `fw.lua` (client/serveur) qui **ne font qu'appeler les exports de `fw-core`**. Ils seront copiés dans `lb-phone/*/custom/frameworks/` à l'installation (script de déploiement), sans modifier aucun autre fichier de LB Phone. **Statut des fichiers escrow : non confirmé par la documentation** → à vérifier à réception de la licence (K-004).
- Mapping : `GetIdentifier` → id de personnage `char:<id>` ; argent → compte `PLAYER/bank` via le registre (chaque appel = transaction idempotente, motif `phone:*`) ; `AddMoneyOffline` → transfert vers le compte du personnage même hors ligne (le registre ne dépend pas de la connexion) ; véhicules → `fw-vehicles` ; « job/company » → **crew** (le grade donne `isBoss` si permission `crew.members.manage`).

### Applications personnalisées
Export client `exports["lb-phone"]:AddCustomApp({ identifier, name, description, developer, defaultApp, size, icon, ui, onUse, onOpen, onClose, ... })` → `success, err`. UI = `GetCurrentResourceName() .. "/ui/dist/index.html"`. UI→Lua : `fetchNui(event, data)` + `RegisterNUICallback`. Lua→UI : `exports["lb-phone"]:SendCustomAppMessage(identifier, data)` + `onNuiEvent` côté UI. Attendre le démarrage de lb-phone (+~500 ms). L'UI demande ses données au montage (pas de push dans `onOpen`).
Apps prévues : Crew Manager, Business Manager, Banque, Garage, Missions, Immobilier, Marketplace, Territoires, Classements, Actualités, Boutique, Alertes de surveillance, Événements. Toutes les données passent par les callbacks serveur `fw-core` (jamais de calcul de solde côté UI).

### Exports serveur utiles
`GetEquippedPhoneNumber(source|identifier)`, `GetSourceFromNumber`, `SendNotification(target, data)`, `NotifyEveryone`, `SendMail({to, sender, subject, message, actions})`, `SendMessage(from, to, message)`, `AddTransaction(phoneNumber, amount, title)` (historique affiché seulement — **pas** de solde), événements `lb-phone:numberChanged`, `lb-phone:phoneNumberGenerated`, `lb-phone:newCall`, `lb-phone:callEnded`.

### Points non confirmés
Fichiers non escrow · système vocal utilisé pour les appels (pma-voice non mentionné dans les pages lues) · schéma complet des tables · build minimale. → validés uniquement après achat de la licence et tests.

## 2. Tebex
Sources lues : https://docs.tebex.io/developers/webhooks/overview , `/headless-api/introduction`, `/headless-api/guides/baskets/authorize-a-basket`, `/headless-api/guides/checkout`, `/game-server-api/overview`, `/game-server-api/authentication`, https://github.com/tebexio/Tebex-FiveM (MIT).

### Webhooks (source de vérité des paiements)
- En-tête `X-Signature` = `hex(HMAC_SHA256(key = secret, msg = hex(SHA256(corps brut))))`. Toujours sur le **corps brut**.
- IP sources documentées : `18.209.80.3`, `54.87.231.232` (répondre 404 sinon). Liste à revérifier régulièrement.
- Validation : `validation.webhook` → répondre 200 `{"id": "<id reçu>"}`.
- Types utilisés : `payment.completed`, `payment.declined`, `payment.refunded`, `payment.dispute.opened|won|lost|closed`, `recurring-payment.started|renewed|ended|cancellation.requested|cancellation.aborted`. `recurring-payment.ended` ⇒ révocation.
- Réponse non-2xx ⇒ réessais par Tebex → traitement **idempotent** par `id` de webhook et `transaction_id`.
- Implémenté et testé unitairement : `services/commerce/src/tebex-webhook.ts`.

### Paiement et identification
Headless API (`https://headless.tebex.io/api/accounts/{token}`) : panier → `GET /baskets/{ident}/auth?returnUrl=` (options d'authentification) → redirection `links.checkout` (page Tebex). **Le mode d'identification FiveM/Cfx.re dans le Headless API n'est pas confirmé** dans les pages lues (K-005). Approche prévue : le joueur se connecte sur notre site (compte lié à son `license`/`fivem` via un code affiché en jeu), le site crée le panier en renseignant le nom d'utilisateur attendu ; l'attribution se fait **uniquement** au webhook `payment.completed` en résolvant le compte via notre table de liaison.
### Plugin officiel Tebex-FiveM
Exécute des commandes console (`add_ace resource.Tebex-FiveM command allow`, secret dans `config.json`, en-tête Game Server API `X-Tebex-Secret`). **Non retenu comme mécanisme principal** : l'exécution de commandes console est moins traçable que notre file `entitlement_deliveries` alimentée par webhooks signés. Peut servir de secours.

### Conformité (BLOQUANT avant tout catalogue)
Les conditions Cfx.re/Rockstar n'ont pas pu être lues automatiquement (PDF `https://static.cfx.re/platform-license-agreement-10-sept-2026.pdf` illisible par l'outil, autres pages 403/404). **Aucune règle de monétisation n'est considérée comme acquise.** Un humain doit lire ce document et les conditions Tebex ; le catalogue proposé (GAME_DESIGN / ROADMAP Phase 7) restera à l'état de proposition jusque-là (K-006).

## 3. Vocal — pma-voice (proposé, D-106)
https://github.com/AvarianKnight/pma-voice — proximité, radio, appels, routage par bucket. À confirmer : compatibilité avec les appels LB Phone.

## 4. Discord (optionnel)
Liaison OAuth2 sur le site (scope `identify`) — jamais requis pour jouer.
