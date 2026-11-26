fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-vui'
description 'Menus en liste (type RageUI) repris de VUI, ressource Vision (D-114) : menu staff et futurs menus'
version '0.1.0'

ui_page 'web/dist/index.html'

files {
  'web/dist/index.html',
  'web/dist/assets/*',
  'web/dist/assets/banners/*.webp',
  'web/dist/assets/icons/*',
  'web/dist/assets/sounds/*.mp3',
}

client_scripts {
  'callbacks.lua',
  'keybinds.lua',
  'vui.lua',
}
