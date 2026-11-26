-- Flux de session côté client : liste des personnages → sélection → apparition.
-- Sans interface (fw-ui à venir) : sélection automatique du personnage unique ; création via /fwcreate en dev.
-- STATUT : écrit, non testé en jeu. Requiert que `spawnmanager` ne soit PAS démarré.

FW.Character = nil

local function spawnAt(pos, appearance)
  DoScreenFadeOut(500)
  while not IsScreenFadedOut() do Wait(0) end

  local ped = FW.Appearance.Apply(appearance)
  RequestCollisionAtCoord(pos.x, pos.y, pos.z)
  SetEntityCoordsNoOffset(ped, pos.x, pos.y, pos.z, false, false, false)
  NetworkResurrectLocalPlayer(pos.x, pos.y, pos.z, pos.heading or 0.0, 0, false)
  ped = PlayerPedId()
  SetEntityHeading(ped, pos.heading or 0.0)
  ClearPedTasksImmediately(ped)
  local deadline = GetGameTimer() + 5000
  while not HasCollisionLoadedAroundEntity(ped) and GetGameTimer() < deadline do Wait(0) end
  FreezeEntityPosition(ped, false)
  SetEntityVisible(ped, true, false)

  ShutdownLoadingScreen()
  ShutdownLoadingScreenNui()
  DoScreenFadeIn(800)
  TriggerEvent('fw:client:spawned', FW.Character)
end

function FW.SelectCharacter(id)
  local res = FW.Rpc('character.select', { id = id })
  if not res.ok then
    print(('[fw-core] sélection refusée : %s'):format(tostring(res.data)))
    return false
  end
  FW.Character = res.data
  spawnAt(res.data.position, res.data.appearance)
  return true
end

local function boot()
  while not NetworkIsSessionStarted() do Wait(100) end
  -- Gel en attendant le personnage (évite de marcher dans le vide pendant le chargement).
  FreezeEntityPosition(PlayerPedId(), true)
  local res = FW.Rpc('character.list', {})
  if not res.ok then
    print(('[fw-core] liste des personnages indisponible : %s'):format(tostring(res.data)))
    return
  end
  if #res.data == 0 then
    if GetResourceState('fw-character') == 'started' then
      TriggerEvent('fw:client:needsCharacter') -- le créateur gère l'écran de chargement et les fondus
    else
      ShutdownLoadingScreen()
      ShutdownLoadingScreenNui()
      DoScreenFadeIn(500)
      print('[fw-core] aucun personnage et fw-character absent. En dev : /fwcreate Prénom Nom [f]')
    end
    return
  end
  FW.SelectCharacter(res.data[1].id)
end

CreateThread(boot)

AddEventHandler('fw:client:characterCreated', function(id)
  FW.SelectCharacter(id)
end)
