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
| D-017 | Monétisation | ~~Avantages autorisés sans déséquilibre compétitif~~ → révisée : boutique identique à Vision (voir D-017 révisée) |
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

### D-114 — Créateur de personnage repris de l'interface Vision (PRISE, 2026-11-26)
Sur demande des porteurs du projet, qui **attestent détenir les droits** sur l'interface Vision (`SERVEURVISION/VisionV2-interface`), le créateur de personnage de Vision remplace celui de fw-ui. Code copié dans `game-server/resources/[interface]/fw-ui/web/src/vision/` ; chaque adaptation est marquée « fw : ».
- **Non repris** : musiques du créateur (titres du commerce, droits de diffusion non couverts), images et polices servies par `cdn.visionrp.fr` / Google Fonts (remplacées par des fichiers locaux ou des repères textuels), sélection de personnage (multicharacter), peds personnalisés, tatouages, récupération d'anciens personnages, import/export XML, choix du point d'apparition.
- **Protocole** : l'écran garde ses callbacks d'origine (`nui:char-creator:*`, `CreationPersonnage*`), relayés par `fw-ui/client/vision.lua` vers `fw-character`, qui convertit les données en apparence v1 (aucune dépendance ESX/skinchanger). Le serveur revalide tout à `character.create`.
- **Dépendances ajoutées (versions exactes, D-111)** : `sass`, `clsx`, `react-icons`, `react-svg`, `@fontsource/montserrat`, `@fontsource/lato`. `@mui/material` évité (curseur natif à la place).
- Conséquence : l'écran Vision n'utilise pas le design system « Nocturne » (DESIGN_SYSTEM.md) ; cohabitation assumée.

### D-115 — Visuels servis par notre propre CDN (PRISE, 2026-11-26 ; choix du fournisseur EN ATTENTE)
Les visuels volumineux (créateur : parents, coiffures, maquillages, photos de vêtements…) ne sont pas embarqués dans les ressources : ils sont servis par un CDN dont la racine est la convar répliquée et publique `fw_cdn_url` (lue par fw-ui et fw-character). Sans CDN configuré : libellés seuls.
- Source initiale : rapatriement depuis le CDN Vision avec l'accord des porteurs (D-114) via `npm run cdn:mirror` → `cdn-mirror/` (hors dépôt, manifeste avec sha256 et URL d'origine). Chemins : `vision-cdn-v2/x` → `x`, `vision-fa/x` → `extra/x`.
- En développement : `npm run cdn:serve` (http://127.0.0.1:4180/), valeur par défaut de `server.cfg`.
- **Le fournisseur de production (service payant) reste à valider** par les porteurs (T-16). Aucun secret côté client : le CDN est public en lecture, le téléversement se fait hors jeu.

### D-017 (révisée le 2026-11-26) — Boutique : contenu identique à Vision (PRISE par les porteurs)
Les porteurs ont choisi de reprendre la boutique Vision telle quelle, **armes et véhicules compris**, ce qui remplace « avantages autorisés sans déséquilibre compétitif ». Conséquences signalées avant validation : avantage payant en PvP (risque de rejet par les joueurs et de déséquilibre des guerres de crews), risque de non-conformité aux conditions Cfx.re/Rockstar (lecture V-5 toujours en attente). **Aucun achat n'est activé tant que V-5 n'est pas levé** ; la livraison passe uniquement par webhook Tebex vérifié (D-105).

### D-116 — Gestion du serveur depuis le menu (PRISE, 2026-11-26)
Le panneau Gestion permet : configuration à chaud (table `server_config`, historisée), annonces, redémarrage programmé, démarrer / arrêter / redémarrer une ressource. Pas de console libre. Chaque action : permission vérifiée côté serveur, réservée aux grades les plus hauts, écrite dans `audit_logs`. Les ressources critiques (fw-core, oxmysql) ne peuvent pas être arrêtées depuis le menu.

### D-117 — Ordre de portage Vision (PRISE, 2026-11-26)
1. Menu Échap + VUI + menu staff (joueurs, sanctions, outils) + permissions staff en base. 2. Gestion. 3. Boutique. Détail : `docs/VISION_PORT.md`.

### D-129 — Barrages routiers, surveillance policière et descentes (PRISE, 2026-11-30)
Demande des porteurs : « fais les barrages de flics et les descentes ». **Barrages** (3 ★ et plus, si le directeur l'autorise — désactivés en mode dégradé du budget) : quand le suspect fuit en voiture à plus de ~43 km/h, l'hôte de l'incident place à ~200 m devant lui deux voitures en travers, des agents à pied (tir à partir de 2 ★) et une herse ; la herse crève les pneus du véhicule que le joueur conduit (seul le client conducteur peut le faire) ; un barrage toutes les 45 s au plus, retiré une fois dépassé ou après 2 min. **Surveillance** (table `police_heat`, GAME_DESIGN §6) : 0–1000 par joueur et par crew, demi-vie 72 h ; gains : étoiles reçues, policier tué, arrestation, braquage de magasin, préparation / finale de gros braquage ; part reportée au crew. **Descentes** : vérification périodique ; un bien dont le propriétaire (joueur ou crew) dépasse le palier peut être perquisitionné (chance réglable) ; **seule la contrebande** (drogues, armes, munitions, réglable) est saisie, **jamais plus de 30 %** de chaque objet, **jamais deux descentes en moins de 48 h** sur un bien (règles plancher, non contournables par la Gestion) ; occupants expulsés et recherchés ; surveillance réduite après la descente ; historique `police_raids` (migration 0012). Tout réglable dans Gestion → Surveillance et descentes (page 22).

### D-131 — Effets des paliers de surveillance : contrôles, enquête, interceptions (PRISE, 2026-12-01)
Choix des porteurs : « Finir la surveillance » (contrôles = patrouilles qui te contrôlent ; enquête = la police démarre plus haut ; interceptions = unités qui t'attendent à la sortie de chez toi). Palier retenu = le plus élevé du joueur et de son crew. **Enquête** (≥ 400) : au premier signalement, +1 ★ (sans gain de surveillance pour cette étoile). **Contrôles** (≥ 200) : en conduisant (> 6 m/s), une chance par minute (8 %, au plus un contrôle toutes les 30 min) ; une patrouille se cale derrière, 30 s pour s'arrêter (3 s à l'arrêt), puis inspection de 12 s sans s'éloigner de plus de 40 m ; fuite → 2 ★ ; fouille : si le joueur porte de la contrebande (types saisissables des descentes), 40 % de chances qu'elle soit trouvée → 2 ★ (**aucune amende ni saisie** : pas de nouvelle règle économique sans validation). **Interceptions** (≥ 600) : à la sortie normale d'un bien, 35 % (au plus une toutes les 45 min) : des agents attendent devant ; 8 s pour rentrer, sinon 1 ★ ; rentrer à temps les fait attendre jusqu'à 10 min (repris à la prochaine sortie). Pas de contrôle ni d'interception en mission, en prison, recherché ou en défense de planque. Tirages, vitesses, positions et issues décidés par le serveur ; le client met en scène et les agents rejoignent la poursuite. Tout réglable dans Gestion → Surveillance et descentes.

### D-130 — Descente = assaut de la planque à défendre (PRISE, 2026-11-30)
Demande des porteurs : « quand tu fais /descente, les flics arrivent à ta planque, un timer de ~2 min pour la défendre ; si tu as tué tous les mecs ça annule la descente pour le moment ; ils bouclent le quartier ». Réponses des porteurs : **personne en ligne → descente reportée** jusqu'à ce que le propriétaire ou un membre du crew soit connecté ; **2 vagues** (policiers, puis agents d'intervention à 1 min ou dès la 1re vague éliminée) ; tous éliminés → **descente simplement annulée** (pas d'étoiles en plus), nouvelle tentative possible après 1 h ; un policier encore debout à la fin du temps → **saisie** (règles D-129 : contrebande, 30 % max, 48 h). Policiers créés et comptés par le serveur ; IA hostile appliquée par le client propriétaire (même marqueur que les ennemis de mission). Bouclage : voitures en travers des routes autour (~150 m) et herses, posées par un défenseur. Tout réglable dans Gestion → Surveillance et descentes.

### D-127 bis — fw-cdn abandonné (2026-11-30)
Le vidage du plantage du 30/11 désigne le serveur web intégré de FXServer appelant le moteur JavaScript : servir des images (binaire) par `SetHttpHandler` n'est pas fiable. Retour au serveur d'images séparé en développement (lancé avec la base par `tools/demarrer-tout.bat`) ; en production, un vrai CDN (T-16).

### D-128 — Police : 1 ★ sans tir, mort par la police = prison, sobriété réseau (PRISE, 2026-11-30)
Demande des porteurs : « 1 étoile il tire pas mais il t'arrête ; si un policier te tue tu vas en prison et tu perds l'argent configuré dans la Gestion ; une police bien gérée ; plus de spam de requêtes ». Choix : à 1 ★ les agents avancent arme de poing pointée **sans jamais tirer** (plus de taser) jusqu'au contact (arrestation décidée par le serveur) ; tirs à partir de 2 ★. Mort d'un joueur recherché : le serveur note le niveau et si la police l'a tué (tueur = unité de police, ou unité à moins de 60 m) ; à la réapparition, **prison** avec la peine et l'amende de Gestion → Arrestation et prison (niveau au moment de la mort), mission échouée, sans hôpital ni frais médicaux. Hélicoptère avec projecteur à partir de 3 ★ (GAME_DESIGN §6). Réseau : relevé des unités envoyé seulement quand il change (≥ 3 s), signalements de tir / dégâts alignés sur la déduplication serveur (5 s), messages serveur → client (`assign`, `radar`) seulement quand leur contenu change.

### D-127 — Images servies par FXServer (ressource fw-cdn), build unique (PRISE, 2026-11-30)
Demande des porteurs : ne plus avoir à démarrer de serveurs à côté. Le dossier `cdn-mirror/` est servi par la ressource `fw-cdn` via le serveur web intégré de FXServer (`SetHttpHandler`), à `http://<serveur>:30120/fw-cdn/…` (convar `fw_cdn_url`) : lecture à la demande (pas de téléchargement à la connexion), chemins confinés au dossier, types connus uniquement. Le serveur Python (`npm run cdn:serve`) devient facultatif. En production, `fw_cdn_url` doit pointer vers l'adresse publique (ou un vrai CDN, T-16). Build : `npm run build` (ou `tools/build-tout.bat`) reconstruit fw-core, fw-ui, fw-vui et les applis téléphone ; base de données : `tools/db/demarrer-bdd.bat`.

### D-126 — Argent par le téléphone : virements via un compte de transit (PRISE, 2026-11-30)
LB Phone ne fournit que deux opérations séparées (RemoveMoney, AddMoney). Pour qu'aucune appli du téléphone ne puisse créer d'argent : un retrait est débité de la banque vers un compte de transit du registre (`ESCROW / phone_transfer`) et n'est versé que si un ajout du **même montant** pour un **autre** personnage arrive dans les 20 s (sinon remboursement automatique) ; un ajout sans retrait correspondant est refusé. Plafond serveur 50 000 $ par opération (LB Phone : `Config.MaxTransferAmount`). Valet et crypto de LB Phone restent désactivés. Le solde bancaire est poussé en direct dans le portefeuille. L'appli Garage intégrée affiche nos véhicules (lecture seule).

### D-125 — Applications de téléphone (LB Phone) : Braquages, Mécano, contacts (PRISE, 2026-11-28)
Demande des porteurs : téléphone façon Online. Choix : uniquement les exports documentés de LB Phone (AddCustomApp, CreateCustomNumber, AddContact, CreateCall, EndCustomCall, SendNotification, OpenApp), aucun fichier escrow touché. Deux applications (projet `fw-phone-bridge/ui`, une page, l'identifiant LB Phone choisit l'appli) : **Braquages** (état de chaque gros braquage, prochaine étape, cible, GPS vers la planque, appel au cerveau ; lecture seule, tout se lance au tableau) et **Mécano** (véhicules, **livraison près du joueur** payante — point de route proposé par le client, distance revérifiée par le serveur, prix et délai dans Gestion → Atelier et assurance —, localisation d'un véhicule sorti, assurance). Les applications n'appellent fw-core que par une liste blanche de routes. Contacts joignables (numéros personnalisés pris par le script, répliques en sous-titres) : le cerveau, le mécano, l'assurance. LB Phone ne documente pas d'appel entrant venant d'un PNJ : les contacts envoient des notifications avec un bouton « Rappeler ».

### D-124 — Grands braquages v2 : planification, approches, butin, parts (PRISE, 2026-11-27 ; montants À VALIDER)
Demande des porteurs : « les GROS braquages comme celui du casino / Cayo Perico avec les missions de préparation… c'est le cœur de notre serveur ». Choix (mécaniques reprises du genre, contenu original : noms, histoires et personnages propres au serveur ; lieux et intérieurs du jeu) : mise en place payante (puits), **repérage** qui révèle une cible principale tirée au sort côté serveur (pondérée), **préparations obligatoires** (communes ou propres à une approche) et **facultatives** à bonus (moins d'ennemis, temps en plus, moins d'étoiles, butin en plus, gilet), **trois approches** (discrète, ruse, force) avec chacune sa finale, **butin secondaire** ramassé en sacs (capacité par joueur), **parts** fixées par le meneur (multiples de 5, total 100 %, minimum du meneur), frais d'organisation, **défi élite** (prime si la finale est bouclée à temps), écran de résultats. Moteur de missions étendu : étapes `vehicle` (véhicule créé par le serveur, livraison constatée par le serveur), `loot`, `escape` (hors zone et sans étoile, constaté par le serveur), action d'`interact` (piratage, perçage, photo, pose, discussion), téléportation serveur en fin d'étape (intérieurs du casino de bob74_ipl, île). Mini-jeux côté client : résultat indicatif (un échec déclenche 2 étoiles pour le joueur), le serveur ne contrôle que position et durée. Paiement de la finale par le serveur (registre, clé par run et bénéficiaire). **À valider par les porteurs** (règles économiques) : valeurs des cibles (420 k–800 k $), butin secondaire (25–30 k $ la prise), coûts de mise en place (50 k / 75 k $), frais 10 %, primes élite.

### D-123 — Concession Vision, banque du crew au HUD, notifications « personnage » et panneau de mission (PRISE, 2026-11-27)
Demande des porteurs : « reprends la concession exactement comme Vision », « l'argent du compte crew en HUD », « toutes les notifications des missions illégales avec celles de Vision (personnage qui te dit quoi faire) », temps restant dans « l'UI d'information en bas à droite », réduite / affichée avec I. Choix : concession = catalogue NewGrandMenu de Vision en mode `cardealer` (déjà porté), logique reprise de `003_concess.lua` (aperçu local, caméra, rotation, zoom, essai chronométré, achat → véhicule livré devant la concession) ; achat validé par fw-core (prix catalogue, distance, registre), essai refusé recherché ou en mission. Banque du crew au HUD seulement avec la permission `bank.view` du grade ; poussée à chaque écriture du registre sur le compte du crew (événement `ledger:posted` enrichi des comptes). Notifications des missions, braquages et gros braquages : preset `ILLEGAL` de Vision (portrait = texture du jeu `CHAR_*` via nui-img, nom du contact, étiquette, message) ; contact et répliques configurables par mission (Gestion → Missions). Panneau = `interimInfo` de Vision + temps restant, ennemis restants, touche I (remappable).

### D-122 — Atelier, état persistant et assurance des véhicules ; labos de drogue confiés à un associé (PRISE, 2026-11-27)
Demande des porteurs : « continue le dev, juste fais pas les labos de drogue, c'est mon associé qui va le faire ». Les labos (production, approvisionnement, vente) sont **hors de notre périmètre** jusqu'à nouvel ordre ; les biens « labo » existants restent achetables. Choix pour la suite : véhicules « à la GTA Online ». L'état d'un véhicule (pièces, couleurs, vitres, santé) est stocké dans `vehicles.props` et **décidé par le serveur** : l'atelier calcule le devis à partir de l'état enregistré (seules les différences sont payées, remettre d'origine est gratuit), débite la banque du joueur via le registre (clé d'idempotence), enregistre puis publie l'état sur l'entité (`fw:vehprops`) ; le client propriétaire réseau ne fait que l'appliquer. Santé relevée par le serveur (OneSync) au rangement et pour le prix de réparation. Destruction détectée par le serveur (moteur ≤ −3 900 ou réservoir ≤ −999) → statut `destroyed` ; l'assurance (franchise % du prix, bornée) remet le véhicule au garage, réparé, pièces conservées. Paiement toujours sur la banque personnelle, même pour un véhicule du crew (v0).

### D-121 — Missions lancées depuis l'intérieur des biens, étapes à PNJ hostiles (PRISE, 2026-11-27)
Demande des porteurs : lancer des missions « depuis l'appartement, le bunker ou la salle de jeu comme dans le Online, mais à l'intérieur », avec des PNJ hostiles. Choix : champ `board` par mission (`contact` par défaut, `apartment` = appartements / maisons / planques, `bunker`, `arcade` = nouveau type de bien « salle d'arcade ») ; une mission d'ordinateur n'apparaît jamais chez un contact (`BOARD_ONLY`) ; lancement par RPC `board.launch`, le serveur vérifie que le joueur est dans un bien du bon type, fait sortir les occupants puis démarre la mission. Nouvelle étape `eliminate` : PNJ créés **par le serveur** (OneSync, entités orphelines) quand un participant approche (160 m), nombre plafonné à 12 par étape, étape validée par le serveur quand tous sont morts (jamais sur déclaration client) ; le client propriétaire réseau applique seulement l'IA de combat. PNJ nettoyés à la fin de la mission. Police toujours pilotée par le directeur (étoiles de l'étape).

### D-120 — Propriétés « à la GTA Online » et gros braquages ; entreprises reportées (PRISE, 2026-11-26)
Demande des porteurs : « pas besoin d'entreprise maintenant », faire l'achat de maisons, planques, bunkers, labos « comme le Online de GTA » et configurer de grosses missions préparatoires et de gros braquages. Choix : chacun achète **son exemplaire** d'un bien (plusieurs propriétaires possibles pour un même lieu, intérieur instancié par bien possédé) — nouvelle table `owned_properties`, la table `properties` de 0001 (propriétaire unique) n'est pas utilisée ; achat personnel (banque) ou crew (banque du crew, permission property.buy, plafonds) ; revente à 50 % par défaut, coffre vide exigé. Les gros braquages réutilisent le moteur de missions (option « braquage uniquement ») : préparations puis finale lancées depuis le tableau d'une **planque** possédée, progression par meneur, recharge après la finale. Les labos sont des biens sans production pour l'instant (la production reviendra avec les entreprises). **Conséquence sur M1** : les critères 9 à 11 (entreprise, approvisionnement, production) sont reportés ; à remplacer par « acheter une planque et réussir un braquage complet » si les porteurs le confirment.

### D-119 — Crew F1, menu contextuel ALT, commandes staff, faim / soif (PRISE, 2026-11-26)
Demande des porteurs (« menu sur 1 », « context menu sur ALT », commandes staff comme Vision). Choix : radial crew sur **F1** (la touche 1 est le raccourci d'arme 1 ; Vision utilise F1 / F2), remappable dans les touches FiveM ; ALT maintenu pour le menu contextuel ; commandes staff exécutées côté serveur avec la permission du grade (jamais décidée par le client) ; faim / soif activées par défaut (désactivables dans la Gestion), dégâts à 0 % réglables. Nouvelles permissions staff : players.message, players.slay, players.offline, players.inventory, vehicles.spawn, vehicles.delete, vehicles.give, world.control, tools.godmode, tools.invisible, tools.blips, gestion.world, gestion.crews.

### D-118 — Inventaire, vêtements et banque repris de Vision (PRISE, 2026-11-26)
Demande des porteurs : reprendre l'inventaire de Vision, la notification d'arme, désactiver la roulette d'armes, la configuration des items dans la Gestion, les vêtements en item, les magasins de vêtements et la banque. Adaptations : inventaire stocké en JSON versionné par propriétaire (`inventories`, prêt pour véhicule / crew / coffre), modifié uniquement par fw-core ; armes et munitions décidées par le serveur ; vêtements = items dont la méta porte les pièces exactes, l'apparence persistée est la seule vérité ; virement par IBAN fictif dérivé de l'identifiant du personnage (aucune donnée stockée). Non repris : coffres, accessoires d'armes, santé détaillée, échange, casiers de job, panier Binco, magasins barbier / tatouage / bijoux.
