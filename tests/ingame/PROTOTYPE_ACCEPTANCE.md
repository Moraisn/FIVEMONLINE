# Critères d'acceptation — Premier prototype jouable (brief §59)

Exécution : **2 clients FiveM réels** + FXServer + MariaDB. Aucun critère n'est coché tant qu'il n'a pas été observé en jeu.
Colonne « Preuve » : capture, extrait de log ou requête SQL montrant le résultat.

| # | Étape | Critère d'acceptation | Vérification | Statut |
|---|---|---|---|---|
| 1 | Deux joueurs se connectent | Deux `user_accounts` distincts, deux `game_sessions` ouvertes | SQL | ☐ |
| 2 | Création des personnages | Créateur NUI ; apparence persistée ; nom unique refusé en doublon | en jeu + SQL | ☐ |
| 3 | A crée un crew | Crew créé, coût prélevé (tx `crew.create` vers SINK), A = Fondateur | SQL `ledger_entries` | ☐ |
| 4 | A invite B | Invitation visible par B, acceptée ; B = Recrue | en jeu | ☐ |
| 5 | Compte collectif | Solde du crew visible par A et B selon permissions | en jeu | ☐ |
| 6 | Première mission | Mission démarrée, objectifs synchronisés, réussite calculée serveur | en jeu + logs | ☐ |
| 7 | Récompense | Crédit unique ; rejouer l'événement de fin ne crédite pas deux fois | SQL (idempotency_key) | ☐ |
| 8 | Véhicule collectif | Acheté sur la banque du crew, `owner_type = CREW` ; B peut le sortir | en jeu + SQL | ☐ |
| 9 | Première entreprise | Achetée par le crew (`businesses.crew_id`), gérable par un membre autorisé | en jeu | ☐ |
| 10 | Approvisionnement | Mission d'approvisionnement → `supplies` augmente | SQL | ☐ |
| 11 | Production | Stock augmente au rythme configuré pendant la période active | tableau de bord | ☐ |
| 12 | Fondateur se déconnecte | B garde l'accès véhicule/entreprise ; la période reste ouverte | SQL `crew_activity_periods` | ☐ |
| 13 | Dernier membre se déconnecte | Période fermée (`last_member_left`) ; aucune production ensuite | SQL | ☐ |
| 14 | Reconnexion | Nouvelle période ouverte ; production reprend ; temps hors-ligne non compté | SQL + tableau de bord | ☐ |
| 15 | Intervention policière | Mission déclenche des étoiles serveur ; PNJ police engagés, aucun policier natif | en jeu | ☐ |
| 16 | Réussite / échec | Les deux issues mènent à un état cohérent (arrestation/évasion ou fuite) | en jeu | ☐ |
| 17 | Redémarrage serveur | Après `restart` brutal : soldes, crew, véhicules, stocks identiques ; périodes fermées au dernier battement | SQL avant/après | ☐ |

**Base déjà vérifiée hors jeu (tests unitaires, `npm test`)** : règles des étapes 7, 12, 13, 14, 17 (production) et 3, 4, 8, 12 (crews/propriété) au niveau du domaine. Cela ne valide pas leur comportement en jeu.
