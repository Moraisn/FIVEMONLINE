# GAME_DESIGN

## 1. Piliers
1. **Empire collectif** — le crew (1–30) est l'entité centrale, persistante, indépendante de son fondateur.
2. **Liberté GTA** — monde ouvert commun, PvP encadré, pas d'obligation RP.
3. **Économie vivante** — marché libre entre crews, commerces PNJ en filet de sécurité.
4. **Police mémorable** — étoiles immédiates + surveillance persistante, 100 % PNJ.
5. **Progression sur des mois** — plusieurs styles de jeu, aucun chemin unique.

## 2. Boucle principale
Mission/activité → argent + XP + réputation → investissement (véhicule, entreprise, propriété) → production (quand ≥1 membre actif) → approvisionnement / vente (missions) → risque police / rivaux en guerre → réinvestissement, diplomatie, territoire.

## 3. Progression individuelle
- Niveau 1–200 (courbe XP : `xp(n) = 800·n^1.6`, ≈ 3 mois à 2 h/j pour 100). Paramètre dans `shared-config/economy.json`.
- Compétences par style : **Pilotage**, **Combat**, **Logistique**, **Négoce**, **Discrétion**, **Ingénierie**. Gain par usage, plafonds souples, bonus modestes (≤ 10 %) pour ne pas créer d'écart de puissance PvP.
- Réputation de contacts PNJ (débloque missions), succès, collections, récompenses quotidiennes/hebdomadaires (objectifs variés, jamais « faire 50 fois X »).

## 4. Crews
- Création : coût fixe (puits monétaire), nom/tag uniques, logo, couleurs.
- Grades par défaut : Fondateur, Bras droit, Responsable financier, Responsable des entreprises, Responsable logistique, Membre, Recrue — tous renommables ; permissions par grade (liste dans `packages/domain/src/crews/permissions.ts`).
- **Plafonds** : chaque grade a un plafond de dépense par transaction et par 24 h. Au-delà d'un seuil crew (par défaut 25 % du solde ou 500 000 $), une **validation collective** est requise (N approbations de grades autorisés, N configurable, expiration 24 h).
- **Succession** : si le fondateur est inactif 30 jours, le Bras droit le plus ancien peut lancer une procédure de succession (préavis 7 jours, notification ; annulée si le fondateur se connecte). Sans Bras droit : vote des membres actifs. Jamais de transfert silencieux.
- **Départ/exclusion** : perte immédiate des accès collectifs (vérifiés serveur à chaque opération, sessions de garage/entreprise ouvertes révoquées). Le patrimoine personnel est conservé.
- **Dissolution** : uniquement par le fondateur (ou succession), délai 72 h ; actifs du crew revendus au prix de rachat PNJ (50 %) et répartis selon une règle choisie à la création (par défaut : banque crew → fondateur… **à valider**, alternative : répartition au prorata des contributions).

## 5. Entreprises et production
- Moteur générique : un type = config (prix, intérieur, intrants, extrants, taux, capacité, améliorations, risques, missions associées).
- Production : `taux × temps_actif` borné par les intrants et la capacité (D-008/D-103). Non multipliée par le nombre de membres.
- Boucle laboratoire : approvisionner (mission ou achat PNJ cher) → produire → stocker (risque de descente croissant avec le stock et la surveillance) → vendre (mission de livraison, PNJ ou marché inter-crews).
- Boîte de nuit : popularité (décroît, remontée par missions de promotion, événements, DJ), revenus de fréquentation, espace social ouvert aux autres joueurs, accès privé/public.

## 6. Police (PNJ)
- **Étoiles 0–5** serveur (D-107) : 1 patrouille locale, 2 renforts, 3 plusieurs unités + hélico possible, 4 unités tactiques, 5 intervention maximale. Désengagement : sortir de la zone de recherche et rester hors ligne de vue pendant un délai dépendant du niveau.
- **Surveillance** (0–1000) par joueur et par crew, décroissance progressive ; seuils déclenchant contrôles, enquêtes, interceptions, descentes. Une descente ne peut jamais saisir plus de 30 % d'un stock ni toucher une même entreprise plus d'une fois par 48 h (protection anti-blocage).
- Directeur serveur : regroupe les suspects proches en **incidents** partagés, alloue un budget global/zone d'unités (`packages/domain/src/police/dispatch.ts`).

## 7. Mort, arrestation, prison
- Mort : frais médicaux (base + % plafonné du cash porté), perte des marchandises de mission si la mission le prévoit, réapparition à l'hôpital le plus proche hors zone de combat ; protection anti-spawn-kill 10 s (invulnérable et ne peut pas tirer).
- Arrestation (menotté au sol / véhicule immobilisé) : amende + saisie marchandises de mission, peine = f(étoiles) : 3 à 12 min réelles.
- Prison : activités (travail rémunéré faible, salle de sport → compétence, trafic interne), **évasion** = mission (solo difficile ou aide extérieure du crew), réussite → étoiles 3 + surveillance accrue, échec → +50 % de peine restante.

## 8. PvP et mode passif
- Mode passif : activation 15 s hors combat (aucun dégât reçu/infligé depuis 30 s), désactivation 5 s ; impossible en mission contestée, en guerre active pour un membre d'un crew belligérant, avec marchandises contestées. En passif : collisions fantômes avec non-passifs, pas d'armes, pas de conduite agressive (dommages véhicules annulés), pas d'accès aux zones stratégiques.
- Zones sécurisées (hôpitaux, QG, prisons) : armes désactivées.
- Anti-harcèlement : un joueur tué 3 fois par le même agresseur en 10 min reçoit l'option « ignorer » (passif forcé 5 min sans délai) ; l'agresseur gagne de la surveillance.

## 9. Guerres entre crews — PROPOSITION (D-110, validation requise)
1. **Éligibilité** : les deux crews niveau ≥ 5 ; écart de taille (membres actifs 14 j) ≤ ×3, sinon le plus petit peut refuser sans pénalité ; cooldown 7 j entre deux guerres des mêmes crews ; un crew ne peut subir qu'une guerre à la fois.
2. **Déclaration** : coût (puits) proportionnel au patrimoine de l'attaquant ; préavis 24 h (préparation).
3. **Acceptation** : la cible accepte (enjeux équilibrés) ou refuse en payant un **tribut** plafonné (2 % de sa banque) — sinon guerre imposée avec enjeux réduits.
4. **Fenêtres d'attaque** : 2 fenêtres de 2 h/jour choisies par le défenseur sur une liste ; hors fenêtre, aucune attaque d'entreprise (D-009).
5. **Protection hors-ligne** : si aucun membre défenseur n'est connecté, les entreprises sont **inattaquables** (cohérent avec D-008) ; la guerre est mise en pause.
6. **Objectifs** : capture de cargaisons, sabotage temporaire de production (max 6 h), contrôle de zone ; score.
7. **Plafond de pertes** : une guerre ne peut faire perdre plus de 10 % de la valeur des stocks et 0 % des biens permanents (entreprises, propriétés, véhicules jamais saisis).
8. **Fin** : durée max 72 h, cessez-le-feu, traité (indemnité négociée via contrat sous séquestre), historique public.

## 10. Diplomatie et territoires
Relations : neutre, alliée, partenaire, rivale, en guerre, cessez-le-feu. Effets : alliés sans dégâts mutuels par défaut, partenaires = frais de marché réduits, rivaux = missions contestées dédiées. Influence par quartier (activités, investissements), décroissante, avantage plafonné (≤ 5 % sur ventes locales) ; pas de monopole : décroissance plus rapide au-delà de 60 % d'influence.

## 11. Marché libre
Ordres d'achat/vente de marchandises, contrats (transport, protection, service) avec **séquestre** (fonds bloqués sur un compte escrow du registre, libérés à la livraison ou arbitrés). Frais de transaction 2–5 % (puits). Les PNJ achètent à prix plancher et vendent à prix plafond : le marché joueur est toujours plus intéressant entre ces bornes.

## 12. Premier parcours
Écran de chargement → cinématique d'arrivée (aéroport LSIA) → créateur → mission tutoriel (contact PNJ, livraison, première étoile de police) → présentation téléphone → création ou recherche de crew → première entreprise accessible en 3–5 h de jeu solo.
