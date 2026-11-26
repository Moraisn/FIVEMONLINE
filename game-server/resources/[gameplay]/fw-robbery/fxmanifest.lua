fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-robbery'
description 'Braquages (supérettes, bijouteries…) : lieux configurés dans la Gestion, déroulé validé par fw-core.'
version '0.1.0'

dependencies { 'fw-core', 'fw-ui' }

client_scripts {
  'client/main.lua',
}
