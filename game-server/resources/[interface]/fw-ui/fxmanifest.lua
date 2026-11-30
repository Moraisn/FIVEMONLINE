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
  'web/dist/vision-assets/**/*',
}

client_scripts {
  'client/focus.lua',
  'client/main.lua',
  'client/vision.lua',
  'client/escape.lua',
  'client/gestion.lua',
  'client/inventory.lua',
  'client/catalogue.lua',
  'client/banking.lua',
  'client/crew.lua',
  'client/context.lua',
  'client/death.lua',
  'client/properties.lua',
  'client/vehicles.lua',
  'client/missioninfo.lua',
  'client/minigame.lua',
}
