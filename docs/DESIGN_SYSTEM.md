# DESIGN_SYSTEM

## Direction : « Nocturne » (proposition)
Los Santos la nuit vu par un studio de motion design : fonds verre fumé, lumière néon unique par contexte, typographie éditoriale large, données en monospace. Éviter : panneaux gris d'admin, bleu « Bootstrap », coins arrondis génériques, icônes stock surabondantes.

## Tokens (`packages/design-system/tokens.json`)
- Couleurs : `ink-950 #07080C` (fond), `ink-900 #0E1017`, `ink-700 #232736`, `paper #F2F0EA` (texte), `muted #8A8FA3`, `signal #FF3D6E` (accent principal, « néon »), `cash #3DFFB1` (argent), `heat #FFB23D` (surveillance), `police-red #FF2E3A`, `police-blue #2E7BFF`. Accent de crew injecté dynamiquement (`--crew-accent`).
- Surfaces : `glass` = `rgba(14,16,23,0.72)` + `backdrop-filter: blur(18px)` (désactivable : perf/accessibilité).
- Typographie : titres **Space Grotesk** (OFL), texte **Inter** (OFL), chiffres **JetBrains Mono** (OFL). Échelle 12/14/16/20/28/40/64.
- Rayons : 2 px (données), 10 px (cartes). Bordures 1 px `rgba(255,255,255,0.08)`.
- Mouvement : durées 120/220/420 ms ; courbe `cubic-bezier(0.2, 0.8, 0.2, 1)` ; entrées par masque + translation 12 px ; `prefers-reduced-motion` et option in-game « animations réduites » → fondus seuls.

## Règles
- HUD lisible en combat : contraste ≥ 4.5:1, aucun flou derrière les chiffres critiques, zones sûres 16:9 et ultrawide (contenu ancré dans une zone 16:9 centrée, décor étendu).
- Focus NUI : une seule pile de focus gérée par `fw-ui` (`SetNuiFocus` centralisé), `Échap`/`Retour` ferme toujours, aucune interface ne garde le focus après une erreur.
- Manette : navigation spatiale par grille, indicateurs de touche dynamiques (clavier/manette).
- Composants : `Panel`, `Stat`, `Money`, `WantedStars`, `HeatMeter`, `Toast`, `RadialMenu`, `Tabs`, `List`, `ConfirmHold` (maintien pour actions irréversibles).
- Partagé avec le site (Next.js) via `packages/design-system`.
