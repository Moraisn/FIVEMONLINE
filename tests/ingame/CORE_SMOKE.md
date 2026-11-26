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

## 6. Créateur de personnage (fw-character démarré)
| 6.1 | Premier compte sans personnage | Écran « Qui débarque en ville ? », ped visible à droite, curseur actif, Échap sans effet | ☐ |
| 6.2 | Changer silhouette, hérédité, traits, coupe, tenue | Le ped change en direct ; pas d'erreur F8 | ☐ |
| 6.3 | Caméras Visage / Silhouette, rotation | Transitions fluides, cadrage correct | ☐ |
| 6.4 | Un 2e joueur passe à côté de la scène | Il ne voit pas le personnage en création (instance privée) | ☐ |
| 6.5 | « Entrer à Los Santos » avec un nom déjà pris | Message « nom déjà porté », rien n'est créé | ☐ |
| 6.6 | Nom valide | Fondu, apparition avec l'apparence choisie, HUD visible, monde commun (bucket 0) | ☐ |

## 5. Robustesse
| 5.1 | Depuis F8 : `TriggerServerEvent('fw:rpc', 1, 'bank.deposit', {amount=1.5, requestId='aaaaaaaa'})` | `INVALID_PAYLOAD`, violation loggée | ☐ |
| 5.2 | Boucle de 50 `/fwbal` rapides | `RATE_LIMITED` après la rafale | ☐ |
| 5.3 | Natives police : tirer en ville | aucune étoile native, aucun policier natif (D-107) | ☐ |

Reporter chaque échec avec la sortie console serveur et F8 dans KNOWN_ISSUES.md.
