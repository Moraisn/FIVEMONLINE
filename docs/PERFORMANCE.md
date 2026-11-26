# PERFORMANCE

> La capacité 200–300 joueurs (D-002) est un **objectif**, pas un acquis. Rien n'a encore été mesuré.

## Budgets initiaux (à ajuster après mesures)
| Ressource | Budget |
|---|---|
| CPU serveur par ressource (`resmon`) | < 0,5 ms moyen, < 2 ms pic |
| CPU client par ressource | < 0,2 ms au repos, < 1 ms en activité |
| PNJ police simultanés (global) | 120 ; par incident 4/8/12/18/24 selon étoiles ; par zone 40 |
| Véhicules police simultanés | 40 |
| Requêtes SQL | < 5 ms p95 ; aucune requête par tick |
| Événements réseau serveur→clients | ciblés (jamais `-1` sauf annonces globales) |

## Stratégies
- Aucun `while true` par entité côté serveur : planificateur central (`setTick` unique, file de tâches à échéance).
- Production calculée paresseusement (D-103) : coût O(1) par lecture, nul au repos.
- Directeur police : incidents partagés entre suspects proches (≤ 250 m) → pas de multiplication des unités avec le nombre de joueurs.
- Dégradation contrôlée : au-delà de 80 % du budget, plafonds par incident réduits, hélicos et barrages désactivés, densité de trafic réduite.
- Nettoyage : chaque entité créée par le serveur est enregistrée par le directeur (propriétaire logique + TTL) ; ramassage des orphelines toutes les 30 s.
- NUI : React rendu à la demande, aucune animation quand l'interface est fermée, `requestAnimationFrame` uniquement en visibilité.

## Analyse de risque : police PNJ multijoueur (difficulté très élevée)
| Risque | Effet | Atténuation |
|---|---|---|
| PNJ créés par un client donné : leur IA tourne chez l'owner réseau | Si l'owner a un mauvais réseau/FPS, la police « bug » pour tous | Création serveur + préférence d'owner proche du suspect ; réémission des tâches à migration |
| Migration d'owner (déconnexion, distance) | Tâches perdues, PNJ figés | Détection serveur (`NetworkGetEntityOwner` sondé par le directeur), état IA dans un state bag, réapplication par le nouvel owner |
| Explosion du nombre d'entités | Désynchronisation, crash | Budget global/zone/incident, refus de spawn au-delà |
| Wanted natif non autoritatif | Incohérences entre clients | Natif désactivé, état serveur (D-107) |
| Triche (désactiver la police localement) | Le PNJ n'agit pas chez un tricheur owner | Owner choisi parmi des clients non suspects si possible ; sanctions serveur (amende/arrestation déclarée serveur après timeout de fuite) |
| Charge CPU client des poursuites | FPS | Limite d'unités actives par client owner |

## Outils de profilage prévus
`resmon`, `profiler record` FXServer, métriques internes (`fw-core` : compteurs RPC, durée SQL p50/p95, entités par directeur) exposées dans le back-office ; bots de charge (scénarios `tests/integration/load`) — à concevoir, FiveM ne fournit pas de clients headless officiels (K-007).
