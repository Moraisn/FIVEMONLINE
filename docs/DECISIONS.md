# DECISIONS — Registre des décisions

Statuts : **VALIDÉE** (porteurs du projet), **PRISE** (décision technique mineure prise par l'équipe dev, réversible), **PROPOSÉE** (attend validation).

## Décisions définitives du projet (VALIDÉES — brief initial)

| ID | Sujet | Décision |
|---|---|---|
| D-001 | Environnement | Nouveau projet, à partir de zéro |
| D-002 | Capacité cible | 200 à 300 joueurs simultanés (à démontrer par tests) |
| D-003 | Monde | Monde ouvert commun + missions instanciées |
| D-004 | PvP | Monde ouvert, mode passif, zones stratégiques |
| D-005 | Police | 100 % PNJ, IA personnalisée |
| D-006 | Taille des crews | 1 à 30 membres |
| D-007 | Appartenance | Un seul crew par joueur |
| D-008 | Production | Uniquement lorsqu'au moins un membre du crew est connecté |
| D-009 | Attaques d'entreprises | Uniquement pendant les guerres déclarées |
| D-010 | Économie | Marché libre joueurs/crews + commerces PNJ |
| D-011 | Progression | Équilibrée sur plusieurs mois |
| D-012 | Mort | Perte des marchandises de mission + frais médicaux |
| D-013 | Arrestation | Prison avec possibilité d'évasion |
| D-014 | Roleplay | Immersion libre, aucune obligation |
| D-015 | Vocal | Proximité, radio, téléphone |
| D-016 | Téléphone | LB Phone (commercial) |
| D-017 | Monétisation | Avantages autorisés sans déséquilibre compétitif |
| D-018 | Direction artistique | Identité originale, motion design premium |
| D-019 | Persistance | Monde permanent, pas de wipe planifié |
| D-020 | Accès | Public, sans whitelist |
| D-021 | Paiement | Tebex |

## Décisions techniques

### D-100 — Framework maison, pas d'ESX/QBCore (VALIDÉE, brief §5)

### D-101 — Logique métier pure en TypeScript, testée hors FiveM (PRISE)
- **Contexte** : le brief privilégie Lua pour les ressources de jeu et TypeScript « lorsque pertinent ». Les règles les plus critiques (argent, production, permissions) doivent être testables sans client FiveM, en CI.
- **Décision** : `packages/domain` contient la logique pure (aucun appel natif, aucune IO). Elle est consommée par la ressource serveur `fw-core` (runtime JS de FXServer) et par les services web (même code pour le jeu, le back-office et le simulateur).
- **Conséquences** : le serveur autoritatif `fw-core` est en TypeScript compilé (bundle esbuild CJS). Le code client et les ressources gameplay restent en Lua. Les appels Lua→`fw-core` passent par les exports FiveM (inter-runtime supporté).
- **Risque** : version de Node embarquée par FXServer à vérifier sur l'artefact choisi → cible de build conservatrice (`node16`). Voir KNOWN_ISSUES K-002.
- Réversible : la logique pure peut être portée en Lua si les mesures de perf l'exigent.

### D-102 — Registre comptable en partie double (PRISE)
Tout mouvement d'argent est une transaction équilibrée (somme des écritures = 0) entre comptes. La création monétaire passe par un compte système `SYSTEM/MINT` (sources), la destruction par `SYSTEM/SINK` (puits). Comme la somme de tous les soldes vaut toujours 0 : masse monétaire en circulation = somme des soldes non-système = −(solde(MINT) + solde(SINK)). Argent créé = −solde(MINT), argent détruit = solde(SINK). Idempotence par clé unique. Verrouillage `SELECT … FOR UPDATE` dans l'ordre croissant des ids de compte (évite les interblocages).

### D-103 — Production par périodes d'activité (PRISE, implémente D-008)
Une table de périodes d'activité par crew (ouverte à la 1re présence active, fermée au départ du dernier membre actif). La production d'une entreprise est calculée paresseusement (« settle ») à la lecture ou à un événement, par intersection [dernier règlement, maintenant] ∩ périodes actives. Battement serveur toutes les 60 s ; au démarrage, toute période ouverte est fermée à la date du dernier battement → aucune production pendant un arrêt.

### D-104 — AFK ne compte pas comme présence (PROPOSÉE, impacte D-008)
Un membre inactif (aucune entrée/déplacement significatif) depuis > 15 min ne maintient pas la période d'activité ouverte. **Impact gameplay** : un crew ne peut pas laisser un compte AFK pour produire indéfiniment. Seuil configurable. **Validation demandée.**

### D-105 — Communication jeu ↔ web par base de données + file de livraison (PRISE)
Le serveur de jeu n'expose aucun port HTTP métier. Les services web (Tebex, back-office) écrivent dans des tables de file (`entitlement_deliveries`, `admin_commands`) consommées par le serveur de jeu. Permet la livraison hors-ligne et l'idempotence.

### D-106 — Vocal : pma-voice (PROPOSÉE)
Maintenu, open source (GPL-3.0 — usage en ressource serveur, pas de redistribution modifiée prévue), proximité + radio + appels, supporté par l'écosystème. Compatibilité de routage audio des appels LB Phone à confirmer (docs LB Phone ne le mentionnent pas). Alternative : SaltyChat (plugin TeamSpeak, plus lourd pour un serveur public sans whitelist). **Validation demandée.**

### D-107 — Wanted level personnalisé, natif désactivé (PRISE)
Le niveau de recherche natif est client-local et non synchronisé de façon fiable en OneSync. Le serveur tient l'état 0–5 (`WantedState`), réplique via State Bag `fw:wanted`, et le client neutralise le dispatch natif (`SetMaxWantedLevel(0)`, `EnableDispatchService` off) tout en affichant notre HUD. Voir NATIVE_RESEARCH §Police.

### D-108 — Monnaie entière, horodatage UTC ms (PRISE)

### D-109 — Nom de code « MERIDIAN » et préfixe de ressources `fw-` (PRISE)
Identité dans `packages/shared-config/identity.json`. Le préfixe `fw-` ne dépend pas du nom commercial.

### D-111 — npm comme gestionnaire de paquets (PRISE)
npm (livré avec Node) pour la racine et `fw-core` ; versions exactes épinglées. Réévaluer pnpm quand les applications Next.js arriveront (Phase 7).

### D-112 — Le client ne fournit que des intentions (PRISE)
Les RPC reçoivent des identifiants et une `requestId` d'idempotence ; jamais de position, de prix ou d'identité. Positions lues par `GetEntityCoords(GetPlayerPed(src))` côté serveur (OneSync). Le dépôt/retrait bancaire exige d'être à une agence ; le virement (application Banque) est possible partout.

### D-113 — Commandes `/fw*` de développement (PRISE)
Actives seulement si `fw_env = development` ; elles appellent les mêmes RPC que l'interface, sans aucun privilège. Permettent de tester le core avant fw-ui.

### D-110 — Guerres : acceptation, fenêtres et protections (PROPOSÉE)
Voir GAME_DESIGN §Guerres. **Validation demandée avant implémentation** (exigence du brief §33).
