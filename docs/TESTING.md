# TESTING

## Niveaux
| Niveau | Outil | Exécutable ici | Contenu |
|---|---|---|---|
| Unitaire | `node --test` (TS natif) | **oui** — `npm test` | `packages/domain`, `services/commerce` |
| Intégration SQL | MariaDB en Docker + dépôts réels | non (pas de Docker/MariaDB sur ce poste) | registre, concurrence réelle, migrations |
| Serveur sans client | FXServer + scripts de commandes | non | RPC, sessions |
| En jeu (multijoueur) | 2+ clients FiveM réels | **non — manuel** | `tests/ingame/*.md` checklists |

## Matrice des scénarios obligatoires (brief §54)
| Scénario | Unitaire | Intégration | En jeu |
|---|---|---|---|
| Création de crew / invitation / grade | domaine crews ✅ | à faire | à faire |
| Achat collectif | registre ✅ | à faire | à faire |
| Départ du fondateur | crews ✅ (accès conservé) | à faire | à faire |
| Déconnexion du dernier membre → arrêt production | production ✅ | à faire | à faire |
| Reprise de production | production ✅ | à faire | à faire |
| Redémarrage pendant une production | production ✅ (fermeture au dernier battement) | à faire | à faire |
| Deux achats / retraits simultanés | registre ✅ (sérialisation en mémoire) | **requis** (verrous SQL réels) | — |
| Récompense attribuée plusieurs fois | registre ✅ (idempotence) | à faire | — |
| Accès après exclusion | crews ✅ | à faire | à faire |
| Commande Tebex reçue plusieurs fois | commerce ✅ (signature) / idempotence à faire | à faire | — |
| Remboursement / expiration abonnement | mapping d'événements ✅ | à faire | — |
| Duplication véhicule, redémarrage en mission, braquage, arrestation, évasion, passif, attaque hors guerre, restauration sauvegarde | à faire | à faire | à faire |

✅ = test écrit **et exécuté** (voir PROGRESS.md pour le dernier résultat).
