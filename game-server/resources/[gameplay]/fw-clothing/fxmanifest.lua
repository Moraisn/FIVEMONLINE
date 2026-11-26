fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-clothing'
description 'Magasins de vêtements (catalogue Vision). Achat, prix et lieux : fw-core (Gestion → Vêtements).'
version '0.1.0'

dependencies { 'fw-core', 'fw-ui' }

client_scripts {
  'client/main.lua',
}
