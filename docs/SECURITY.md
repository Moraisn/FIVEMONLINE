# SECURITY

> Aucune protection n'est infaillible. Ce document décrit les mesures et leurs limites.

## Modèle de menace
Client modifié (menus d'injection, exécuteurs Lua), rejeu/flood d'événements, manipulation d'identifiants, abus de concurrence (double clic, deux clients), collusion entre comptes (transferts abusifs), abus de permissions de crew, falsification de webhooks, fuite de secrets, abus administrateur.

## Mesures
| Menace | Mesure | Où |
|---|---|---|
| Événements forgés | Un seul point d'entrée RPC `fw:rpc`, liste blanche des noms, validation de schéma, session requise | `fw-core/src/server/rpc.ts` |
| Flood | Rate-limit token bucket par (joueur, RPC) + global ; dépassement → rejet + compteur d'alertes + kick progressif | `packages/domain/src/security/rate-limit.ts` |
| Montants falsifiés | Les montants proviennent du serveur (prix catalogue, récompense calculée) ; le client n'envoie que des ids | services |
| Doubles paiements | Clé d'idempotence unique (`ledger_transactions.idempotency_key`), transactions SQL, verrous ordonnés | registre |
| Création d'argent | Seul `SYSTEM/MINT` peut devenir négatif ; tout débit vérifie le solde dans la transaction | `ledger` |
| Duplication véhicule | Statut + `UPDATE … WHERE status='stored'` (compare-and-set), un seul netId actif | `fw-vehicles` |
| Accès après exclusion | Permission vérifiée à chaque opération (pas de cache d'autorisation > 1 opération) ; révocation des sessions ouvertes | `crews` |
| Changement de permission pendant une opération | Re-vérification dans la transaction SQL (lecture du grade `FOR UPDATE`) | services |
| Identité | Identifiants lus côté serveur uniquement ; jamais un id transmis par le client | `identity` |
| Injection SQL | Requêtes paramétrées exclusivement (oxmysql `?`), aucun SQL concaténé | dépôts |
| State bags | Écrits uniquement serveur ; handlers ignorant les écritures client ; aucune donnée sensible | core |
| Webhooks Tebex | Liste d'IP + HMAC `X-Signature` sur corps brut, comparaison à temps constant, idempotence | `services/commerce` |
| Secrets | `game-server/config/secrets.cfg` (convars `set` non répliquées, jamais `setr`), `.env` web hors dépôt | config |
| Abus admin | Permissions granulaires, journal d'audit immuable (`audit_logs`), double confirmation des opérations irréversibles | back-office |
| Manipulation économique | Détecteurs : transferts répétés, prix hors bornes, comptes récents à fort revenu | analytics |

## Règles de code
- Jamais `RegisterNetEvent` sans passer par le dispatcher RPC de `fw-core` (exceptions documentées).
- Jamais de convar `setr` pour une donnée secrète.
- Jamais de logique d'autorisation côté client ou NUI.
- Toute nouvelle opération financière : test d'idempotence + test de concurrence.
