fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-loadscreen'
description "Écran de chargement (HTML statique, sans build). Fermé par fw-core à l'apparition du personnage."
version '0.1.0'

-- Écran de chargement : affiché par le client dès la connexion, avant le démarrage des autres ressources.
loadscreen 'html/index.html'
-- Fermeture manuelle : c'est fw-core (spawn.lua) ou fw-character qui appellent ShutdownLoadingScreenNui(),
-- une fois le personnage prêt. Sans ça, l'écran disparaîtrait avant le chargement du personnage.
loadscreen_manual_shutdown 'yes'

files {
  'html/index.html',
  'html/style.css',
  'html/app.js',
  'html/fonts/*.woff2',
}
