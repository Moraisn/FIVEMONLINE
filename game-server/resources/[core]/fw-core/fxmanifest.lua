fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-core'
description 'Noyau du framework : identité, sessions, personnages, registre, crews, présence, RPC (serveur autoritatif)'
version '0.1.0'

dependencies {
  'oxmysql',
}

shared_scripts {
  'shared/config.lua',
}

client_scripts {
  'client/rpc.lua',
  'client/appearance.lua',
  'client/arrival.lua',
  'client/spawn.lua',
  'client/main.lua',
  'client/world.lua',
  'client/devtools.lua',
}

-- Serveur TypeScript compilé (D-101). Construire avec : npm install && npm run build (dans cette ressource).
server_scripts {
  'dist/server.js',
}
