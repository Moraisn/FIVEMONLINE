@echo off
rem Instance MariaDB 12.2 dédiée à MERIDIAN (port 3307, données dans database\local, non versionnées).
rem Ne touche pas au MySQL de XAMPP (port 3306) utilisé par Vision.
"C:\Program Files\MariaDB 12.2\bin\mysqld.exe" "--defaults-file=%~dp0local\mariadb-data\my.ini" --console
