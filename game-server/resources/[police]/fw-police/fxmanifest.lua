fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-police'
description 'Police PNJ (directeur v0) : le serveur décide des incidents et du nombre d’agents ; le client hôte fait apparaître et pilote les unités. Arrestation et prison (D-013).'
version '0.1.0'

dependencies { 'fw-core', 'fw-ui' }

client_scripts {
  'client/units.lua',
  'client/crimes.lua',
  'client/radar.lua',
  'client/roadblock.lua',
  'client/raid.lua',
  'client/patrol.lua',
  'client/jail.lua',
}
