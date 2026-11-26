FW = FW or {}

FW.Config = {
  -- Intervalle d'envoi de l'activité joueur (anti-AFK), en ms. Le serveur décide de l'état AFK.
  activityReportInterval = 60000,
  -- Distance minimale de déplacement (m) considérée comme activité.
  activityMinMove = 2.0,
  -- Neutralisation du système de police natif (D-107).
  disableNativeWanted = true,
  -- Cinématique d'arrivée à la première apparition de la session (client/arrival.lua).
  arrivalCinematic = true,
}
