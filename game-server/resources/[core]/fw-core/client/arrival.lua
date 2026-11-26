-- Cinématique d'arrivée : à la première apparition de la session, la caméra descend du ciel vers le personnage.
-- Purement visuelle et locale (aucun effet de jeu, rien n'est envoyé au serveur).
-- Événements locaux émis : fw:client:cinematic (true/false) et fw:client:arrival ({ name, zone, street, time })
-- → fw-ui masque le HUD et affiche la carte d'arrivée. Entrée / Espace pour passer.
-- STATUT : écrit, non testé en jeu (cadrage, streaming à 160 m d'altitude à vérifier — CORE_SMOKE §7).

FW.Arrival = { played = false }

local DESCENT_MS = 4200
local HOLD_MS = 700
local RELEASE_MS = 900
local SKIP_CONTROLS = { 191, 22, 18 } -- Entrée, Espace, Entrée (pavé)

local function placeLabel(pos)
  local zone = GetLabelText(GetNameOfZone(pos.x, pos.y, pos.z))
  if zone == 'NULL' then zone = nil end
  local streetHash = GetStreetNameAtCoord(pos.x, pos.y, pos.z)
  local street = streetHash ~= 0 and GetStreetNameFromHashKey(streetHash) or nil
  if street == '' then street = nil end
  return zone, street
end

local function skipPressed()
  for _, c in ipairs(SKIP_CONTROLS) do
    if IsDisabledControlJustPressed(0, c) then return true end
  end
  return false
end

--- Fait apparaître l'écran (fondu entrant) avec ou sans cinématique. Bloquant jusqu'à la remise des commandes.
function FW.Arrival.Reveal(ped, character)
  local enabled = GlobalState['fw:arrivalCinematic'] -- Gestion → Variables de jeu
  if enabled == nil then enabled = FW.Config.arrivalCinematic end
  if FW.Arrival.played or not enabled then
    DoScreenFadeIn(800)
    return
  end
  FW.Arrival.played = true

  local pos = GetEntityCoords(ped)
  local from = GetOffsetFromEntityInWorldCoords(ped, 0.0, -60.0, 160.0)
  local to = GetOffsetFromEntityInWorldCoords(ped, 0.55, -3.4, 0.75)

  local camHigh = CreateCamWithParams('DEFAULT_SCRIPTED_CAMERA', from.x, from.y, from.z, 0.0, 0.0, 0.0, 55.0, false, 2)
  PointCamAtCoord(camHigh, pos.x, pos.y, pos.z)
  local camPed = CreateCamWithParams('DEFAULT_SCRIPTED_CAMERA', to.x, to.y, to.z, 0.0, 0.0, 0.0, 50.0, false, 2)
  PointCamAtCoord(camPed, pos.x, pos.y, pos.z + 0.55)

  SetCamActive(camHigh, true)
  RenderScriptCams(true, false, 0, true, true)
  FreezeEntityPosition(ped, true)
  DisplayRadar(false)

  local zone, street = placeLabel(pos)
  TriggerEvent('fw:client:cinematic', true)
  TriggerEvent('fw:client:arrival', {
    name = character and (character.firstName .. ' ' .. character.lastName) or nil,
    zone = zone,
    street = street,
    time = ('%02d:%02d'):format(GetClockHours(), GetClockMinutes()),
  })

  DoScreenFadeIn(1000)
  local t0 = GetGameTimer()
  local started = false
  local skipped = false
  while GetGameTimer() < t0 + 900 + DESCENT_MS + HOLD_MS do
    DisableAllControlActions(0)
    if not started and GetGameTimer() >= t0 + 900 then
      SetCamActiveWithInterp(camPed, camHigh, DESCENT_MS, 1, 1)
      started = true
    end
    if skipPressed() then skipped = true break end
    Wait(0)
  end

  RenderScriptCams(false, true, skipped and 500 or RELEASE_MS, true, true)
  TriggerEvent('fw:client:cinematic', false)
  local releaseEnd = GetGameTimer() + (skipped and 500 or RELEASE_MS)
  while GetGameTimer() < releaseEnd do DisableAllControlActions(0) Wait(0) end

  DestroyCam(camHigh, false)
  DestroyCam(camPed, false)
  FreezeEntityPosition(ped, false)
  DisplayRadar(true)
end
