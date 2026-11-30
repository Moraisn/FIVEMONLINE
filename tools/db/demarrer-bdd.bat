@echo off
rem Demarre la base de donnees du jeu (MariaDB 12.2, port 3307, base "meridian").
rem Ce n'est PAS le MySQL de XAMPP (port 3306) : les deux peuvent tourner en meme temps.
rem Laisser cette fenetre ouverte : la fermer arrete la base. Pour l'arreter proprement : Ctrl+C.
title Base de donnees MERIDIAN (port 3307)
cd /d "%~dp0..\.."
"C:\Program Files\MariaDB 12.2\bin\mysqld.exe" "--defaults-file=%CD%\database\local\mariadb-data\my.ini" --console
pause
