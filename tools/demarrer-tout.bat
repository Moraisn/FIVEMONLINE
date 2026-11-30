@echo off
rem Demarre ce dont le serveur FiveM a besoin, chacun dans sa fenetre (a laisser ouvertes) :
rem   1. la base de donnees du jeu (MariaDB, port 3307)
rem   2. le serveur d'images des ecrans (cdn-mirror, port 4180)
rem Ensuite : lancer le serveur FiveM (txAdmin ou game-server\start-dev.cmd).
cd /d "%~dp0.."
start "Base de donnees MERIDIAN (3307)" "C:\Program Files\MariaDB 12.2\bin\mysqld.exe" "--defaults-file=%CD%\database\local\mariadb-data\my.ini" --console
start "Images MERIDIAN (4180)" python -m http.server 4180 --bind 127.0.0.1 --directory "%CD%\cdn-mirror"
echo Base de donnees et images lancees dans deux fenetres. Laissez-les ouvertes, puis demarrez le serveur FiveM.
timeout /t 5
