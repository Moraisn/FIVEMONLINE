# PROGRESS — Reprise du développement

## 2026-12-01 (session 30) — Paliers de surveillance actifs (D-131)
- **Contrôles** (surveillance ≥ 200, joueur ou crew) : en conduisant, une patrouille peut te faire signe (sirène derrière toi) : 30 s pour te garer, puis un agent vient à la portière (12 s). Fuite → 2 ★. Fouille : contrebande portée trouvée (40 %) → 2 ★, sinon « rien à signaler ».
- **Enquête** (≥ 400) : la première étoile arrive à 2 ★ (message « Tu es fiché »).
- **Interceptions** (≥ 600) : en sortant de ta propriété, des agents peuvent t'attendre devant (35 %) : 8 s pour rentrer, sinon 1 ★ et ils te prennent en chasse ; rentrer les fait patienter jusqu'à 10 min.
- Tout décidé par le serveur ; réglages dans Gestion → Surveillance et descentes. Tests 113/113, typecheck et build fw-core OK, Lua OK. **Non testé en jeu.**
- Tester vite : `/surveillance me 650` puis conduire / sortir de sa propriété (monter les chances dans la Gestion pour ne pas attendre).

## 2026-11-30 (session 29) — Descente = assaut à défendre (D-130) ; crashs
- **/descente** (et les descentes automatiques) : les policiers arrivent à la planque (1re vague, puis renforts d'intervention), voitures de police autour, **quartier bouclé** (voitures en travers des routes à ~150 m + herses), zone rouge et itinéraire sur la carte, blips rouges sur les policiers, panneau en bas à droite avec le **temps restant** (2 min) et les **policiers restants**. Tous éliminés → **descente annulée** (pas avant 1 h) ; un policier debout à la fin → saisie (contrebande, 30 % max). Occupants sortis au début de l'assaut. Personne du propriétaire / crew connecté → **reportée** jusqu'à sa connexion. F10 et `/descente` indiquent « lancée / reportée / déjà en cours ».
- Domaine `assaultStep` (1 test), Gestion : durée, renforts, effectifs, précision, délai après un assaut repoussé, bouclage. Tests 111/111, build complet OK, Lua OK. **Non testé en jeu.**
- **Crashs FXServer** (23:35, 23:38, 23:46) : même signature, et les trois sessions chargeaient encore fw-cdn ; le redémarrage de 23:46 est le premier sans fw-cdn.

## 2026-11-30 — Cause du crash FXServer : fw-cdn ; retour au serveur d'images séparé
- Vidage analysé (`minidump`, installé avec l'accord des porteurs) : violation d'accès à l'adresse 0, dans le thread du **serveur web intégré** (`net-tcp-server`, `citizen-server-impl`) qui appelle le **moteur JavaScript** (`libnode22`) — « mono » n'est que le module qui affiche le rapport. C'est le chemin de `fw-cdn` (`SetHttpHandler`) qui renvoyait des images (binaire) : très probable cause du plantage.
- `fw-cdn` désactivé (`server.cfg`), images de nouveau servies par le serveur local (`fw_cdn_url` = `http://127.0.0.1:4180/`). Nouveau lanceur **`tools/demarrer-tout.bat`** : base de données + serveur d'images en un double clic (deux fenêtres à laisser ouvertes).

## 2026-11-30 — Correctif : dates lues en base (oxmysql) ; crash serveur
- **Retour serveur** : `UPDATE crew_activity_periods … Truncated incorrect datetime value: '1796074459176'` au démarrage. Cause : dans FiveM, **oxmysql renvoie les DATETIME en nombre (ms)** (les outils hors jeu, via mysql2, reçoivent des Date) ; plusieurs services supposaient du texte. Conséquences corrigées : fin des périodes d'activité après un crash (erreur au démarrage), **surveillance** (date `NaN` → c'était la cause des écritures `NaN`), **recharges** des gros braquages, des missions et des ordinateurs (calculées `NaN` → jamais appliquées), dates des logs / banque / fiches joueurs. Nouveaux utilitaires `toMs` / `toIso` (`core/db.ts`) utilisés partout.
- **Crash FXServer** (SIGSEGV « mono », 30/11 23:35) : unique, quelques secondes après le démarrage de fw-core, aucun joueur connecté ; txAdmin a relancé le serveur. Vidage mémoire dans `fxserver/crashes/` ; lecture non faite (outil d'analyse non installé). Cause non déterminée : à surveiller.
- Build fw-core OK, tests 110/110. **À revérifier en jeu.**

## 2026-11-30 — Numéros de propriété (F10, /descente, joueur)
- `/descente <numéro>` utilise le **numéro de la propriété du joueur** (identifiant du bien possédé, pas celui du catalogue) ; message d'aide explicite si le numéro n'existe pas.
- F10 → Joueurs → (joueur) → **Propriétés du joueur** (aussi pour les personnages hors ligne) : « n° X · nom », type, personnelle / crew, surveillance ; avec la permission `tools.heistbypass`, **Descente** (confirmation « OUI ») ; GPS vers la propriété. Routes `staff.propertiesOf`, `staff.raid`.
- Le joueur voit « Propriété n° X » devant la porte de sa propriété, à la porte intérieure et dans le panneau intérieur.
- Build complet OK, tests 110/110, Lua OK. **Non testé en jeu.**

## 2026-11-30 — « Plus aucun braquage dispo » : diagnostic et correctifs
- Logs + base : la Route 68 a été **terminée en entier** (repérage → finale discrète) → remise à zéro + **recharge 2 h** (normal). Grand Chelem et Hawick demandent 2 joueurs ; le mode `/braquagesolo` était perdu à chaque redémarrage du serveur → seul, ils redevenaient indisponibles.
- `/braquagesolo` désormais **mémorisé par compte** (stockage clé-valeur du serveur : survit aux reconnexions et redémarrages ; la commande l'active / le désactive).
- Surveillance : 3 écritures refusées (`NaN`) pendant une fusillade de mission → valeurs invalides rejetées et journalisées en détail, demi-vie protégée. Cause exacte non identifiée (à surveiller dans les logs : `invalid heat`).
- **fw-cdn ne démarrait pas** (« Access to this API has been restricted ») : FXServer interdit la lecture hors du dossier de la ressource → les images sont lues via `fw-cdn/files`, jonction Windows vers `cdn-mirror` (créée ; `tools/cdn/lier-cdn.bat` pour un autre PC). Simulation Node OK. **À revérifier en jeu.**

## État au 2026-11-30 (session 28 — barrages, surveillance, descentes, D-129)
- **Barrages routiers** (3 ★ et plus) : en fuite en voiture, la police place un barrage ~200 m devant vous — deux voitures en travers, agents à pied (qui tirent à partir de 2 ★), **herse** qui crève les pneus. Un barrage toutes les 45 s au plus.
- **Surveillance policière** (0–1000, joueur et crew, baisse de moitié en 72 h) : étoiles reçues, policier tué, arrestation, braquage de magasin, gros braquages (une part va au crew). Visible dans l'appli téléphone Braquages.
- **Descentes** : au-dessus du palier (800 par défaut), vos biens peuvent être perquisitionnés : **contrebande seulement**, **30 % maximum** de chaque objet, **une fois par 48 h au plus** par bien ; occupants expulsés avec 2 ★ ; notification de « l'indic » (écran et téléphone) ; surveillance réduite ensuite.
- Gestion → **Surveillance et descentes** (page 22, permission `gestion.surveillance`). Commandes staff de test : `/surveillance <id|me> [valeur]`, `/descente <id du bien>`.
- Domaine `police/raid.ts` (2 tests), service `surveillance.ts`, migration 0012 (`police_raids`) appliquée. Tests 110/110, build complet OK, Lua OK, carte « Surveillance » vérifiée dans l'aperçu (taille téléphone). **Rien testé en jeu** (K-058).

## État au 2026-11-30 (session 27 — police, D-128)
- **Cause de l'expulsion confirmée** par `txData/default/logs/fxserver.log` : 50 × `invalid:police.units:netIds[0]` (corrigé juste avant).
- **1 ★** : les agents sortent l'arme de poing et vous tiennent en joue **sans tirer** (plus de taser) ; restez immobile / levez les mains → arrestation. Ils tirent à partir de 2 ★.
- **Tué par la police** pendant une recherche → à la réapparition, **prison** directement (peine et amende de Gestion → Arrestation et prison selon les étoiles au moment de la mort), mission échouée, pas d'hôpital ni de frais médicaux ; message « Neutralisé par la police ».
- **Hélicoptère** avec projecteur à partir de 3 ★ (prévu au cahier des charges, jamais codé).
- **Moins de réseau** : relevé des unités seulement quand il change, signalements de tir/dégâts toutes les 5 s au plus (= déduplication serveur), messages serveur → client seulement quand leur contenu change.
- **Config Gros braquages** : la version stockée (ancien format, 2 braquages remplacés, ignorée par le serveur) remplacée par les 4 braquages actuels (version 3) ; l'ancienne reste dans l'historique.
- Tests 108/108, build fw-core OK, Lua OK. **Rien testé en jeu** (K-057).

## 2026-11-30 — Correctif : expulsion « Trop de requêtes invalides » en mission
- **Retour en jeu** : expulsé en pleine mission. Cause la plus probable : `fw-police/client/units.lua` signalait toutes les 2 s les unités de police autour du joueur recherché, avec l'identifiant réseau 0 pour une unité pas encore partagée → rapport entier refusé (schéma `netIds` ≥ 1) → violation → expulsion au bout de 50 (compteur jamais remis à zéro).
- Corrigé : seuls les identifiants réseau valides sont envoyés (60 max) ; violations comptées sur 1 min glissante (40 → expulsion, un client malveillant en envoie bien plus) ; la **première** violation de chaque route par joueur est écrite dans le journal (`rpc.violation`, Gestion → Logs) pour diagnostiquer directement. **À revérifier en jeu** (mission avec étoiles).

## 2026-11-30 — Correctif : applis téléphone avec de fausses infos
- **Retour en jeu** : les applis s'ouvraient mais affichaient les données d'aperçu (faux véhicules, faux crew). Cause probable : la détection « dans le téléphone » reposait sur les globals de LB Phone, absents au moment du chargement. Désormais : détection par l'adresse de la page (servie par FiveM), appels NUI standard vers fw-phone-bridge si `fetchNui` n'est pas encore là, données d'aperçu **jamais** utilisées en jeu ; une page par appli (`heists.html`, `mechanic.html`, `crew.html`) au lieu de dépendre de `appIdentifier`. Rebuild fait. **À revérifier en jeu.**

## 2026-11-30 — Outils : base, build, images
- `tools/db/demarrer-bdd.bat` : démarre la base du jeu (MariaDB, port 3307 — distincte du MySQL de XAMPP, port 3306).
- `npm run build` / `tools/build-tout.bat` : reconstruit fw-core, fw-ui, fw-vui et les applis téléphone (exécuté : OK).
- Ressource **fw-cdn** : les images des écrans sont servies par FXServer lui-même (`fw_cdn_url` → `http://127.0.0.1:30120/fw-cdn/`), plus de serveur Python à lancer. Simulation Node OK (images servies, `..` refusé). **Non vérifié en jeu** (K-056).

## État au 2026-11-30 (session 26 — téléphone, suite, D-126)
- **Portefeuille** du téléphone : solde bancaire réel, mis à jour en direct ; **virements entre joueurs** (portefeuille, envoi d'argent par message) passés par le registre via un compte de transit — impossible de créer de l'argent par le téléphone (retrait sans destinataire remboursé sous 20 s, ajout sans retrait refusé).
- **Garage** (appli intégrée d'LB Phone) : nos véhicules personnels et du crew, avec leur état (lecture seule ; livraison par l'appli Mécano).
- Nouvelle appli **Crew** : niveau et progression du crew, membres (en ligne d'abord, grade), banque du crew avec dépôt / retrait selon le grade (route `crew.phone`).
- fw-core : `services/phone.ts` (événement local `fw:phone:op`, jamais réseau). Pont Lua réécrit (attente du résultat au lieu d'exports asynchrones, ce qui corrige aussi le solde affiché).
- Tests 108/108, builds OK, Lua OK, appli Crew vérifiée dans l'aperçu (taille téléphone). **Rien testé en jeu** (K-054, K-055).

## État au 2026-11-28 (session 25 — téléphone, D-125)
- **Applis LB Phone** (installées par défaut) : **Braquages** (état de chaque gros braquage, préparations cochées, cible, prochaine étape, GPS vers la planque, appeler le cerveau) et **Mécano** (vos véhicules et ceux du crew, **livraison près de vous** — 500 $, 60 s entre deux, réglable dans Gestion → Atelier et assurance —, « Où ? » pour un véhicule sorti, onglet Assurance). Style application native, thème du téléphone.
- **Contacts** ajoutés au téléphone : Le cerveau, Mécano, Assurance — on les appelle, ils décrochent et parlent en sous-titres (le cerveau donne la prochaine étape de votre braquage en cours ; le mécano / l'assurance ouvrent l'appli). Notifications du téléphone à chaque étape de braquage, avec bouton « Rappeler ».
- Serveur : routes `vehicle.deliver`, `vehicle.locate`, `heist.phone`. fw-phone-bridge 0.1.0 (`ui/`, `npm --prefix … run build`).
- Tests 108/108, builds fw-core / applis OK, Lua OK, applis vérifiées dans l'aperçu navigateur (taille téléphone). **Rien testé en jeu** (K-054).

## 2026-11-27 — Tableau de braquage interactif, mode test staff
- **Tableau interactif** (planque) façon Online : tableau en liège encadré, onglets cartonnés par braquage, polaroïds punaisés avec **photo satellite du lieu** de chaque mission (tuiles de la carte), ficelles rouges repérage → préparations → finale, tampons « TERMINÉ », bandes « VERROUILLÉ », approche entourée au marqueur, post-it (cible, parts, avantages), enveloppe « dossier confidentiel » pour la mise en place, **dossier papier** au clic (photo, briefing, objectifs, durée, ennemis, bonus, lancement). Navigation souris (survol, léger effet 3D) ou clavier (flèches, Entrée, Tab, Échap), sons. Polices manuscrites locales (@fontsource Permanent Marker, Caveat).
- **Mode test staff** : `/braquagesolo` (permission `tools.heistbypass`, incluse dans le grade fondateur ACE) → pour ce joueur, joueurs minimum, niveau requis et recharge ignorés (préparations toujours exigées) ; tampon « MODE TEST » sur le tableau ; actions auditées.
- Builds fw-core / fw-ui OK, tests 108/108, tableau et dossier vérifiés dans l'aperçu navigateur. **Non testé en jeu.**

## 2026-11-27 — Braquages D-120 refaits, XP de test
- **Retour en jeu** : les braquages de Paleto et de Vinewood avaient des points faux et un « vol du fourgon » sans véhicule. Remplacés par **Le casse de la Route 68** (Fleeca de Harmony, jouable seul, 2 approches, fourgon blindé réellement créé et à livrer) et **Le grand coffre de Hawick** (Fleeca de Hawick, 2 joueurs, 2 approches). Points intérieurs (porte du coffre, boîtier, chariots) repris de Vision (`shared/fleeca.lua`), points de véhicules et de chute repris des go-fast et garages de Vision ; véhicules des grands braquages recalés sur ces mêmes points. `npm run seed:heists` (remplace les missions des braquages, retire les 8 anciennes) → module Missions version 6. Ancien `tools/import/seed-heists.ts` supprimé.
- **Test** : personnage 1 (Moraisn Goat) passé niveau 100, crew 1 niveau 50 (écriture directe en base de dev, sans prime de niveau).
- Tests 108/108. **Non testé en jeu.**

## État au 2026-11-27 (session 24 — grands braquages v2, D-124)
- **Salle de planification** (tableau de la planque, refait) : liste des braquages avec statut, mise en place payante, repérage, choix de l'approche (Discrète / Ruse / Force), préparations obligatoires et facultatives (bonus affichés), parts de l'équipe (+/− 5 %, minimum du meneur), estimation des gains, défi élite, lancement de la finale.
- **Deux grands braquages complets** (`npm run seed:bigheists`, exécuté → 26 missions, module Missions version 5) :
  - **Opération Grand Chelem** (casino de Vinewood) : repérage en client (photos, intérieur du casino), 5 préparations obligatoires (cartes d'accès, véhicules de fuite ; perceuse à plasma / uniformes / armement selon l'approche), 4 facultatives (brouilleur −35 % d'ennemis, réseau électrique +8 min, pot-de-vin −1 ★, sacs +25 % de butin), 3 finales dans les intérieurs du casino (quai de chargement, hall, chambre forte) avec piratage, perçage, gardes, sacs à remplir, alarme et fuite. Cibles : liquide, or, art, diamants.
  - **Opération Marée Noire** (île de Cayo Perico) : repérage sur l'île (traversée, photos du domaine, retour par l'aérodrome), 5 obligatoires (codes de navigation, coupe-boulons ; plongée / tenues de la milice / blindé), 4 facultatives (radios −40 % d'ennemis, pilote +10 min, sacs +30 %, gilets), 3 finales (plage nord de nuit, quai principal avec la livraison, assaut de l'aérodrome). Cibles : dossiers, bons, collier, statue.
  - Les 2 braquages de D-120 (Paleto, Vinewood) sont convertis au nouveau format.
- **Moteur de missions** : véhicules à voler et livrer (créés et suivis par le serveur), butin en sacs (prises par joueur, valeur par prise), fuite (semer la police et quitter la zone), actions (piratage, perçage, photo, pose de charge, discussion) avec animations, **mini-jeux** de piratage et de perçage, téléportation de l'équipe (entrée dans le casino, traversée vers l'île), île chargée à l'approche (reprise de Vision), bonus des préparations appliqués à la finale.
- **Fin de braquage** : écran de résultats (cible, butin secondaire, frais, défi élite, part et gain de chacun) ; notification « Repérage terminé, la cible est… ».
- Migration 0011 (`heist_progress.setup`) appliquée. Tests 108/108 (nouveaux : planification, parts, véhicule, butin, fuite), builds fw-core / fw-ui OK, Lua OK ; tableau, résultats et mini-jeu vérifiés dans l'aperçu navigateur. **Rien testé en jeu** (K-053). **Montants à valider** (D-124).

## État au 2026-11-27 (session 23 — concession Vision, banque du crew au HUD, notifications et panneau de mission, D-123)
- **Concession reprise de Vision** : point « Catalogue » à Premium Deluxe (blip), catalogue NewGrandMenu « CONCESSIONNAIRE » (catégories Vision : Compact, Sedans, Coupe, Sport, Sport-Classic, Super, Muscles, SUV, Tout-Terrain, Moto, Van ; grille avec images, statistiques, prix), véhicule exposé dans la salle, caméra cadrée, rotation à la souris, zoom molette, **Essayer** (2 min, E pour arrêter, retour au catalogue) et **Acheter** (banque) → véhicule livré devant la concession, joueur au volant. Catalogue par défaut : 43 véhicules ; images rapatriées (`npm run cdn:vehicles`). Plus de menu VUI pour les véhicules.
- **HUD** : ligne « Crew » sous la banque (solde de la banque du crew si le grade a « voir la banque »), mise à jour en direct à chaque mouvement, variation animée.
- **Missions illégales** : notifications « personnage » de Vision (portrait, nom du contact, étiquette colorée, message) pour le briefing, chaque étape (réplique du contact), la réussite (gains) et l'échec ; braquages de magasins et gros braquages aussi. Contact (nom, portrait) et réplique par étape réglables dans Gestion → Missions ; les 7 missions d'ordinateur complétées (`npm run seed:boards`, module Missions version 4).
- **Panneau d'information en bas à droite** (repris de Vision) : étapes en icônes, étape courante, objectif, ennemis restants, **temps restant** (chrono + barre, rouge sous 1 min) ; **I** réduit / affiche. Remplace le texte en bas de l'écran.
- Tests 105/105, builds fw-core / fw-ui OK, Lua OK ; catalogue, notification, HUD et panneau vérifiés dans l'aperçu navigateur. **Rien testé en jeu** (K-052).

## État au 2026-11-27 (session 22 — atelier, état des véhicules, assurance, D-122)
- **Labos de drogue : confiés à l'associé des porteurs**, on n'y touche pas (D-122).
- **Atelier « Los Santos Customs »** (5 ateliers : Burton, aéroport, La Mesa, route 68, Paleto) : entrer au volant de son véhicule (ou d'un véhicule du crew) → panneau latéral sur la vue 3D, caméra orbitale, aperçu en direct. Performances (moteur, freins, transmission, suspension, blindage, turbo), carrosserie (aileron, pare-chocs, bas de caisse, échappement, calandre, capot, ailes, toit, klaxon), jantes, peinture (principale, secondaire, nacré, jantes), xénon, vitres teintées, réparation au prix des dégâts. Le serveur fait le devis (différences seulement) et débite la banque.
- **État persistant** : pièces, couleurs, vitres et dégâts conservés au garage et réappliqués à la sortie.
- **Assurance** : véhicule détruit (détecté par le serveur) → « Détruit » au garage ; franchise (5 % du prix, entre 1 000 et 25 000 $) → remis au garage réparé. Aussi à distance : `/assurance`.
- **Garage** : nouvel écran (plus de menu VUI) avec statut, plaque, modifications, sortie, assurance.
- Gestion → **Atelier et assurance** (page 21) : ateliers, tous les tarifs, franchise.
- Domaine `vehicles/customs.ts` (3 tests). Tests 104/104, builds fw-core / fw-ui OK, Lua OK, écrans vérifiés dans l'aperçu navigateur. **Rien testé en jeu** (K-051).

## État au 2026-11-27 (session 21 — missions depuis les biens, PNJ hostiles, D-121)
- **Ordinateurs de missions** : dans un appartement / maison / planque (« Ordinateur »), un bunker (« Ordinateur ») ou une **salle d'arcade** (« Borne d'arcade », nouveau type de bien : La Mesa 845 000 $, Paleto 720 000 $), le panneau intérieur ouvre un écran de missions (récompense, joueurs max., durée, recharge, ennemis, étoiles, étapes) ; « Lancer » fait sortir le groupe et démarre la mission. Ces missions ne sont plus proposées chez les contacts.
- **PNJ hostiles** : nouvelle étape « Éliminer » (nombre, modèle, arme, blindage, précision réglables dans Gestion → Missions) ; PNJ créés par le serveur à l'approche, blips rouges et compteur « Ennemis restants » côté client, étape validée par le serveur quand tous sont morts.
- **7 missions préconfigurées** (`npm run seed:boards`, exécuté → module Missions version 3) : appartement « Dette impayée », « Planque des Vagos », « Témoin gênant » ; bunker « Convoi de mercenaires », « Entrepôt des Lost » ; arcade « Le collectionneur », « Contrat : l'informateur ».
- Tests 101/101, builds fw-core / fw-ui OK, Lua analysé OK. **Rien testé en jeu** (K-050). Redémarrer le serveur pour charger la configuration.

## 2026-11-27 — Correctif crash « Pool Full 256 » (K-049)
- Cause : position du personnage enregistrée hors de la carte (y = −27 648) → spawn en NaN → débordement d'un pool interne. Bornes de la carte (`packages/domain/src/util/world.ts`, 1 test) appliquées au relevé et au chargement ; donnée réparée. server.cfg : noms de pools corrigés (espaces), doublon retiré. Tests 100/100. À confirmer en jeu.

## Diagnostic au 2026-11-27 — Connexion FiveM
- **État actuel** : l'essai d'augmentation des pools n'a pas corrigé le crash, confirmé par le joueur et `CitizenFX_log_2026-11-26T234602.log` (pool inconnu 256, environ deux secondes après initialisation des scripts). Aucun rejet des valeurs visible dans les logs, application effective non confirmée. `bob74_ipl` de nouveau désactivé temporairement (`stop` après les `ensure`) pour isoler le chargement des intérieurs ; augmentations conservées pour ne changer qu'un facteur. Redémarrage serveur + client et essai en jeu requis. Certains intérieurs pourront manquer. Le pool exact et la cause restent inconnus.
- Logs client lus : deux crashs `<<unknown pool>> Pool Full, Size == 256`, puis une connexion sans erreur Lua visible ; capture bloquée sur `fw-loadscreen` à 100 % / « Bienvenue ».
- Correctif écrit : suppression de `loadscreen_manual_shutdown` pour laisser `ShutdownLoadingScreen()` fermer automatiquement le NUI. **Non validé en jeu** ; reconnexion nécessaire pour vérifier.
- Crash pool 256 toujours à identifier. oxmysql a chargé les 1 145 items malgré son avertissement de volume.
- Archive `CfxCrashDump_2026_11_26_23_39_03.zip` analysée : `pool_error = <<unknown pool>> (256)`, signature `lithium-alaska-skylark`, exécutable b3889. Le NUI est fermé avant ce nouveau crash ; aucune erreur Lua ne précède celui-ci. La pile brute du minidump contient notamment `gta-streaming-five.dll` ; sans symboles, elle ne permet pas de nommer le pool.
- **Essai d'isolement préparé, non validé en jeu** : `ensure bob74_ipl` commenté dans `server.cfg`, suivi de `stop bob74_ipl` pour garantir l'arrêt même si `[mapping]` le démarre. Ce pack active de nombreux intérieurs ; le pool des pièces d'intérieurs a une limite de 256 selon les développeurs Cfx (https://github.com/citizenfx/fivem/issues/3569). Hypothèse, pas cause confirmée. Redémarrer le serveur et FiveM pour comparer ; pour rétablir le pack après diagnostic, réactiver `ensure bob74_ipl` et retirer `stop bob74_ipl`. Certains intérieurs de propriétés manqueront pendant l'essai.

## État au 2026-11-26 (session 20 — agence immobilière, personnalisation, police à 2 ★)
- **Agence immobilière** (nouvel écran, design « Nocturne », plus de menus VUI orange) : carte satellite GTA (Leaflet, 1 360 tuiles rapatriées sur notre CDN : `npm run cdn:map`), filtres par type, liste, fiche (prix, coffre, niveau requis, crew), **personnalisation** (style d'intérieur avec supplément et intérieur GTA différent, améliorations du coffre), total, achat perso / crew, **modification** d'un bien possédé (on ne paie que le nouveau), revente (double confirmation), GPS, « Entrer » quand on ouvre l'agence depuis la porte. Achat à distance : `/immobilier` (touche configurable).
- **Panneau intérieur** (sortir, coffre, tableau, personnaliser) et **tableau des braquages** (onglets, cartes de préparation, finale verrouillée, recharge, niveau, joueurs) refaits au même style.
- Serveur : `property.agency`, `property.customize`, achat avec `custom` ; migration 0010 (`owned_properties.customization`) ; intérieur et capacité du coffre selon la personnalisation. Gestion → Propriétés : styles et améliorations par bien.
- **Police** : à 1 ★ les agents approchent arme pointée sans tirer (arrestation) ; à partir de 2 ★ ils ouvrent le feu, à pied, et le passager tire pendant les poursuites.
- Tests 99/99, builds OK ; écrans vérifiés dans l'aperçu navigateur (données d'aperçu). **Rien testé en jeu.**

## État au 2026-11-26 (session 19 — progression, correctif création de crew)
- **Progression** : XP gagnée par chaque participant à la réussite d'une mission (100 + 10 par 1 000 $ de récompense), bonus préparation de braquage (+250) et finale (+1 500), braquage de magasin terminé (+120) ; 50 % reversés au crew. Courbes réglables (joueur 1 000 XP ×1,2 par niveau, max 100 ; crew 5 000 XP ×1,3, max 50). Montée de niveau : notification ; crew : prime à la banque du crew (10 000 $ × niveau, idempotente) + écran de montée de niveau de Vision pour les membres en ligne.
- **Niveaux requis** : bunkers et labos niveau 10 ; « Casse du dépôt de Paleto » niveau 5, « Grand coffre » niveau 12 (meneur). Gestion → **Progression** (page 20) ; champ « niveau requis » dans Propriétés et Gros braquages. Niveau du joueur affiché dans le radial F1.
- **Correctif (retour en jeu)** : créer un crew échouait (INVALID_PAYLOAD) quand le « Label » dépassait 5 caractères. Désormais « Label » = nom affiché du crew (sinon « Nom »), tag déduit du « Nom » (Momo → MOMO). Messages d'erreur explicites.
- Domaine `character/progression.ts` (2 tests). Tests 98/98, builds OK. Progression non testée en jeu.

## État au 2026-11-26 (session 18 — propriétés et gros braquages, D-120)
- **Propriétés** (modèle GTA Online) : 11 biens préconfigurés (2 appartements, 2 maisons, 2 planques, 2 bunkers, 3 labos) avec intérieurs GTA (bob74_ipl) ; panneau à la porte (blip + marqueur) → menu : acheter (banque perso ou crew), entrer, revendre. Intérieur instancié par bien possédé, menu à la porte intérieure : sortir, **coffre** (inventaire Vision, poids par bien), **tableau des braquages** (planques). Déconnexion à l'intérieur → reprise devant la porte ; mort / arrestation à l'intérieur → sortie de l'instance.
- **Gros braquages** : « Le casse du dépôt de Paleto » (3 préparations + finale 120 000 $, 2 joueurs min.) et « Le grand coffre de Vinewood » (3 préparations + finale 300 000 $, 3 joueurs min.) ; missions ajoutées au module Missions (`npm run seed:heists`, exécuté), invisibles chez les contacts ; le groupe présent dans la planque ressort et la mission démarre ; préparation cochée à la réussite, finale → remise à zéro + recharge (2 h / 4 h).
- Gestion → **Propriétés** (page 18) et **Gros braquages** (page 19) ; option « braquage uniquement » dans Missions. Migration 0009 appliquée.
- Domaines `properties/properties.ts` et `missions/heists.ts` (2 tests). Tests 96/96, builds OK. **Rien testé en jeu** ; positions extérieures approximatives (K-046).
- Entreprises reportées (D-120). Reste : progression, garages de propriété, production des labos, puis la checklist en jeu.

## État au 2026-11-26 (session 17 — arrestation et prison, D-013)
- **Arrestation par la police PNJ** (constat serveur chaque seconde) : agent à pied à ≤ 2,5 m d'un suspect immobile pendant 4 s, ou véhicule arrêté avec un agent à ≤ 7 m pendant 6 s, ou **reddition** (X, mains levées) avec un agent à ≤ 25 m pendant 3 s. Conséquences : amende (1 000 $ / ★, liquide puis banque, registre), recherche effacée, mission en cours échouée (marchandise saisie), arme rangée, transfert en cour de Bolingbroke.
- **Peine** : 3 min (1 ★) à 12 min (5 ★), décomptée seulement en ligne, persistée (migration 0008 `jail_sentences`), reprise à la reconnexion. Sortie du périmètre sans évasion → ramené en cour. Pas d'arme en prison.
- **Travail** : postes dans la cour (E) → 15 $ et −15 s de peine par tâche. **Évasion** : forcer la brèche (45 s sur place, l'alarme donne 2 ★), puis sortir du périmètre en moins de 4 min → libre avec 3 ★ ; délai dépassé, mort ou déconnexion → +50 % de la peine restante.
- Staff : F10 (mettre en prison / libérer), menu ALT (libérer), /jail /unjail. Gestion → **Arrestation et prison** (peines, amende, points, périmètre, travail, évasion ; points vides = Bolingbroke).
- Domaine `police/arrest.ts` (2 tests). Tests 94/94, builds OK. **Rien testé en jeu** (le comportement des agents PNJ au contact est la grande inconnue).
- Reste avant M1 : entreprises (critères 9–11), progression ; puis la checklist en jeu.
- Prochaine tâche : entreprises (fw-business : achat par le crew, approvisionnement, production par périodes d'activité).

## État au 2026-11-26 (session 16 — mort et hôpital, D-012)
- Mort constatée par le serveur (vie du ped à 0, OneSync, toutes les secondes) ; écran de mort de Vision (compte à rebours, report ; « alerter les secours » retiré faute de service médical joueur).
- Réapparition : après le délai (Gestion → Mort et hôpital, 60 s par défaut), frais médicaux = base + % du liquide porté, plafonnés (500 $ + 10 %, max 5 000 $), payés liquide puis banque au registre (idempotent par mort, jamais de solde négatif), téléportation serveur à l'hôpital le plus proche (5 hôpitaux par défaut), protection de 10 s (invulnérable, sans tir).
- Soin staff pendant la mort : écran fermé, sans frais. Marchandises de mission perdues et recherche effacée : déjà gérées par missions / police (même constat).
- Domaine `character/death.ts` (3 tests). Tests 92/92, builds OK, écran vérifié dans l'aperçu navigateur. **Rien testé en jeu.**
- Reste avant M1 : arrestation / prison / évasion (D-013), entreprises (critères 9–11), progression, puis exécution de la checklist en jeu.
- Prochaine tâche : arrestation et prison.

## État au 2026-11-26 (session 15 — Gestion → Joueurs et Crews)
- **Gestion → Joueurs** : écran de Vision repris presque à l'identique (pont `fw/playersBridge.ts` vers les routes `gestion.player*`) : liste de tous les personnages (en ligne, warns, bannis, tri temps de jeu / argent), fiche (Discord, création, dernière connexion, temps de jeu depuis `game_sessions`, crew, banque / liquide, personnages du même compte), inventaire modifiable (quantité, retrait), instance (TP), véhicules, logs du joueur, actions Bannir / Déban / Warn (aussi en lot, hors ligne compris). Retirés : carte d'influence (territoires) et boutique (vcoins), sans équivalent chez nous.
- **Gestion → Crews** : écran aux styles et composants de Vision, limité à nos crews : liste, fiche (nom, tag, couleur, devise, logo, niveau, XP, réputation, banque, véhicules), membres (changer de grade, exclure, ajouter par identifiant de personnage), dissolution (membres retirés, historique conservé). Fondateur : ni rétrogradé ni exclu (transfert dédié).
- Vérifié dans l'aperçu navigateur (données fictives d'aperçu uniquement) : les deux pages s'affichent. Tests 89/89, builds OK. **Rien testé en jeu.**
- Prochaine tâche : test en jeu (CORE_SMOKE §14–20), puis mort / hôpital et arrestation / prison.

## État au 2026-11-26 (session 14 — audit Vision, crew F1, menu ALT, commandes staff)
- **Audit F10 / inventaire / Gestion face à Vision** puis compléments :
  - F10 (structure Vision) : mode staff, reports (+ aller au joueur), joueurs, staff en ligne, joueurs hors ligne (inventaire, véhicules, ban, sanctions), outils (noclip F3, godmode, invisible, gamertags, blips des joueurs, TP marqueur, spectate aléatoire, /car, réparer, /dv), météo et heure, accès à la Gestion. Fiche joueur : Discord, donner un item (catalogue filtrable), inventaire (retirer), vider l'inventaire (contenu gardé dans les logs), véhicules, donner un véhicule, argent, message, réanimer, spectate, GPS, aller / ramener / renvoyer, geler, tuer, avertir / expulser / bannir, historique.
  - **Commandes staff** (serveur, permission vérifiée) : /car /dv /repair /tp /goto /bring /return /heal /revive /kill /freeze /unfreeze /spectate /kick /warn /msg /giveitem /clearinventory /givemoney /announce /weather /time /freezetime /blackout ; locales : /noclip (F3) /tpm /god /invisible /coords /id /staffhelp. `ensure chat` ajouté.
  - Inventaire : **coffre de véhicule** (K ou ALT, véhicules possédés / crew, déverrouillé, ≤ 4,5 m, 60 kg), **recharge R**, **faim / soif** (serveur, migration 0007, Gestion → Variables de jeu, jauges Vision).
  - Gestion : **Logs** (écran Vision sur `audit_logs`), **Météo et heure** (module `world`, horloge commune).
- **Braquages et missions préconfigurés** : 70 braquages importés de la table `heists` de Vision (supérettes, Binco, Ammu-Nation, barbiers, tatoueurs ; caisse placée devant le PNJ) + 3 missions de test (`npm run seed:test`, déjà exécuté).
- **Crew** : menu radial **F1** (Vision) : créer un crew, rejoindre / refuser une invitation, gestion, inviter le joueur proche, quitter (confirmation) ; écran de **gestion du crew** (orgaManagement : membres, promotion / rétrogradation, exclusion, permissions par grade avec anti-escalade, couleur, devise, véhicules) ; écran de **création** (activityCreationMenu : Nom = nom du crew, Label = tag 2–5 caractères).
- **Menu contextuel ALT** (Vision) : joueur (identifiant, donner de l'argent, inviter dans le crew, staff : soigner, geler, ramener), véhicule (plaque, coffre, verrou, staff : supprimer, modèle), sol (point GPS, staff : se téléporter, coordonnées), objets / PNJ (modèle). API : exports fw-ui `ContextAddButton`, `ContextAddSubmenu`, `ContextAddInfo`.
- Tests 89/89, typecheck + build fw-core et fw-ui OK, Lua analysé (luaparse). **Rien testé en jeu.**
- Reste par rapport à Vision : Gestion → Joueurs et Gestion → Crews (écrans Vision de 3 000 et 3 800 lignes) ; ajout / suppression de grades de crew ; scène de peds de la gestion de crew ; freecam ; jail (attend la prison).
- Prochaine tâche : test en jeu (CORE_SMOKE §14–19), puis Gestion → Joueurs / Crews, puis mort / hôpital.

## État au 2026-11-26 (session 13 — inventaire, vêtements, banque repris de Vision)
- **Inventaire Vision** (TAB) sur un inventaire serveur autoritatif : table `inventories` (migration 0006, JSON + version, verrou par personnage), catalogue `items` importé de Vision (1143 + 3 items vêtements), règles `packages/domain/src/inventory/inventory.ts`. Déplacer, diviser, utiliser (consommable, arme, munitions, gilet, vêtement), donner (≤ 3 m), jeter au sol / ramasser, renommer, note, raccourcis d'armes 1–5.
- **Armes** : données au ped par le serveur, munitions portées par l'item (le client ne peut signaler qu'une baisse). **Roulette d'armes désactivée** (TAB, chiffres, molette). **HUD de l'arme** (composant Vision : image, chargeur).
- **Gestion → Items** (écran Vision) : catalogue éditable, désactivation (jamais de suppression), « me le donner ». Permissions `gestion.items`, `items.give`.
- **Vêtements en item + magasins** : catalogue NewGrandMenu de Vision, essayage, achat (prix serveur, liquide, remboursé si l'inventaire est plein), « enregistrer ma tenue » ; porter / retirer depuis l'inventaire modifie l'apparence persistée. Gestion → **Vêtements** (magasins, prix). Ressource `fw-clothing`.
- **Banque Vision** aux agences : compte personnel et compte du crew (permissions du grade), dépôt, retrait, virement par **IBAN** (dérivé de l'identifiant, clé mod 97), historique et graphique 7 jours.
- Images : 1107/1143 images d'items rapatriées sur notre CDN (`npm run cdn:items`, 623 URL externes réécrites) + icônes inventaire, Gestion → Items, banque.
- Tests 88/88 (`npm test`), typecheck + build fw-core et fw-ui OK, Lua analysé syntaxiquement (luaparse). **Rien testé en jeu** (K-036…K-038).
- Prochaine tâche : test en jeu (CORE_SMOKE §14–16 à écrire), puis mort / hôpital et arrestation / prison.

## État au 2026-11-26 (session 12 — véhicules)
- Véhicules personnels et de crew : concession, garages, anti-duplication, verrouillage, module Gestion. Tests 81/81. Non testé en jeu (CORE_SMOKE §13, K-035).
- Prochaine tâche : mort / hôpital (frais médicaux, perte de marchandise) puis arrestation / prison (D-012, D-013) ; ensuite entreprises (critères M1 n° 9 à 11).

## État au 2026-11-26 (session 11 — police PNJ v0)
- Directeur de police serveur + ressource fw-police + module Gestion « Police » ; le niveau de recherche provisoire est remplacé. Tests 78/78. Serveur redémarré (voir ci-dessous). Rien testé avec un client (CORE_SMOKE §12, K-034).
- Prochaine tâche : fw-vehicles (véhicules personnels et de crew, garage, anti-duplication — critère M1 n° 8), puis mort/hôpital et arrestation/prison.

## État au 2026-11-26 (session 10 — environnement réel)
- **Premier démarrage réel** : FXServer (licence authentifiée, OneSync), MariaDB 12.2 dédiée (port 3307), migrations 0001→0005 appliquées pour de vrai, LB Phone (copie Vision, nettoyée de VFW / webhooks / jobs Vision) + adaptateur « fw », 11 ressources démarrées **sans erreur de script**. `ledger_post` répond (refus d'une écriture vide).
- XAMPP de Vision réparé (tables système corrompues), cf. K-033.
- **Toujours non testé avec un client FiveM** : prochaine étape = se connecter (`connect 127.0.0.1:30120`) et dérouler CORE_SMOKE §1→§11.

## État au 2026-11-26 (session 9 — moteur de missions v0)
- Missions de contact configurables dans la Gestion, déroulé serveur, paiements idempotents (crew inclus), historique `mission_runs` (0005). Rien testé en jeu (CORE_SMOKE §11, K-031).
- Prochaine tâche : directeur de police PNJ v0 (Phase 5) pour remplacer le niveau de recherche provisoire, puis fw-vehicles (véhicules collectifs, critère M1 n° 8).

## État au 2026-11-26 (session 8 — moteur de braquage)
- Braquages jouables (code) à partir des lieux de la Gestion : domaine testé (74/74), service fw-core, ressource fw-robbery. Rien testé en jeu (CORE_SMOKE §10, K-030).
- Prochaine tâche : moteur de missions v0 (Phase 4) et directeur de police v0 (Phase 5) pour remplacer le niveau de recherche provisoire.

## État au 2026-11-26 (session 7 — Gestion G)
### Fait
- Gestion (touche G) au style Vision : modules générés depuis des schémas, Permissions (grades ↔ rôles Discord), Serveur (ressources, redémarrage), écran de chargement personnalisable, braquages configurables (données seulement).
### Vérifié
- `npm test` 70/70 · tsc fw-core et fw-ui OK · builds OK · navigateur : tableau de bord, Braquages (ajout, positions, caisses), Permissions, écran de chargement personnalisé. **Rien en jeu**, migrations 0003/0004 non exécutées, Discord non appelé réellement.
### Prochaine tâche
Moteur de braquage en jeu (lit le module `robberies`), puis Phase 4 (missions). Commit de tout le travail en attente.

## État au 2026-11-26 (session 6 — interfaces Vision, phase 1)
**Phase 1 ≈ 75 %.** Toujours aucun test en jeu.

### Fait
- Décisions : D-017 révisée (boutique identique à Vision, achats bloqués tant que V-5), D-116 (gestion serveur : config + ressources), D-117 (ordre de portage). Plan : `docs/VISION_PORT.md`.
- Visuels du créateur rapatriés : **55 735 fichiers** dans `cdn-mirror/` (le CDN Vision renvoie une image de remplacement pour les absents, détectée par ETag).
- Notifications Vision, menu Échap Vision, fw-vui (VUI), staff : migration 0003, domaine `staff/permissions.ts`, service + routes fw-core, fw-admin (F10, /report).

### Vérifications réellement exécutées
- `npm test` : **63/63** · `tsc` fw-core : 0 erreur · `tsc` + build fw-ui : OK · build fw-vui : OK · build fw-core : OK · découpage de 0003 : 6 instructions.
- Navigateur (données fictives, CDN local) : notifications (argent, crew, erreur, texte malveillant échappé, au-dessus du créateur sans bloquer les clics), annonce staff, alerte report, menu Échap (tuiles, « Bientôt », sigle du projet). **Non vérifié** : rendu VUI (nécessite le jeu), tout le Lua, migration 0003 contre MariaDB.

### Prochaine tâche
T-18 Gestion (phase 2). En parallèle côté équipe : CORE_SMOKE §1 à §9.

## État au 2026-11-26 (session 5 bis — créateur Vision, D-114)
**Phase 1 ≈ 70 %.** Toujours aucun test en jeu.

### Fait
- Créateur de personnage de l'interface Vision importé dans fw-ui (`web/src/vision/`), à la demande des porteurs (droits attestés). Musique, CDN Vision, Google Fonts, MUI, peds, tatouages, XML et sélection de personnage non repris.
- Relais NUI `fw-ui/client/vision.lua` ; `fw-character` réécrit pour convertir les données de l'écran en apparence v1.
- Ancien créateur fw-ui supprimé.

### Vérifications réellement exécutées
- `npm test` : **59/59** · `tsc` fw-ui (code Vision inclus, mode strict) : 0 erreur · `tsc` fw-core : 0 erreur · build fw-ui : OK (dist 12 Mo : polices, sons, images locales).
- Navigateur (données fictives) : Identité (bannière de repli, pas d'option Peds, pas d'import XML), Héritage, Visage, Apparence (sans tatouages), Vêtements (Hauts / Sous-Hauts / Bras, libellés), bouton final « Valider » ; aucune erreur console. **Rien de vérifié en jeu** (K-023, K-024, CORE_SMOKE §6).

- Visuels : rapatriés du CDN Vision dans `cdn-mirror/` (hors dépôt), servis par CDN via `fw_cdn_url` (D-115) ; en dev `npm run cdn:serve`.

### Prochaine tâche
T-16 (validation : CDN de production), puis T-14 interface Banque et T-15 interface Crew.

## État au 2026-11-26 (session 5 — écran de chargement et arrivée)
**Phase 1 ≈ 70 %.** Toujours aucun test en jeu.

### Fait
- `fw-loadscreen` (`game-server/resources/[interface]/fw-loadscreen`) : HTML statique, identité transmise par le serveur (`deferrals.handover`), progression réelle, étapes, astuces (règles déjà implémentées uniquement), fermeture manuelle par fw-core.
- Cinématique d'arrivée (`fw-core/client/arrival.lua`) + carte d'arrivée fw-ui ; HUD masqué pendant la cinématique.
- `server.cfg` : `ensure fw-loadscreen` en tête. Prévisualisation : configuration « fw-loadscreen » (`http://localhost:4174/?mock`, `?mock=hold` pour figer l'étape Personnage).

### Vérifications réellement exécutées
- `npm test` : **59/59** · `tsc` fw-core : 0 erreur · build fw-core (67 Ko) et fw-ui : OK.
- Navigateur (1280×720, données fictives) : écran de chargement (nom, étapes, progression jusqu'à « Bienvenue » 100 %, astuces), carte d'arrivée (apparition puis retrait) ; aucune erreur console. **Rien de vérifié en jeu** (K-021, K-022, CORE_SMOKE §7).

### Prochaine tâche
T-14 interface Banque, puis T-15 interface Crew, sur les RPC existantes. En parallèle côté équipe : CORE_SMOKE (sections 1 à 7).

## État au 2026-11-26 (session 4 — créateur de personnage)
**Phase 1 ≈ 65 %.** Toujours aucun test en jeu.

### Fait
- Format d'apparence v1 strict et testé (5 tests), appliqué par le serveur à `character.create` et par `fw-core/client/appearance.lua`.
- Écran de création (fw-ui) : 5 étapes, curseurs/sélecteurs, validation du nom, erreurs serveur traduites ; limites (coupes, vêtements, pilosité) lues sur le ped réel par le client.
- `fw-character` : scène éclairée (heure/météo locales), caméras avec transitions, rotation, aperçu en direct, création puis apparition.
- Instance privée (bucket `100000 + src`) jusqu'au chargement du personnage.

### Vérifications réellement exécutées
- `npm test` : **59/59** · `tsc` fw-core : 0 erreur · build fw-ui : OK.
- Créateur vérifié dans le navigateur (données fictives) : navigation des étapes, saisie du nom, limites affichées, état « Enregistrement… », message « nom déjà porté » ; aucune erreur console. **Rien de vérifié en jeu** (natives, caméras, sérialisation K-019).

### Prochaine tâche
T-13 écran de chargement + cinématique d'arrivée, puis interface Banque / Crew (Phase 2) sur les RPC existantes. En parallèle côté équipe : CORE_SMOKE (sections 1 à 6).

## État au 2026-11-26 (session 3 — interface et robustesse)
**Phase 1 ≈ 55 %.** Toujours aucun test en jeu (environnement en cours d'installation par l'équipe).

### Fait en session 3
- **T-12** : verrou par crew (`packages/domain/src/util/keyed-mutex.ts`, 3 tests) appliqué aux retraits, votes, grades, exclusions, départs, transferts et adhésions → K-014/K-015 corrigés.
- **Soldes temps réel** : le serveur pousse `fw:money:balances` après chaque mouvement (y compris `Reward`/`Charge`).
- **fw-ui** (`game-server/resources/[interface]/fw-ui`) : HUD argent + variation animée, puce de crew (couleur du crew), étoiles de recherche avec gyrophare, notifications, pile de focus NUI (exports `Open`/`Close`/`HasFocus`, Échap ferme toujours), proxy RPC NUI → fw-core, réglages « animations réduites / transparence réduite ».
- Prévisualisation : `.claude/launch.json` (« fw-ui », `vite preview` port 4173) ; `http://localhost:4173/?mock` ouvre un panneau de données fictives.

### Vérifications réellement exécutées
- `npm test` : **54/54** · `tsc` fw-core : 0 erreur · `tsc` + `vite build` fw-ui : OK (JS 264 Ko, 86 Ko gzip).
- Rendu du HUD vérifié dans le navigateur intégré (1280×720, données fictives) : crew, soldes, variation, 3 étoiles, notification ; aucune erreur console. **Pas vérifié dans le CEF de FiveM.**

### Prochaine tâche
Créateur de personnage (fw-character : NUI + caméras + natives d'apparence) branché sur `character.create`, puis écran de chargement.

## Session 2 — core
**Phase 0 ≈ 80 % · Phase 1 ≈ 45 %.** Rien n'est validé en jeu. L'environnement FXServer/MariaDB est en cours d'installation par l'équipe.

### Fait en session 2
- **fw-core restructuré** en couches : `core/` (config, log, bus, scheduler, rpc, db), `repo/ledger.ts`, `services/` (identity, sessions, characters, presence, money, crews, audit), `main.ts` = câblage.
- **RPC** : schéma strict par route (clés inattendues refusées), rate-limit par route, codes d'erreur stables (`RpcError`).
- **Personnages** : liste / création (dotation initiale idempotente) / sélection, une session par compte, position lue et sauvegardée côté serveur (échantillon 30 s, persistance 5 min + à la déconnexion).
- **Argent** : soldes, historique, dépôt/retrait (à une agence), virement, don d'argent liquide (≤ 3 m vérifiés serveur), exports `Reward`/`Charge`.
- **Crews en SQL** : création payante avec remboursement compensatoire, invitations (compare-and-set), acceptation (limite 30), départ, exclusion, grades, transfert de direction, infos ; banque de crew avec plafonds, validations collectives (quorum adapté aux crews solos), exécution unique.
- **Client Lua** : apparition (modèle freemode, apparence), sélection automatique, neutralisation de la police native, rapport d'activité, commandes `/fw*` de test (dev uniquement).
- **Outillage** : runner de migrations (`npm run migrate`, gestion `DELIMITER`, checksums), scripts `build:core` / `typecheck:core`.
- Guide de test en jeu : `tests/ingame/CORE_SMOKE.md`.

### Vérifications réellement exécutées (2026-11-26)
- `npm test` : **51/51** (domaine + validation + découpage des migrations, dont les fichiers 0001/0002 du dépôt).
- `tsc --noEmit` sur fw-core + domaine : **0 erreur**.
- `esbuild` : bundle `dist/server.js` 62 Ko produit.
- `npm run migrate` sans base : sortie propre (`FW_DB_URL manquant`). **Jamais exécuté contre MariaDB.**

### Prochaine tâche
1. **Équipe** : environnement prêt → `npm run migrate`, `npm run build:core`, puis dérouler `tests/ingame/CORE_SMOKE.md` et remonter les échecs.
2. **Dev, en parallèle** : fw-ui (squelette React/Vite, HUD argent, notifications, pile de focus NUI), puis créateur de personnage (fw-character).

## Historique
- Session 1 (2026-11-26) : documentation, domaine testé (40 tests), migrations 0001/0002, squelettes fw-core et fw-phone-bridge, simulateur économique (ratio puits/sources ~5 % pour les grands crews → V-6).
