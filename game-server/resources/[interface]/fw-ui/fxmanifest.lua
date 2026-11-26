fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-ui'
description 'Interface NUI commune (HUD, notifications, menus) — React/Vite/Tailwind/Motion'
version '0.1.0'

dependencies { 'fw-core' }

ui_page 'web/dist/index.html'

files {
  'web/dist/index.html',
  'web/dist/assets/*',
}

client_scripts {
  'client/focus.lua',
  'client/main.lua',
}
