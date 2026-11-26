fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-character'
description 'Créateur de personnage (scène, caméras, aperçu en direct) — interface dans fw-ui'
version '0.1.0'

dependencies { 'fw-core', 'fw-ui' }

client_scripts {
  'client/creator.lua',
}
