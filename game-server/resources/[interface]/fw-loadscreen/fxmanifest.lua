fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-loadscreen'
description "Écran de chargement (HTML statique, sans build). Fermé par fw-core à l'apparition du personnage."
version '0.1.0'

-- Écran de chargement : affiché par le client dès la connexion, avant le démarrage des autres ressources.
loadscreen 'html/index.html'
-- Fermeture automatique à l'appel de ShutdownLoadingScreen() par fw-core ou fw-character.
-- Ne pas maintenir un second écran NUI après la fin du chargement natif.

files {
  'html/index.html',
  'html/style.css',
  'html/app.js',
  'html/fonts/*.woff2',
}
