fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-admin'
description "Menu staff (repris du menu staff de Vision, D-114) : joueurs, sanctions, reports, outils. Toutes les actions sont vérifiées par fw-core (permissions staff en base)."
version '0.1.0'

dependencies { 'fw-core', 'fw-ui', 'fw-vui' }

client_scripts {
  'client/util.lua',
  'client/tools.lua',
  'client/tools2.lua',
  'client/menu.lua',
}
