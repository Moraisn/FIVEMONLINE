-- Créateur de personnage : scène, caméras, aperçu en direct sur le ped, envoi au serveur.
-- Le joueur est dans une instance privée (routing bucket attribué par fw-core) tant qu'aucun personnage n'est chargé.
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local ui = exports['fw-ui']

local STAGE = { x = -1037.74, y = -2737.82, z = 20.17, heading = 330.0 } -- même lieu que l'arrivée (config fw-core)
local COMPONENTS = { 11, 8, 3, 4, 6 }
local OVERLAYS = { 1, 2, 8 }
local HEAD_BONE = 31086 -- SKEL_Head

local active = false
local cam = nil
local model = 'm'

local function placePed()
  local ped = PlayerPedId()
  SetEntityCoordsNoOffset(ped, STAGE.x, STAGE.y, STAGE.z, false, false, false)
  SetEntityHeading(ped, STAGE.heading)
  FreezeEntityPosition(ped, true)
  SetEntityInvincible(ped, true)
  ClearPedTasksImmediately(ped)
  return ped
end

-- Limites lues sur le ped réel : l'interface ne suppose aucun catalogue (compatible vêtements streamés).
local function limits()
  local ped = PlayerPedId()
  local clothes = {}
  for _, c in ipairs(COMPONENTS) do
    clothes[#clothes + 1] = {
      component = c,
      drawables = GetNumberOfPedDrawableVariations(ped, c),
      textures = GetNumberOfPedTextureVariations(ped, c, GetPedDrawableVariation(ped, c)),
    }
  end
  local overlays = {}
  for _, id in ipairs(OVERLAYS) do
    overlays[#overlays + 1] = { id = id, styles = GetPedHeadOverlayNum(id) }
  end
  return { hairStyles = GetNumberOfPedDrawableVariations(ped, 2), clothes = clothes, overlays = overlays }
end

local function cameraTo(preset)
  local ped = PlayerPedId()
  local target, dist, height
  if preset == 'face' then
    target = GetPedBoneCoords(ped, HEAD_BONE, 0.0, 0.0, 0.0)
    dist, height = 0.75, 0.0
  else
    target = GetEntityCoords(ped)
    dist, height = 2.6, 0.2
  end
  local pos = GetOffsetFromEntityInWorldCoords(ped, 0.0, dist, 0.0)
  local newCam = CreateCamWithParams('DEFAULT_SCRIPTED_CAMERA', pos.x, pos.y, target.z + height, 0.0, 0.0, 0.0, preset == 'face' and 40.0 or 45.0, false, 2)
  PointCamAtCoord(newCam, target.x, target.y, target.z + (preset == 'face' and 0.0 or 0.1))
  if cam then
    SetCamActiveWithInterp(newCam, cam, 600, 1, 1)
    local old = cam
    SetTimeout(700, function() DestroyCam(old, false) end)
  else
    SetCamActive(newCam, true)
    RenderScriptCams(true, false, 0, true, true)
  end
  cam = newCam
end

local function stop()
  active = false
  if cam then
    RenderScriptCams(false, true, 500, true, true)
    DestroyCam(cam, false)
    cam = nil
  end
  local ped = PlayerPedId()
  SetEntityInvincible(ped, false)
  NetworkClearClockTimeOverride()
  ClearOverrideWeather()
  DisplayRadar(true)
end

local function start()
  if active then return end
  active = true
  DoScreenFadeOut(300)
  while not IsScreenFadedOut() do Wait(0) end
  ShutdownLoadingScreen()
  ShutdownLoadingScreenNui()

  local appearance = core:DefaultAppearance('m')
  model = 'm'
  core:ApplyAppearance(appearance)
  placePed()
  NetworkOverrideClockTime(12, 0, 0) -- éclairage constant pendant la création (local au client)
  SetWeatherTypeNowPersist('EXTRASUNNY')
  DisplayRadar(false)
  cameraTo('body')

  ui:Open('creator', { cursor = true, locked = true })
  ui:Send({ type = 'creator:open', appearance = appearance, limits = limits() })
  Wait(200)
  DoScreenFadeIn(600)
end

-- ── Événements de l'interface (relais local fw-ui:<écran>:<action>) ──────────

AddEventHandler('fw-ui:creator:update', function(a)
  if not active or type(a) ~= 'table' then return end
  if a.model ~= model and (a.model == 'm' or a.model == 'f') then
    model = a.model
    core:EnsureModel(model)
    placePed()
  end
  core:ApplyAppearanceToPed(PlayerPedId(), a)
  ui:Send({ type = 'creator:limits', limits = limits() })
end)

AddEventHandler('fw-ui:creator:camera', function(d)
  if active and type(d) == 'table' then cameraTo(d.preset == 'face' and 'face' or 'body') end
end)

AddEventHandler('fw-ui:creator:rotate', function(d)
  if not active or type(d) ~= 'table' then return end
  local delta = math.max(-90, math.min(90, tonumber(d.delta) or 0))
  local ped = PlayerPedId()
  SetEntityHeading(ped, GetEntityHeading(ped) + delta)
end)

AddEventHandler('fw-ui:creator:finish', function(d)
  if not active or type(d) ~= 'table' then return end
  CreateThread(function()
    -- Le serveur revalide tout (schéma strict de l'apparence, unicité du nom, nombre d'emplacements).
    local res = core:Rpc('character.create', { firstName = d.firstName, lastName = d.lastName, appearance = d.appearance })
    if not res.ok then
      ui:Send({ type = 'creator:result', ok = false, error = tostring(res.data) })
      return
    end
    if res.data and res.data.error then
      ui:Send({ type = 'creator:result', ok = false, error = tostring(res.data.error) })
      return
    end
    ui:Send({ type = 'creator:result', ok = true })
    ui:Close('creator')
    DoScreenFadeOut(500)
    while not IsScreenFadedOut() do Wait(0) end
    stop()
    TriggerEvent('fw:client:characterCreated', res.data.id) -- fw-core/client/spawn.lua sélectionne et fait apparaître
  end)
end)

AddEventHandler('fw:client:needsCharacter', function()
  CreateThread(start)
end)

AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() and active then stop() end
end)
