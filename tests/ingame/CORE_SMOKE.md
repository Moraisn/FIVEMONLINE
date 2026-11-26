# Test en jeu du core (fw-core) — à exécuter dès que l'environnement est prêt

Prérequis : FXServer (OneSync), MariaDB ≥ 10.11, oxmysql, `secrets.cfg` rempli, **spawnmanager non démarré**, `setr fw_env "development"`.

## 0. Préparation (une fois)
```powershell
$env:FW_DB_URL = "mysql://fw_game:MOTDEPASSE@127.0.0.1:3306/fw"
```
```powershell
npm run migrate
```
```powershell
npm run build:core
```
Puis `ensure oxmysql` et `ensure fw-core` dans server.cfg. Au démarrage, la console doit afficher `[fw-core][info][main] démarré (env=development)`.

## 1. Connexion et personnage (1 client)
| Étape | Action | Attendu | OK |
|---|---|---|---|
| 1.1 | Se connecter | Pas de rejet ; ligne dans `user_accounts` et `game_sessions` | ☐ |
| 1.2 | Aucun personnage | Message « /fwcreate » dans la console F8 ; écran visible | ☐ |
| 1.3 | `/fwcreate Jean Dupont` | Apparition à LSIA, modèle freemode ; `/fwbal` → cash 500, bank 5000 | ☐ |
| 1.4 | Se déconnecter / reconnecter | Sélection automatique, apparition à la dernière position | ☐ |
| 1.5 | `/fwcreate Jean Dupont` sur un 2e compte | `NAME_TAKEN` | ☐ |

## 2. Argent
| 2.1 | `/fwdep 100` loin d'une banque | `NOT_AT_BANK` | ☐ |
| 2.2 | `/fwdep 100` à la Fleeca de Legion Square | cash 400 / bank 5100 | ☐ |
| 2.3 | `/fwwd 99999999` à la banque | `INSUFFICIENT_FUNDS`, soldes inchangés | ☐ |
| 2.4 | 2 clients : `/fwgive <id> 50` à > 3 m puis collé | `TOO_FAR` puis OK, notification chez la cible | ☐ |
| 2.5 | `/fwpay <id> 10` | OK, `ledger_entries` : 2 lignes, somme 0 | ☐ |

## 3. Crews (2 clients A et B)
| 3.1 | A : `/fwcrewcreate VSP Vespucci Syndicate` | crewId ; bank A −25 000 ; `fw:crew` visible | ☐ |
| 3.2 | A : `/fwinvite <id B>` ; B : `/fwinvites` puis `/fwaccept <invitationId>` | B membre (Recrue) | ☐ |
| 3.3 | B : `/fwaccept` une 2e fois | `NO_INVITATION` | ☐ |
| 3.4 | B : `/fwcrewwd 10` | `NO_PERMISSION` | ☐ |
| 3.5 | A : `/fwcrew` (lire les roleId) puis `/fwrole <char B> <id Membre>` | OK | ☐ |
| 3.6 | B : `/fwcrewdep 1000` ; A : `/fwcrewbank` | solde crew 1000 | ☐ |
| 3.7 | A : `/fwleave` | `FOUNDER_MUST_TRANSFER` | ☐ |
| 3.8 | A : `/fwkick <char B>` ; B : `/fwcrewbank` | `NO_PERMISSION` immédiatement | ☐ |

## 4. Présence / production (base de la règle D-008)
| 4.1 | A et B dans le crew, connectés | 1 seule période ouverte dans `crew_activity_periods` | ☐ |
| 4.2 | A se déconnecte | période toujours ouverte | ☐ |
| 4.3 | B se déconnecte | `ended_at` renseigné, `last_member_left` | ☐ |
| 4.4 | Tuer FXServer (pas d'arrêt propre) avec un membre connecté, relancer | période fermée `recovered_after_crash` au dernier battement | ☐ |

## 6. Créateur de personnage Vision (fw-character démarré, D-114)
| Étape | Action | Attendu | OK |
|---|---|---|---|
| 6.1 | Premier compte sans personnage | Créateur Vision (Identité), ped visible, curseur actif, Échap sans effet ; pas d'option « Peds » | ☐ |
| 6.2 | Homme ↔ Femme | Le modèle change, catalogues rechargés | ☐ |
| 6.3 | Héritage, visage (pavés 2D et curseurs), apparence (cheveux, barbe, sourcils, maquillage, détails) | Le ped change en direct, sens des axes cohérent (K-024) ; pas d'erreur F8 | ☐ |
| 6.4 | Vêtements : chaque catégorie + variations | Le vêtement change ; caméra adaptée (haut, bas, pieds, visage) | ☐ |
| 6.5 | Boutons caméra 1/2 et clic-glisser | Cadrage visage / gros plan ; rotation du ped | ☐ |
| 6.6 | « Aléatoire » | Apparence aléatoire appliquée au ped et reflétée dans les pages | ☐ |
| 6.7 | Un 2e joueur passe à côté de la scène | Il ne voit pas le personnage en création (instance privée) | ☐ |
| 6.8 | « Valider » avec un nom déjà pris | Notification « Ce nom est déjà porté », l'écran reste ouvert | ☐ |
| 6.9 | Nom valide | Fondu, apparition avec l'apparence choisie, cinématique, HUD, monde commun (bucket 0) | ☐ |

## 7. Écran de chargement et arrivée (fw-loadscreen démarré)
| Étape | Action | Attendu | OK |
|---|---|---|---|
| 7.1 | Se connecter | Écran sombre avec le nom et l'accroche de `identity.json`, astuces qui défilent | ☐ |
| 7.2 | Pendant le chargement | La barre avance sans reculer ; étapes Ressources → Monde → Session → Personnage | ☐ |
| 7.3 | Fin du chargement (personnage existant) | « Bienvenue » à 100 %, puis l'écran se ferme ; aucun écran natif GTA entre les deux | ☐ |
| 7.4 | Cinématique | Descente de caméra vers le personnage, carte d'arrivée (nom, quartier, rue, heure), HUD et radar masqués, personnage immobile | ☐ |
| 7.5 | Entrée pendant la cinématique | Fin anticipée, retour fluide à la caméra joueur, commandes rendues | ☐ |
| 7.6 | Après la cinématique | HUD et radar visibles ; `fw:client:spawned` reçu (soldes affichés) | ☐ |
| 7.7 | Sans personnage (fw-character) | Étape « Préparation du créateur », puis créateur ; après création, cinématique jouée une fois | ☐ |

## 8. Staff (fw-vui + fw-admin) — prérequis : `npm run migrate` (0003), compte A en ACE `fw.admin` ou grade en base
| Étape | Action | Attendu | OK |
|---|---|---|---|
| 8.1 | A : F10 | Menu « Administration » (bannière), grade affiché | ☐ |
| 8.2 | B (sans grade) : F10 | Rien ne s'ouvre ; RPC `staff.players` depuis F8 → `NO_PERMISSION` | ☐ |
| 8.3 | A : Joueurs → B → Aller / Ramener / Geler / Soigner | Effets visibles ; une ligne `audit_logs` par action | ☐ |
| 8.4 | A : Argent +5000 banque sur B | `/fwbal` de B +5000 ; `ledger_entries` MINT → B (somme 0) | ☐ |
| 8.5 | A : Avertir puis Bannir 1 h B | Notification chez B ; B expulsé ; reconnexion refusée ; Historique → lever le ban → reconnexion OK | ☐ |
| 8.6 | Modérateur sur Administrateur | `TARGET_PROTECTED` | ☐ |
| 8.7 | B : `/report Je suis bloqué sous la carte` | Alerte report chez le staff ; Reports → Prendre / Clôturer ; 2e report de B refusé tant que le 1er est ouvert | ☐ |
| 8.8 | Outils : noclip, gamertags, TP marqueur, coordonnées | Fonctionnent ; noclip désactivé à la fermeture de la ressource | ☐ |
| 8.9 | Annonce | Notification « annonce » chez tous les joueurs | ☐ |

## 9. Menu Échap
| 9.1 | Échap avec personnage chargé | Menu Vision (flou, HUD masqué), pas de menu pause natif | ☐ |
| 9.2 | Carte / Paramètres | Ouvre la carte / les paramètres natifs | ☐ |
| 9.3 | Support : 4 mots ou plus | Report créé (notification verte) | ☐ |
| 9.4 | Personnage / Boutique | Tuiles grisées « Bientôt », sans effet | ☐ |
| 9.5 | Échap dans le menu | Fermeture, HUD réaffiché, pas de réouverture immédiate | ☐ |

## 10. Braquage (fw-robbery) — Gestion → Braquages : créer un lieu actif avec PNJ + 1 caisse + coffre
| Étape | Action | Attendu | OK |
|---|---|---|---|
| 10.1 | Approcher | Caissier présent (créé à < 60 m), supprimé en s'éloignant | ☐ |
| 10.2 | Viser le caissier avec une arme (< 9 m) | « Braquage en cours », mains en l'air, étoiles = niveau configuré | ☐ |
| 10.3 | E sur la caisse, attendre la durée | Butin en liquide (HUD), `ledger_entries` MINT → cash, marqueur disparu | ☐ |
| 10.4 | E puis s'éloigner / X | Fouille annulée, pas de butin | ☐ |
| 10.5 | Coffre vidé | « Braquage terminé », somme des butins = total tiré | ☐ |
| 10.6 | Re-braquer aussitôt | « braqué récemment » jusqu'à la fin de la recharge | ☐ |
| 10.7 | Démarrer puis partir à > 40 m | Abandon (notification), recharge appliquée | ☐ |
| 10.8 | F8 : `robbery.lootFinish` sans lootBegin / trop tôt | `NOT_LOOTING` / `TOO_SOON`, aucun argent | ☐ |

## 11. Missions (fw-missions) — Gestion → Missions : 1 mission active, 3 étapes (se rendre, ramasser avec marchandise + 1 étoile, livrer)
| Étape | Action | Attendu | OK |
|---|---|---|---|
| 11.1 | E sur le contact | Briefing, objectif 1/3, GPS et texte à l'écran | ☐ |
| 11.2 | A et B (même crew, < 25 m) démarrent | Les deux reçoivent l'objectif ; B peut valider une étape | ☐ |
| 11.3 | Étape « ramasser » | Durée respectée, 1 étoile, porteur = celui qui a ramassé | ☐ |
| 11.4 | Porteur tué | « La marchandise est perdue », aucune récompense, `mission_runs.status = failed` | ☐ |
| 11.5 | Réussite | Banque de A et B + part crew sur la banque du crew ; somme = récompense ; 1 seule écriture par clé | ☐ |
| 11.6 | Rejouer la mission dans les 2 h | Récompense −15 % ; recharge respectée | ☐ |
| 11.7 | Mission instanciée | Participants invisibles des autres joueurs ; retour bucket 0 à la fin | ☐ |
| 11.8 | Kill FXServer en mission puis relance | Run clos `SERVER_RESTART`, aucun paiement | ☐ |

## 12. Police PNJ (fw-police)
| Étape | Action | Attendu | OK |
|---|---|---|---|
| 12.1 | Frapper / tirer sur un PNJ civil | Étoiles 1–2 (serveur), voitures de police arrivant hors de vue, sirènes | ☐ |
| 12.2 | Rester près des unités | Les étoiles ne tombent pas | ☐ |
| 12.3 | Semer (> 70 m de toute unité pendant le délai du niveau) | Étoiles à 0, unités supprimées | ☐ |
| 12.4 | Tirer sur un agent | Passage à 3 ★ minimum, renforts mieux armés | ☐ |
| 12.5 | 2 joueurs recherchés à < 250 m | Un seul incident partagé (pas d'effectif doublé) | ☐ |
| 12.6 | Mourir recherché | Recherche effacée (réglage par défaut) | ☐ |
| 12.7 | Gestion → Police : budget 10, niveau 5 | Jamais plus de ~10 agents au total | ☐ |

## 13. Véhicules (fw-vehicles) — Gestion → Véhicules : placer la concession (« Ma position »)
| Étape | Action | Attendu | OK |
|---|---|---|---|
| 13.1 | Concession → Sportives → Sultan → banque perso | Banque −45 000 ; `vehicles` : owner PLAYER, plaque AB123CD | ☐ |
| 13.2 | Garage → Sultan | Véhicule créé au point de sortie, joueur au volant, bonne plaque | ☐ |
| 13.3 | Garage → Sultan une 2e fois | « déjà sorti » (anti-duplication) | ☐ |
| 13.4 | Au garage, au volant → E | Véhicule supprimé, statut stored | ☐ |
| 13.5 | U près du véhicule (propriétaire) / un autre joueur | Verrouillé ↔ déverrouillé / refus « ne vous appartient pas » | ☐ |
| 13.6 | Achat sur la banque du crew (grade avec vehicle.buy) | Débit banque crew ; B (membre, garage.access) peut sortir le véhicule (critère M1 n° 8) | ☐ |
| 13.7 | Redémarrer avec un véhicule sorti | Au garage au redémarrage | ☐ |

## 5. Robustesse
| 5.1 | Depuis F8 : `TriggerServerEvent('fw:rpc', 1, 'bank.deposit', {amount=1.5, requestId='aaaaaaaa'})` | `INVALID_PAYLOAD`, violation loggée | ☐ |
| 5.2 | Boucle de 50 `/fwbal` rapides | `RATE_LIMITED` après la rafale | ☐ |
| 5.3 | Natives police : tirer en ville | aucune étoile native, aucun policier natif (D-107) | ☐ |

Reporter chaque échec avec la sortie console serveur et F8 dans KNOWN_ISSUES.md.

## 14. Inventaire (TAB) et armes
1. TAB ouvre l'inventaire Vision ; la roulette d'armes GTA ne s'ouvre pas ; 1–5 et la molette ne changent pas d'arme.
2. Gestion → Items → choisir `weapon_pistol` → « me le donner » ; il apparaît dans Armes. Double-clic : arme en main, HUD d'arme à gauche, notification « Arme en main ».
3. Glisser l'arme sur l'emplacement 1 ; fermer ; touche 1 = ranger / sortir.
4. Donner une boîte de munitions, l'utiliser arme en main : chargeur augmenté. Tirer, attendre 3 s, déco / reco : munitions conservées (baisse seulement).
5. Jeter un objet (glisser hors grille) : marqueur au sol, E pour ramasser ; un second joueur ne peut pas ramasser le même objet.
6. Donner un objet à un joueur à < 3 m : reçu (notification) ; à > 3 m : « Trop loin ».

## 15. Magasins de vêtements
1. Gestion → Vêtements : placer un magasin « à ma position ». Blip + marqueur ; E ouvre le catalogue Vision.
2. Hauts → essayer plusieurs modèles (le ped change) → choisir une variation → acheter : liquide débité, item dans Vêtements.
3. Fermer : l'apparence revient à l'état serveur. Inventaire → utiliser l'item : le haut est porté ; réutiliser : retiré (pièce nue). Déco / reco : état conservé.
4. Sans liquide : « Pas assez d'argent liquide », aucun item. Inventaire plein : achat remboursé.
5. « Enregistrer ma tenue » : item Tenue ; changer de haut puis utiliser la tenue → tenue complète réappliquée.

## 16. Banque
1. Agence (blip vert) : E ouvre la banque Vision ; solde, IBAN (LS…), historique, graphique.
2. Dépôt / retrait : soldes HUD mis à jour ; hors agence : refus.
3. Virement vers l'IBAN d'un autre personnage (en ligne ou non) : reçu ; IBAN faux : « IBAN invalide » ; vers soi : refus.
4. Membre d'un crew avec `bank.view` : onglet du crew ; dépôt / retrait selon le grade (plafonds, validation collective au-dessus du seuil).

## 17. Menu staff F10 et commandes
1. F10 : mode staff (godmode + gamertags), joueurs → fiche : donner un item (filtre), inventaire → retirer, véhicules, message, GPS, ramener puis renvoyer.
2. Joueurs hors ligne : rechercher un nom → inventaire, véhicules, sanctions.
3. Commandes : /car sultan, /repair, /dv, /tp 0 0 72, /tpm, /noclip (F3), /weather RAIN, /time 22 0, /freezetime, /blackout, /giveitem <id> water 3, /staffhelp. Sans permission : « Permission insuffisante ».
4. Gestion → Logs : les actions ci-dessus apparaissent (catégorie Staff).

## 18. Inventaire : coffre, recharge, faim / soif
1. Véhicule possédé déverrouillé : K (ou ALT → Ouvrir le coffre) ; glisser un objet dans le coffre puis le reprendre ; un second joueur voit le même contenu. Verrouillé : refus.
2. Arme en main + munitions : R recharge. Jauges faim / soif en bas à gauche ; manger / boire les remonte ; à 0 % : perte de vie.

## 19. Crew (F1) et menu contextuel (ALT)
1. Sans crew : F1 → Créer un crew (Nom, Label = tag 2–5) ; coût prélevé ; F1 affiche la barre du crew.
2. ALT sur un joueur proche → Inviter dans mon crew ; l'autre joueur : F1 → Rejoindre.
3. F1 → Gestion : promouvoir / rétrograder, permissions d'un grade (refus si on donne une permission qu'on n'a pas), couleur et devise, exclure.
4. ALT : sol → point GPS ; joueur → identifiant, donner de l'argent ; véhicule → plaque, verrou ; staff → se téléporter, supprimer un véhicule.
5. Braquages : Gestion → Braquages liste 70 lieux ; aller à une supérette, menacer le caissier, vider la caisse.

## 20. Gestion → Joueurs et Crews
1. Joueurs : la liste contient les personnages connus ; filtre « en ligne » ; fiche : argent, temps de jeu, crew, comptes liés ; modifier une quantité d'inventaire → visible dans l'inventaire du joueur (TAB) ; Warn hors ligne → visible dans F10 → historique.
2. Bannir 1 h puis Déban ; bannir un staff de grade égal → refus.
3. Crews : modifier la couleur / devise → le joueur voit la nouvelle couleur (F1) ; changer le grade d'un membre ; ajouter un personnage par identifiant ; exclure ; dissoudre (confirmation) → membres sans crew.

## 21. Mort et hôpital
1. Mourir (chute, /kill par un staff) : écran de mort, compte à rebours (60 s par défaut) ; Échap ne le ferme pas.
2. Avant la fin : « Respawn » refusé. Après : réapparition à l'hôpital le plus proche ; notification des frais ; liquide puis banque débités (SQL `ledger_entries`, raison `medical.fee`) ; 10 s sans pouvoir tirer ni être blessé.
3. Mort puis soin staff (F10 → réanimer) : écran fermé, aucun frais.
4. Mort avec marchandise de mission : mission échouée ; mort avec étoiles : recherche effacée.

## 22. Arrestation et prison
1. Obtenir 2 ★, s'arrêter près d'un agent PNJ : « Arrestation en cours » puis arrêté ; amende débitée (`police.fine`), transfert à Bolingbroke, compteur en haut de l'écran.
2. Avec 2 ★, lever les mains (X) près d'agents : arrêté en ~3 s. Fuir en courant : la progression retombe.
3. En prison : TAB → utiliser une arme : refusé. Sortir en noclip : ramené en cour. Poste de travail (E) : +15 $, compteur −15 s.
4. Déconnexion / reconnexion : retour en cour, temps restant conservé (`jail_sentences`).
5. Brèche (E, 45 s) : 2 ★ ; sortir du périmètre en < 4 min → libre avec 3 ★. Variante : attendre 4 min → +50 % de peine.
6. Staff : /jail <id> 2 test, F10 → libérer.

## 23. Propriétés et gros braquages
1. Carte : blips des 11 biens. À une porte : « à vendre ». Acheter la planque de Grove Street (banque) ; solde débité (`property.buy`) ; « Entrer » → intérieur ; un autre joueur qui achète la même planque arrive dans SON intérieur (instance distincte).
2. À l'intérieur : porte → coffre (déposer un objet, ressortir, revenir : objet présent) ; sortir. Déconnexion à l'intérieur → reconnexion devant la porte.
3. Crew : acheter pour le crew (permission « acheter des propriétés ») ; un autre membre entre.
4. Tableau (planque) : lancer « voler un fourgon » → sortie devant la porte, mission ; réussie → « Préparation terminée » ; finale grisée tant que les 3 ne sont pas faites ; finale réussie → paie, tableau remis à zéro, recharge.
5. Revendre (taper VENDRE) avec le coffre plein → refus ; vide → +50 %.

## 24. Progression
1. Réussir une mission : notification « +XP » ; F1 affiche le niveau ; SQL `characters.xp`.
2. Membre d'un crew : 50 % de l'XP au crew ; au passage de niveau, écran « niveau supérieur » + prime à la banque du crew (une seule fois).
3. Bunker au niveau 1 : « Niveau insuffisant » ; braquage Paleto au niveau 1 : refusé.
4. Créer un crew avec Nom « Momo », Label « La menace » : crew « La menace [MOMO] ».
