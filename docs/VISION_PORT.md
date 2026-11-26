# Portage des interfaces Vision (D-114) — menu Échap, menu staff, Gestion, boutique

Vision (`C:\Users\willi\Desktop\vision`) est le serveur RP des porteurs du projet ; ils détiennent les droits sur son code. Objectif : **même interface que Vision**, adaptée à notre base (fw-core, registre en partie double, crews, police PNJ). Rien de ce qui est « métier RP » (jobs, entreprises, factions, farms, illégal RP…) n'est repris.

## 1. Inventaire (relevé le 2026-11-26)

| Bloc Vision | Interface | Logique jeu | Taille | Dépendances |
|---|---|---|---|---|
| Menu Échap | `VisionV2-interface/src/features/escapeMenu` (51 fichiers) | `core/plugins/015_Features/client/escapemenu.lua` | ~5 500 + 380 lignes | carte, options natives, multicharacter, boutique, report |
| Menu staff (F10…) | ressource **VUI** (`resources/[others]/VUI`, menus type RageUI en NUI, auteur Vision) | `client/staff/menu/*` (31 fichiers), `server/staff/*` | ~2 400 (VUI) + ~9 000 lignes | `VFW.Admin`, permissions par compte, reports, warns, bans, noclip, gamertags, freecam |
| Gestion | `src/features/serverGestion` (287 fichiers) | `client/staff/gestion/*` (75), `server/staff/gestion/*` (51), `modules/configManager` | ~47 000 + ~20 000 lignes | ConfigManager (config en base éditable à chaud) |
| Boutique | `escapeMenu/components/*`, `boutiquePanel`, `Store*`, `StoreShowcase` | `client/CBoutique.lua`, `server/boutique/*` (Tebex), `server/staff/store_*` | ~3 000 lignes | VCoins, premium, Tebex |

## 2. Périmètre

**Repris** (adapté) :
- Menu Échap : carte, options, personnage, report, accès boutique.
- Menu staff (VUI) : joueurs (en ligne / hors ligne), fiche joueur (téléporter, rejoindre, ramener, geler, spectate, soigner, kick, warn, ban, argent via registre, crew), reports, sanctions/bans, outils (noclip, gamertags, coordonnées, freecam), staff en ligne.
- Gestion : joueurs, permissions/grades staff, logs, économie (lecture du registre + paramètres), boutique, premium, images, identité serveur, écran de chargement, fonctionnalités (feature flags), météo/heure, crews, blips, webhooks.
- Boutique : vitrine, packs, premium, monnaie premium — **contenu soumis à D-017** (voir §4).

**Non repris** : jobs, entreprises Vision, factions, illégal RP, farms, grossistes, intérim, auto-école, mécano, EMS, bourse, supply, ascenseurs, catalogues de magasins RP, items/inventaire (pas encore d'inventaire chez nous), DJ, coffres, IPL d'events, map editor.

## 3. Adaptation à notre base (non négociable, CLAUDE.md)

- **Serveur autoritatif** : chaque action staff passe par une route RPC `admin.*` / `gestion.*` de fw-core (schéma strict, rate-limit) avec **vérification de permission côté serveur** — jamais un `TriggerServerEvent` libre comme chez Vision.
- **Permissions staff en base** (migration additive `0003`) : `staff_roles` (nom, rang, permissions JSON), `account_staff_role` ; permissions granulaires reprenant les clés Vision (`boutique`, `gestion.players`, `ban`…). Super-admin = ACE `fw.admin` (déjà dans `server.cfg`).
- **Argent** : don/retrait staff = écriture du registre (`Post`) depuis/vers le compte système `MINT`/`SINK`, avec clé d'idempotence et audit. Jamais d'édition de solde.
- **Config à chaud** (équivalent ConfigManager) : table `server_config` (clé, JSON, version, auteur, date), historique conservé, diffusion aux clients par State Bag global / événement ; écriture réservée aux permissions `gestion.*`.
- **Audit** : toute action staff écrite dans `audit_logs` (acteur, cible, avant/après).
- **Ressources** : `fw-admin` (serveur TS dans fw-core ou ressource dédiée + client Lua), `fw-vui` (copie de VUI), écrans Échap / Gestion / boutique dans fw-ui (`src/vision/`).
- **Boutique** : aucune livraison sans paiement Tebex vérifié (webhook signé, D-105) ; aucun bouton d'achat actif tant que V-5 (conditions Cfx/Rockstar/Tebex) n'est pas levé.

## 4. Décisions à valider

1. **Contenu de la boutique** : Vision vend armes et véhicules contre des VCoins. D-017 : « avantages autorisés sans déséquilibre compétitif ». En PvP, vendre des armes contredit D-017.
2. **« Gérer le serveur par le menu »** : périmètre (configuration à chaud, annonces, redémarrage programmé, démarrage/arrêt de ressources, console).
3. **Ordre de portage.**

## 5. Avancement
- **Phase 1 (2026-11-26)** : notifications, menu Échap (accueil), fw-vui, staff (grades en base, 21 routes, fw-admin F10, /report) — code écrit, vérifié en navigateur pour les écrans fw-ui ; rien testé en jeu.

## 6. Phases proposées

1. Menu Échap (sans boutique active) + VUI + menu staff « joueurs / sanctions / outils » + permissions en base.
2. Gestion : socle (layout, permissions, logs, joueurs, config à chaud), puis frames retenues une par une.
3. Boutique (après décisions §4 et V-5).
