fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-core'
description 'Noyau du framework : identité, sessions, registre, présence, RPC (serveur autoritatif)'
version '0.0.1'

dependencies {
  'oxmysql',
}

shared_scripts {
  'shared/config.lua',
}

client_scripts {
  'client/rpc.lua',
  'client/main.lua',
}

-- Serveur TypeScript compilé (D-101). Construire avec : npm run build (dans cette ressource).
server_scripts {
  'dist/server.js',
}
