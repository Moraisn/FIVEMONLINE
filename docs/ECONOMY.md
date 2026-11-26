# ECONOMY — Modèle économique

> Tous les chiffres sont des **valeurs initiales** à calibrer par simulation (`npm run sim`) puis par télémétrie alpha. Paramètres : `packages/shared-config/economy.json`.

## 1. Principe comptable
Registre en partie double (D-102). Comptes : `PLAYER/cash`, `PLAYER/bank`, `CREW/bank`, `ESCROW/<id>`, `SYSTEM/MINT`, `SYSTEM/SINK`, `SYSTEM/NPC_MARKET`. Indicateurs dérivés : masse monétaire, création, destruction, vitesse, Gini.

## 2. Sources (création monétaire)
| Source | Cible horaire solo (h de jeu actif) | Remarque |
|---|---|---|
| Missions de contact | 25–40 k$/h | décroissance si répétition de la même mission (−15 %/répétition, reset 2 h) |
| Ventes d'entreprise (PNJ) | selon investissement | plafonnées par capacité de production |
| Braquages | 60–120 k$/h équivalent, répartis | cooldown par crew |
| Événements publics | 15–30 k$/h | |
| Récompenses quotidiennes | ~20 k$/j | rattrapage nouveaux joueurs |

## 3. Puits (destruction)
Achats PNJ (véhicules, propriétés, entreprises), entretien quotidien des entreprises/propriétés (0,5–1 %/semaine de leur valeur, prélevé pendant les périodes actives seulement), réparations, assurance, frais médicaux, amendes, frais de marché (2–5 %), coût de création de crew, déclarations de guerre, cosmétiques en jeu.

## 4. Investissements types
| Bien | Prix | Revenu net estimé | Rentabilisation |
|---|---|---|---|
| Premier véhicule utile | 40–90 k$ | — | — |
| Laboratoire niveau 1 | 350 k$ | 30–45 k$/h actif (avec approvisionnement) | ~10 h actives |
| Boîte de nuit | 1,2 M$ | 20–60 k$/h actif selon popularité | ~25–40 h actives |
| Entrepôt import-export | 900 k$ | 35–70 k$/h actif | ~15–25 h |

## 5. Solo vs collectif
- Production **non multipliée** par les membres connectés (D-008) : l'avantage des grands crews vient de la **coordination** (approvisionnement et vente parallèles, plusieurs entreprises, défense) et non d'une prime brute.
- Rendement décroissant : chaque entreprise supplémentaire du même type coûte +25 % et l'entretien croît ; limite de 3 entreprises par type et par crew.
- Missions solo calibrées pour un revenu horaire ≥ 70 % de celui d'un membre de grand crew.

## 6. Garde-fous anti-inflation (monde sans wipe)
- Pilotage par indicateurs : si masse monétaire / joueur actif croît > 8 %/mois → hausse des puits (entretien, frais) ou baisse des récompenses, **après simulation** et annonce.
- Plafond de cash porté (au-delà → banque), puits de prestige cosmétiques en jeu sans avantage.
- Détection d'anomalies : transferts répétés vers un même compte, ventes au-dessus/au-dessous de 5× le prix de référence, comptes neufs recevant > X $ (alertes back-office).

## 7. Simulateur
`tools/economy-sim/run.ts` simule des crews de 1, 5, 15, 30 membres sur 120 jours (présence, missions, achats, production, entretien). Sortie : patrimoine médian par crew, temps pour la 1re entreprise, part de la masse monétaire, création/destruction. Résultats de la première exécution consignés dans PROGRESS.md.
