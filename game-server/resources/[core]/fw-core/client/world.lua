-- Météo et heure synchronisées (Gestion → Météo et heure, commandes /weather /time /freezetime /blackout).
-- Référence diffusée par le serveur (GlobalState) ; l'heure courante est calculée avec l'heure réseau commune.
-- STATUT : écrit, non testé en jeu.

local clock = GlobalState['fw:world:clock']
local weather = nil

local function applyConfig(v)
  if type(v) ~= 'table' then return end
  if v.weather and v.weather ~= weather then
    weather = v.weather
    SetWeatherTypeOvertimePersist(weather, 15.0)
  end
  SetArtificialLightsState(v.blackout == true)
  SetArtificialLightsStateAffectsVehicles(false)
end

applyConfig(GlobalState['fw:cfg:world'])
AddStateBagChangeHandler('fw:cfg:world', 'global', function(_, _, v) applyConfig(v) end)
AddStateBagChangeHandler('fw:world:clock', 'global', function(_, _, v) clock = v end)

CreateThread(function()
  while true do
    if type(clock) == 'table' then
      local minutes = (clock.hour or 12) * 60 + (clock.minute or 0)
      if not clock.frozen then
        local elapsed = math.max(0, GetCloudTimeAsInt() - (clock.at or 0))
        minutes = minutes + math.floor(elapsed / 60 * (clock.rate or 2))
      end
      minutes = minutes % 1440
      NetworkOverrideClockTime(minutes // 60, minutes % 60, 0)
    end
    if weather then
      SetWeatherTypeNowPersist(weather)
      SetOverrideWeather(weather)
    end
    Wait(2000)
  end
end)
