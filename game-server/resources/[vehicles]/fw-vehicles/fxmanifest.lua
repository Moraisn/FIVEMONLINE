fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-vehicles'
description 'Véhicules : concession, garages, rangement, verrouillage. Données et règles : fw-core (Gestion → Véhicules).'
version '0.1.0'

dependencies { 'fw-core', 'fw-ui', 'fw-vui' }

client_scripts {
  'client/main.lua',
}
