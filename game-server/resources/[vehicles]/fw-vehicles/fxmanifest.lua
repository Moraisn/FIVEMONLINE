fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-vehicles'
description 'Véhicules : concession, garages, rangement, verrouillage. Données et règles : fw-core (Gestion → Véhicules).'
version '0.2.0'

dependencies { 'fw-core', 'fw-ui' }

client_scripts {
  'client/props.lua',
  'client/main.lua',
  'client/customs.lua',
  'client/dealer.lua',
}
