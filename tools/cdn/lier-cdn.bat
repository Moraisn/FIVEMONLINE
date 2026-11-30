@echo off
rem Relie le dossier d'images (cdn-mirror) a la ressource fw-cdn : FXServer n'autorise la lecture que dans le
rem dossier de la ressource. Cree une jonction (aucune copie). A faire une fois (deja fait sur ce PC).
cd /d "%~dp0..\.."
if exist "game-server\resources\[core]\fw-cdn\files" (
  echo Deja relie.
) else (
  mklink /J "game-server\resources\[core]\fw-cdn\files" "%CD%\cdn-mirror"
)
pause
