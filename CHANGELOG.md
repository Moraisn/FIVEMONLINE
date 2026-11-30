# CHANGELOG

## [0.28.0] — 2026-12-01 — Paliers de surveillance (D-131)
### Ajouté
- Contrôles routiers, départ à +1 ★ (« enquête ») et interceptions à la sortie des biens : `services/patrols.ts`, domaine `police/patrol.ts` (2 tests), client `fw-police/client/patrol.lua`.
- Route `police.patrolUnits` : agents de contrôle / interception reconnus comme policiers (tués → « policier tué »).
- 12 réglages dans Gestion → Surveillance et descentes.
### Modifié
- `properties.onExit`, `missions.inRun`, `inventory.contrabandOf`, `surveillance.isDefending` ; `FwPoliceAdoptUnit` (units.lua).

## [0.27.0] — 2026-11-30 — Barrages, surveillance, descentes
### Ajouté
- Barrages routiers avec herse (`fw-police/client/units.lua`, `client/roadblock.lua`) ; `allowRoadblocks` transmis par le directeur.
- Surveillance policière (`services/surveillance.ts`, `police_heat`) et descentes sur les biens (`police/raid.ts`, migration 0012, saisie dans `inventory.seizeStash`).
- Module Gestion « Surveillance et descentes » ; permission `gestion.surveillance` ; commandes `/surveillance`, `/descente` ; carte « Surveillance policière » dans l'appli Braquages.

## [0.26.0] — 2026-11-30 — Police
### Ajouté
- Mort par la police → prison (peine + amende de la Gestion) ; hélicoptère de police à partir de 3 ★.
### Modifié
- 1 ★ : agents arme pointée sans tir (plus de taser) ; relevé des unités, signalements et messages police envoyés seulement quand nécessaire.
### Corrigé
- Config « Gros braquages » stockée à l'ancien format (ignorée) remplacée par la version actuelle.

## [0.25.3] — 2026-11-30 — Correctif expulsion en mission
### Corrigé
- `police.units` : identifiants réseau nuls filtrés côté client (rapport refusé → expulsion « Trop de requêtes invalides »).
### Modifié
- Violations RPC sur fenêtre glissante d'une minute ; première violation par route journalisée (`rpc.violation`).

## [0.25.2] — 2026-11-30 — Correctif applis téléphone
### Corrigé
- Les applis LB Phone affichaient les données d'aperçu en jeu : détection du jeu par l'adresse, appels NUI directs, une page par appli.

## [0.25.1] — 2026-11-30 — Outils
### Ajouté
- Ressource `fw-cdn` (images servies par FXServer), `tools/db/demarrer-bdd.bat`, `tools/build-tout.bat`, scripts `build`, `build:phone`, `build:vui`.
### Modifié
- `server.cfg` : `fw_cdn_url` → `http://127.0.0.1:30120/fw-cdn/`, `ensure fw-cdn`.

## [0.25.0] — 2026-11-30 — Téléphone : portefeuille, virements, garage, crew
### Ajouté
- `fw-core/services/phone.ts` : virements par compte de transit, véhicules pour l'appli Garage, route `crew.phone` ; appli téléphone « Crew ».
- Solde bancaire en direct dans le portefeuille (adaptateur client `fw`).
### Modifié
- `fw-phone-bridge/server/bridge.lua` : appels à fw-core par événement local avec rappel (solde, argent, véhicules).

## [0.24.0] — 2026-11-28 — Téléphone
### Ajouté
- Applications LB Phone « Braquages » et « Mécano » (`fw-phone-bridge/ui`), contacts joignables (cerveau, mécano, assurance), notifications de braquage sur le téléphone.
- Routes `vehicle.deliver` (livraison près du joueur, payante), `vehicle.locate`, `heist.phone` ; champs `deliveryFee`, `deliveryCooldown` (module Atelier et assurance).
### Modifié
- `fw-phone-bridge/client/apps.lua` : les squelettes Crew / Business / Banque sont remplacés par les deux applications.

## [0.23.2] — 2026-11-27 — Tableau de braquage interactif
### Ajouté
- Tableau de planification en liège (polaroïds avec photo satellite, ficelles, tampons, dossier, navigation clavier) ; `heist.board` renvoie le lieu et les objectifs de chaque mission.
- Commande staff `/braquagesolo` (permission `tools.heistbypass`).

## [0.23.1] — 2026-11-27 — Braquages refaits
### Modifié
- « Le casse du dépôt de Paleto » et « Le grand coffre de Vinewood » remplacés par « Le casse de la Route 68 » et « Le grand coffre de Hawick » (agences Fleeca, points Vision, vrais véhicules à voler) ; `npm run seed:heists` remplace les missions de braquage.
- Points de véhicules / de chute des grands braquages recalés sur des points validés par Vision.

## [0.23.0] — 2026-11-27 — Grands braquages v2
### Ajouté
- Domaine `missions/heists.ts` v2 (mise en place, repérage et cible tirée, approches, préparations obligatoires / facultatives à bonus, parts, frais, élite ; 3 tests) ; étapes `vehicle`, `loot`, `escape`, `interactKind`, `teleportTo` (1 test).
- Routes `heist.setup`, `heist.approach`, `heist.launch` (parts), `mission.lootBegin`, `mission.lootFinish`, `mission.alarm` ; paiement des finales par le service des braquages ; écran de résultats (`fw:heist:summary`).
- Migration 0011 ; `tools/import/seed-big-heists.ts` (`npm run seed:bigheists`) : 2 grands braquages, 26 missions.
- fw-ui : salle de planification (`HeistBoard.tsx` refait), `HeistSummary.tsx`, mini-jeux (`MissionMinigame`, `client/minigame.lua`) ; fw-missions : `client/island.lua` (île, reprise de Vision), nouvelles étapes côté client.
### Modifié
- Module « Gros braquages » : nouveau format (anciens braquages convertis à la lecture) ; rayon d'étape jusqu'à 500 m (zone de fuite).

## [0.22.0] — 2026-11-27 — Concession Vision, banque du crew au HUD, notifications et panneau de mission
### Ajouté
- fw-vehicles `client/dealer.lua` (catalogue Vision `cardealer`, aperçu, essai, achat livré) ; routes `vehicle.tryCheck`, `vehicle.buy` avec `deliver` ; champs concession (aperçu, livraison, essai, durée) ; `npm run cdn:vehicles`.
- Solde de la banque du crew dans `fw:money:balances` (permission `bank.view`) et dans le HUD.
- Preset de notification `ILLEGAL` (Vision), `fw-ui/client/missioninfo.lua` (exports `IllegalNotify`, `MissionInfo`, touche I), écran `vision/features/MissionInfo`.
- Missions : `contactName`, `portrait`, réplique par étape (`message`).
### Modifié
- Catalogue véhicules par défaut : 43 modèles, 11 catégories. fw-vehicles sans fw-vui.
- Notifications des missions, braquages et gros braquages au format Vision ; texte d'objectif à l'écran remplacé par le panneau.

## [0.21.0] — 2026-11-27 — Atelier, état des véhicules, assurance
### Ajouté
- Domaine `vehicles/customs.ts` (devis, validation, réparation, destruction, franchise ; 3 tests) ; module de config `customs` (page 21).
- Service `customs.ts` (`customs.open`, `customs.buy`, `customs.repair`) ; `vehicle.insurance` ; surveillance serveur des véhicules détruits.
- fw-vehicles : `client/props.lua` (application de l'état publié, export `ApplyProps`), `client/customs.lua` (ateliers) ; commande `/assurance`.
- fw-ui : écrans `src/vehicles/Customs.tsx` (atelier) et `Garage.tsx` (garage / assurance), `client/vehicles.lua`.
### Modifié
- Garage : écran fw-ui au lieu du menu VUI ; véhicules détruits listés avec la franchise ; santé enregistrée au rangement.

## [0.20.0] — 2026-11-27 — Missions depuis les biens, PNJ hostiles
### Ajouté
- Étape de mission `eliminate` (PNJ hostiles créés par le serveur, 2 tests) et champ `board` des missions ; service `boards.ts` (`board.view`, `board.launch`) ; type de bien `arcade` + 2 salles.
- Écran fw-ui `MissionBoard.tsx`, entrée « Ordinateur / Borne » du panneau intérieur ; `fw-missions/client/hostiles.lua`.
- `tools/import/seed-board-missions.ts` (`npm run seed:boards`) : 7 missions d'ordinateur.
### Modifié
- Les contacts n'affichent plus les missions d'ordinateur (`BOARD_ONLY`).

## Correctif en cours — 2026-11-27 — Écran de chargement
- Essai d'augmentation des pools d'intérieurs autorisés (InteriorProxy, PortalInst, OcclusionInteriorInfo, OcclusionPortalEntity, OcclusionPortalInfo) : crash pool 256 toujours reproduit par le joueur. Préparation d'un nouvel essai sans `bob74_ipl`, augmentations conservées ; cause non confirmée.
- Désactivation du maintien manuel de `fw-loadscreen` : fermeture automatique avec `ShutdownLoadingScreen()` dans les flux d'apparition et de création existants. Blocage observé à 100 % / « Bienvenue » ; correctif à vérifier en jeu après reconnexion.
- Le crash client distinct `<<unknown pool>> Pool Full, Size == 256` reste non résolu ; l'avertissement oxmysql sur les 1 145 items n'est pas une erreur de requête.
- Diagnostic pool 256 : démarrage explicite de `bob74_ipl` temporairement désactivé pour comparer sans chargement global des intérieurs. Hypothèse de saturation des pièces d'intérieurs à vérifier en jeu ; propriétés potentiellement incomplètes pendant l'essai.

## [0.19.0] — 2026-11-26 — Agence immobilière, personnalisation, police à 2 ★
### Ajouté
- Écrans fw-ui `src/properties` (agence avec carte GTA, panneau intérieur, tableau des braquages), `client/properties.lua` ; Leaflet ; `npm run cdn:map`.
- Personnalisation des biens (styles, améliorations) : domaine + 1 test, migration 0010, routes `property.agency` / `property.customize`.
### Modifié
- fw-properties sans menus VUI ; police : tirs à partir de 2 ★, arrestation sans tir à 1 ★.

## [0.18.0] — 2026-11-26 — Progression
### Ajouté
- Domaine `character/progression.ts` (+ 2 tests) ; fw-core `services/progression.ts` (XP joueur / crew, niveaux, primes de niveau du crew, state bag `fw:progress`) ; niveaux requis (propriétés, braquages) ; module Gestion « Progression » ; écran Vision de montée de niveau du crew.
### Corrigé
- Création de crew : « Label » trop long refusé (INVALID_PAYLOAD) — le tag est maintenant déduit du « Nom ».

## [0.17.0] — 2026-11-26 — Propriétés et gros braquages (D-120)
### Ajouté
- Migration 0009 (`owned_properties`, `heist_progress`) ; domaines propriétés et braquages (+ 2 tests).
- fw-core `services/properties.ts` (achat perso / crew, revente, entrée / sortie instanciées, coffre) et `services/heists.ts` (tableau, lancement, progression) ; missions : option `heistOnly`, lancement depuis le tableau, écouteurs de fin ; coffre de l'inventaire généralisé (véhicule / propriété).
- Ressource `fw-properties` ; modules Gestion Propriétés et Gros braquages ; `npm run seed:heists`.
### Modifié
- Entreprises reportées (D-120).

## [0.16.0] — 2026-11-26 — Arrestation et prison (D-013)
### Ajouté
- Domaine `police/arrest.ts` (+ 2 tests) ; migration 0008 `jail_sentences`.
- fw-core `services/jail.ts` : arrestation par les agents PNJ ou reddition, amende, peine comptée en ligne, périmètre, travail, évasion ; routes `jail.*`, `staff.jail`, `staff.unjail` ; commandes /jail /unjail ; aides `police.levelOf`, `police.nearestUnitDistance`, `missions.failForArrest`.
- fw-police `client/jail.lua` (mains levées X, affichage de la peine, tâches) ; F10 et menu ALT ; module Gestion « Arrestation et prison » (page 17).

## [0.15.0] — 2026-11-26 — Mort et hôpital (D-012)
### Ajouté
- Domaine `character/death.ts` (frais médicaux, paiement liquide puis banque, hôpital le plus proche, délai) + 3 tests.
- fw-core `services/death.ts` (constat serveur, réapparition payante, téléportation serveur), routes `death.respawn`, `death.state` ; module Gestion « Mort et hôpital » (page 16).
- fw-ui : écran de mort de Vision, `client/death.lua` (réanimation, protection 10 s).

## [0.14.0] — 2026-11-26 — Gestion → Joueurs et Crews
### Ajouté
- Gestion → Joueurs (écran Vision, pont RPC) : services `gestionPlayers.ts`, routes `gestion.players`, `gestion.player`, `gestion.playerItemSet`, `gestion.playerBan`, `gestion.playerUnban`, `gestion.playerWarn` (avertissement hors ligne possible).
- Gestion → Crews (composants Vision) : services `gestionCrews.ts` + fonctions d'administration dans `crews.ts` (grade, exclusion, ajout, dissolution sous verrou de crew, historique, audit) ; routes `gestion.crew*`.

## [0.13.0] — 2026-11-26 — Crew F1, menu ALT, F10 complet, commandes staff (D-119)
### Ajouté
- Menu staff F10 à la structure de Vision (fiche joueur complète, joueurs hors ligne, staff en ligne, outils, météo / heure) ; services `staffTools`, `staffCommands` (26 commandes « / » serveur + 7 locales).
- Inventaire : coffre de véhicule (K / ALT), recharge R, faim et soif (migration 0007, `needs.ts` + tests, jauges Vision).
- Gestion : Logs (audit), Météo et heure (module `world`, horloge synchronisée `fw-core/client/world.lua`).
- Crew : radial F1, gestion du crew et création (écrans Vision) ; service `crewUi.ts`.
- Menu contextuel ALT (écran Vision) avec API d'extension.
- `npm run seed:test` : 70 braquages repris de Vision + 3 missions de test.
### Corrigé
- `fw-clothing` n'était pas lancé (ajout `server.cfg` sans effet à cause des fins de ligne) ; `ensure chat` ajouté.

## [0.12.0] — 2026-11-26 — Inventaire, vêtements et banque (repris de Vision, D-118)
### Ajouté
- Migration 0006 `items` + `inventories` ; import du catalogue Vision (`npm run import:items`, 1143 items) ; rapatriement des images (`npm run cdn:items`).
- Domaine `inventory/inventory.ts` (grille Vision 4 colonnes par catégorie, poids, empilement) et `inventory/clothing.ts` (pièces, porter / retirer, tenue) ; `bank/iban.ts`. Tests 88/88.
- fw-core : services `items`, `inventory`, `clothes`, `bank` ; routes `inventory.*`, `clothes.*`, `bank.screen`, `bank.transferIban`, `bank.locations`, `gestion.items*`, `staff.giveItem`.
- fw-ui : écran d'inventaire Vision (TAB), HUD de l'arme, raccourcis 1–5, roulette d'armes désactivée, objets au sol ; catalogue NewGrandMenu (relais `fw-ui:catalogue`) ; écran Banque ; Gestion → Items.
- Ressource `fw-clothing` (magasins, essayage, achat, tenue) ; Gestion → Vêtements.
- Dépendance fw-ui : `recharts` 2.15.1 (graphique de la banque, comme Vision).

## [0.11.1] — 2026-11-26 — Correctifs après le premier test en jeu
### Corrigé
- K-019 : une table Lua vide arrivait en `[]` et faisait échouer `character.list` (chargement bloqué) — le serveur l'accepte désormais comme objet vide ; en cas d'échec, l'écran de chargement se ferme avec un message.
- Créateur : traductions françaises complètes (clés construites dynamiquement).
### Ajouté
- Discord par `server.cfg` : `fw_discord_guild` et `fw_discord_admin_role` (rôle lié au grade Fondateur au démarrage).
- Contenus streamés Vision (`[contrib]`, `[mapping]`) branchés.

## [0.11.0] — 2026-11-26 — Véhicules (critère M1 n° 8)
### Ajouté
- Domaine `vehicles/vehicles.ts` (3 tests) : plaques sans lettres ambiguës, anti-duplication (un exemplaire dans le monde), règles de sortie / rangement, garage le plus proche.
- Gestion → **Véhicules** : concession, garages (accès + point de sortie), catalogue avec prix et catégories (valeurs par défaut fournies) ; les listes de config acceptent désormais des valeurs par défaut.
- fw-core `services/vehicles.ts` + 6 routes `vehicle.*` : achat personnel ou sur la banque du crew (vehicle.buy + plafonds, idempotent via le registre), sortie créée par le serveur (OneSync, plaque serveur, compare-and-set), rangement (plaque + zone), verrouillage, retour au garage après redémarrage / suppression de l'entité.
- Ressource `fw-vehicles` : blips, menus VUI concession / garage, rangement (E), verrouillage (U).

## [0.10.0] — 2026-11-26 — Police PNJ, directeur v0 (Phase 5) + premier environnement réel
### Ajouté
- `police/director.ts` (repérage par proximité, réglages, équipages, armement ; 1 test) ; service `fw-core/services/police.ts` : recherche par joueur (escalade, perte après délai hors de vue), infractions détectées serveur (`weaponDamageEvent` : agression / meurtre de civil ou d'agent), incidents et budget global (dispatch), unités déclarées par netId, suppression serveur en fin d'incident ; route `police.units`.
- Ressource `fw-police` : véhicules et agents réseau apparaissant hors de vue sur la route, poursuite (sirènes), combat à pied, renforts, nettoyage.
- Gestion → **Police** : agents par niveau, budget, distance de repérage, délais pour semer, effacement à la mort.
- Le niveau de recherche des braquages et missions passe par le directeur (plus de valeur figée).
- Environnement : FXServer, MariaDB 12.2 dédiée (3307), `secrets.cfg`, LB Phone (copie Vision adaptée), `start-dev.cmd`, `start-mariadb-dev.cmd`.

## [0.9.0] — 2026-11-26 — Moteur de missions v0 (Phase 4)
### Ajouté
- Domaine `missions/missions.ts` (3 tests) : démarrage (contact, recharge, crew à proximité plafonné), étapes « se rendre » / « rester sur place » validées par position et durée, marchandise perdue à la mort du porteur, délai, décroissance de répétition (−15 %, plancher 25 %), partage exact (part crew puis parts égales).
- Gestion → **Missions** : missions et étapes éditables (liste imbriquée, ordre modifiable, « à ma position »).
- fw-core `services/missions.ts` + 6 routes `mission.*` : instance privée optionnelle, mort détectée côté serveur, paiements idempotents (joueurs → banque, part crew → banque du crew), historique `mission_runs` (migration 0005) pour recharges et répétitions, runs interrompus clos au redémarrage.
- Ressource `fw-missions` : contacts PNJ, GPS, objectif à l'écran avec compte à rebours, interactions, `/abandonmission`.
- `services/wanted.ts` : relèvement provisoire du niveau de recherche partagé (braquages, missions).

## [0.8.0] — 2026-11-26 — Moteur de braquage
### Ajouté
- Domaine `robbery/robbery.ts` (4 tests) : démarrage (actif, recharge, distance, joueurs min.), butin tiré au démarrage et réparti en entiers (60 % caisses / 40 % coffre), fouille vérifiée (présence, durée, un point à la fois, pas de double butin), abandon (zone quittée, délai), recharge.
- fw-core `services/robbery.ts` + routes `robbery.start / lootBegin / lootFinish` : positions serveur, horloge serveur, butin en liquide via le registre (clé par point), niveau de recherche relevé, audit, état diffusé (GlobalState).
- Ressource `fw-robbery` : caissier local, menace en visant avec une arme, marqueurs, fouille avec annulation, notifications.

## [0.7.0] — 2026-11-26 — Gestion (touche G), D-116
### Ajouté
- Configuration à chaud par schémas partagés serveur/interface (`packages/domain/src/config`, 5 tests) : modules Écran de chargement, Discord, Variables de jeu, Braquages (lieux, PNJ, caisses, coffre, butin, recharge, niveau de recherche).
- fw-core : `services/config.ts` (validation, compare-and-set, historique, audit, GlobalState), `services/discord.ts` (rôles via bot, jeton en secret), `services/server.ts` (ressources, redémarrage programmé), 10 routes `gestion.*` ; grades staff liés aux rôles Discord (migration `0004`), anti-escalade (`canGrant`, 2 tests).
- fw-ui : Gestion Vision (fenêtre, onglets, tableau de bord) avec éditeur générique, pages Permissions et Serveur ; `client/gestion.lua` (G, position, téléportation).
- fw-loadscreen : accent, diaporama, astuces et étapes pilotés par la Gestion.

## [0.6.0] — 2026-11-26 — Interfaces Vision, phase 1 (D-114, D-116, D-117)
### Ajouté
- **Notifications Vision** (notistack) à la place des toasts fw-ui : nos clés serveur sont converties (texte échappé, couleurs Vision), annonces staff (présentation « annonce » au nom du projet), alertes de report staff ; export `fw-ui:Notify`.
- **Menu Échap Vision** (`fw-ui/client/escape.lua` + écran) : carte, paramètres, support (report) ; Personnage et Boutique affichés « Bientôt » (phase 3 / V-5). Menu pause natif remplacé une fois le personnage chargé.
- **fw-vui** : bibliothèque de menus VUI de Vision (sources reprises, sans CDN ni Google Fonts).
- **Staff** : migration `0003_staff.sql` (grades, attribution, reports, configuration à chaud historisée), domaine `staff/permissions.ts` (4 tests), service `fw-core/services/staff.ts` + 21 routes `staff.*` / `report.create` — permission vérifiée côté serveur, hiérarchie stricte, audit de chaque action ; argent staff via le registre (MINT/SINK, idempotent).
- **fw-admin** : menu staff F10 (joueurs, fiche joueur : aller à / ramener / geler / soigner / spectate / argent / avertir / expulser / bannir / historique ; reports ; outils : noclip, gamertags, TP marqueur, coordonnées ; annonce) et commande `/report`.
- Visuels supplémentaires rapatriés (Échap, notifications) — `npm run cdn:mirror:static`.

## [0.5.0] — 2026-11-26 — Créateur de personnage Vision (D-114)
### Ajouté
- Créateur de personnage repris de l'interface Vision (identité, héritage, visage, apparence, vêtements, caméras, rotation, apparence aléatoire) dans `fw-ui/web/src/vision/`, avec couche de compatibilité (appels NUI, traductions françaises embarquées, ressources locales).
- `fw-ui/client/vision.lua` : relais des callbacks d'origine vers les ressources de jeu (réponse garantie sous 3 s) ; export `SendAction`.
- `fw-character` réécrit : catalogues construits à partir du ped réel, conversion vers l'apparence v1, envoi à `character.create`, erreurs affichées en notification.
- Visuels du créateur servis par CDN (convar `fw_cdn_url`, D-115) ; script `npm run cdn:mirror` (rapatriement depuis le CDN Vision, reprise, manifeste sha256) et `npm run cdn:serve` (miroir local en dev).
### Supprimé
- Ancien créateur fw-ui (`src/creator/`).

## [0.4.0] — 2026-11-26 — Écran de chargement et arrivée
### Ajouté
- Ressource `fw-loadscreen` (HTML/CSS/JS statiques, sans build, polices OFL locales) : nom et accroche reçus du serveur (`deferrals.handover`, source `identity.json`), progression réelle du client (jamais simulée en jeu), étapes Ressources / Monde / Session / Personnage, astuces limitées aux règles déjà implémentées, mode « mouvement réduit ».
- Fermeture manuelle (`loadscreen_manual_shutdown`) : fw-core indique l'étape (`SendLoadingScreenMessage`) puis ferme l'écran une fois le personnage prêt.
- Cinématique d'arrivée (`fw-core/client/arrival.lua`) à la première apparition de la session : descente de caméra de 160 m vers le personnage, passable (Entrée / Espace), désactivable (`FW.Config.arrivalCinematic`).
- fw-ui : carte d'arrivée (nom, quartier, rue, heure du jeu) ; HUD masqué pendant la cinématique.
- fw-core : alias `@shared/*` vers `packages/shared-config`.
### Corrigé
- Notification « Invitation de crew » : ne renvoie plus vers un gestionnaire de crew qui n'existe pas encore.

## [0.3.0] — 2026-11-26 — Créateur de personnage
### Ajouté
- Format d'apparence v1 strict (`packages/domain/src/character/appearance.ts`) validé côté serveur : modèle freemode uniquement, bornes des natives, tableaux uniquement, pas de doublons.
- Écran de création dans fw-ui (identité, hérédité, 20 traits du visage, pilosité/yeux, tenue) avec limites lues sur le ped réel.
- Ressource `fw-character` : scène, caméras visage/silhouette avec transitions, rotation, aperçu en direct, envoi à `character.create`.
- Instance privée (routing bucket) avant le chargement du personnage ; retour au monde commun à la sélection.
- fw-ui : relais d'événements locaux `fw-ui:<écran>:<action>`, export `Send`, écrans verrouillés (Échap inactif).

## [0.2.0] — 2026-11-26 — Interface et robustesse
### Ajouté
- Ressource `fw-ui` : React 18 + Vite 5 + Tailwind 3 + Framer Motion, tokens du design system, polices locales (OFL).
  HUD (argent liquide/banque avec variation animée, crew, étoiles de recherche), notifications, pile de focus NUI, proxy RPC, mode « animations réduites ».
- Outils de prévisualisation navigateur (`?mock`, données fictives signalées, inactifs dans FiveM).
- Soldes poussés au client après chaque mouvement d'argent (`fw:money:balances`).
### Corrigé
- K-014/K-015 : opérations d'un même crew sérialisées (`KeyedMutex`).

## [0.1.0] — 2026-11-26 — Core
### Ajouté
- fw-core en couches (core / repo / services), RPC à schéma strict et rate-limit par route, planificateur unique, bus d'événements.
- Services : personnages (création, sélection, position serveur), argent (banque, virements, liquide), crews SQL (cycle de vie complet, banque, plafonds, validations collectives), audit.
- Client : apparition, apparence, commandes de test `/fw*` (dev).
- Bibliothèque de validation `packages/domain/src/security/schema.ts`, runner de migrations, guide `tests/ingame/CORE_SMOKE.md`.
### Modifié
- `fw_env` devient une convar répliquée (`setr`) ; gestionnaire de paquets : npm (D-111).

## [0.0.1] — 2026-11-26 — Initialisation
### Ajouté
- Monorepo, identité configurable (`packages/shared-config/identity.json`), documentation permanente complète.
- Domaine TypeScript testé : registre en partie double, production par périodes d'activité, crews/permissions/plafonds, propriété PLAYER|CREW, police (étoiles, surveillance, directeur), rate-limit, ULID.
- Vérification et classification des webhooks Tebex (`services/commerce`).
- Migrations SQL 0001 (fondations) et 0002 (procédure `ledger_post`) — non exécutées.
- Ressource `fw-core` (serveur TS + client Lua) et `fw-phone-bridge` (adaptateur LB Phone) — non exécutées.
- Simulateur économique (`npm run sim`) et paramètres (`economy.json`).
- Checklist d'acceptation du prototype (`tests/ingame/PROTOTYPE_ACCEPTANCE.md`).
