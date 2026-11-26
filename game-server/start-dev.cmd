@echo off
rem Démarrage du serveur de développement MERIDIAN.
rem Prérequis : MariaDB MERIDIAN (port 3307) lancé — voir docs/DEPLOYMENT.md ; builds faits (npm run build:core, build:ui).
rem OneSync se règle ici (ConVar interne : ignorée dans server.cfg).
cd /d "%~dp0"
"..\fxserver\FXServer.exe" +set onesync on +exec config/server.cfg
