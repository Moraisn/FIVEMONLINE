fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-missions'
description 'Missions de contact (moteur v0) : définitions dans la Gestion, déroulé validé et payé par fw-core.'
version '0.1.0'

dependencies { 'fw-core', 'fw-ui' }

client_scripts {
  'client/main.lua',
  'client/hostiles.lua',
  'client/island.lua',
}
