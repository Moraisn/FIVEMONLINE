@echo off
rem Reconstruit tout ce que le jeu charge : serveur (fw-core), ecrans (fw-ui), menus VUI, applis telephone.
rem Ensuite : "refresh" puis "ensure <ressource>" dans la console FiveM, ou redemarrer le serveur.
title Build MERIDIAN
cd /d "%~dp0.."
call npm run build
if errorlevel 1 (
  echo.
  echo ECHEC du build : lire les erreurs ci-dessus.
) else (
  echo.
  echo Build termine : fw-core, fw-ui, fw-vui et applis telephone sont a jour.
)
pause
