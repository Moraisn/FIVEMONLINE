fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'fw-phone-bridge'
description 'Pont entre le framework et LB Phone (exports documentés uniquement, aucun fichier escrow modifié)'
version '0.0.1'

dependencies { 'fw-core' }

server_scripts { 'server/bridge.lua' }
client_scripts { 'client/apps.lua' }

-- Les fichiers lbphone/*/fw.lua ne sont PAS chargés ici : ils sont copiés dans lb-phone/*/custom/frameworks/
-- par le script de déploiement (voir docs/INTEGRATIONS.md).
