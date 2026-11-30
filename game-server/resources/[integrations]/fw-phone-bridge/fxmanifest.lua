fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-phone-bridge'
description 'Pont entre le framework et LB Phone (exports documentés uniquement, aucun fichier escrow modifié)'
version '0.1.0'

dependencies { 'fw-core' }

server_scripts { 'server/bridge.lua' }
client_scripts { 'client/apps.lua' }

-- Applications du téléphone (D-125) : page construite par `npm --prefix ui run build`.
files { 'ui/dist/*.html', 'ui/dist/assets/*', 'ui/dist/icons/*' }

-- Les fichiers lbphone/*/fw.lua ne sont PAS chargés ici : ils sont copiés dans lb-phone/*/custom/frameworks/
-- par le script de déploiement (voir docs/INTEGRATIONS.md).
