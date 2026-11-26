# DATABASE

MariaDB ≥ 10.11 (InnoDB, utf8mb4). Migrations : `database/migrations/NNNN_*.sql` (additives ; voir DEPLOYMENT). **0001 écrite, non exécutée sur une base réelle.**

## Domaines (migration 0001)
| Domaine | Tables | Invariants clés |
|---|---|---|
| Identité | `user_accounts`, `account_identifiers`, `sanctions`, `game_sessions` | un identifiant (kind,value) → un seul compte ; IP jamais stockée en clair |
| Personnages | `characters`, `character_skills` | (account, slot) unique ; nom complet unique |
| Crews | `crews`, `crew_roles`, `crew_members`, `crew_membership_history`, `crew_invitations` | `crew_members.character_id` PK ⇒ un seul crew (D-007) ; le crew ne référence son fondateur que pour l'affichage, l'accès passe par les rôles |
| Activité | `crew_activity_periods`, `server_heartbeat` | une seule période ouverte par crew (colonne générée unique `open_marker`) |
| Registre | `ledger_accounts`, `ledger_transactions`, `ledger_entries` | Σ écritures par tx = 0 ; `balance ≥ 0` sauf MINT ; `idempotency_key` unique |
| Gouvernance | `crew_spend_approvals`, `crew_spend_approval_votes` | un vote par membre |
| Biens | `vehicles`, `properties`, `businesses` | propriété `(owner_type, owner_id)` ; plaque unique ; entreprises → crew |
| Police | `police_heat` | valeur + date ; décroissance calculée à la lecture |
| Audit | `audit_logs` | ajout seul (pas d'UPDATE/DELETE applicatif) |
| Commerce | `commerce_webhook_events`, `entitlements`, `entitlement_deliveries` | webhook traité une fois ; (transaction, produit) unique ; (droit, action) unique |

## ERD (simplifié)
```mermaid
erDiagram
  user_accounts ||--o{ account_identifiers : has
  user_accounts ||--o{ characters : owns
  user_accounts ||--o{ sanctions : receives
  user_accounts ||--o{ game_sessions : opens
  user_accounts ||--o{ entitlements : holds
  entitlements ||--o{ entitlement_deliveries : queued
  characters ||--o| crew_members : "member of (0..1)"
  crews ||--o{ crew_members : has
  crews ||--o{ crew_roles : defines
  crew_roles ||--o{ crew_members : assigns
  crews ||--o{ crew_activity_periods : active_during
  crews ||--o{ businesses : owns
  crews ||--o{ crew_spend_approvals : requests
  ledger_transactions ||--|{ ledger_entries : contains
  ledger_accounts ||--o{ ledger_entries : affected
```
`ledger_accounts`, `vehicles`, `properties`, `police_heat` utilisent une clé polymorphe `(owner_type, owner_id)` vers `characters` ou `crews` (pas de clé étrangère SQL possible → vérifiée par les services, testée).

## Prochaines migrations
0002 missions (`missions`, `mission_instances`, `mission_participants`), 0003 police (`wanted_events`, `arrests`, `prison_sentences`), 0004 marché (`market_orders`, `contracts`, `contract_escrows`), 0005 diplomatie/guerres/territoires, 0006 progression (succès, collections, récompenses).

## Archivage
`ledger_entries` et `audit_logs` : partitionnement par mois envisagé au-delà de 50 M lignes ; archivage froid > 18 mois (jamais de suppression sans procédure).
