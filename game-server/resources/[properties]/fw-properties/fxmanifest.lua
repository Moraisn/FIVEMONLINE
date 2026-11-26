fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-properties'
description 'Propriétés (maisons, appartements, planques, bunkers, labos) et tableau des gros braquages. Règles et données : fw-core (Gestion → Propriétés, Gros braquages).'
version '0.1.0'

dependencies { 'fw-core', 'fw-ui' }

client_scripts {
  'client/main.lua',
}
