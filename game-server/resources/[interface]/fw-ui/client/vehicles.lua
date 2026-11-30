-- Écrans véhicules (D-122) : atelier (Los Santos Customs) et garage / assurance (src/vehicles).
-- Atelier : véhicule immobilisé, caméra orbitale, aperçu local des pièces (le serveur publie l'état payé ensuite ;
-- à la fermeture, l'état enregistré est réappliqué). Garage : liste, sortie, réclamation d'assurance (RPC depuis l'écran).
-- STATUT : écrit, non testé en jeu.

local customs = nil   -- { veh, cam, angle }

local function camAt(angle)
  if not customs then return end
  local veh = customs.veh
  local c = GetEntityCoords(veh)
  local rad = math.rad(GetEntityHeading(veh) + angle)
  local dist = 5.5
  local pos = vector3(c.x + math.sin(-rad) * dist, c.y + math.cos(-rad) * dist, c.z + 1.2)
  if not customs.cam then customs.cam = CreateCam('DEFAULT_SCRIPTED_CAMERA', true) end
  SetCamCoord(customs.cam, pos.x, pos.y, pos.z)
  PointCamAtCoord(customs.cam, c.x, c.y, c.z + 0.2)
  SetCamActive(customs.cam, true)
  RenderScriptCams(true, true, 400, true, false)
end

local function endCustoms()
  if not customs then return end
  local veh = customs.veh
  if customs.cam then RenderScriptCams(false, true, 400, true, false); DestroyCam(customs.cam, false) end
  customs = nil
  LocalPlayer.state:set('fw:customsPreview', false, false)
  if DoesEntityExist(veh) then
    FreezeEntityPosition(veh, false)
    local st = Entity(veh).state['fw:vehprops']
    if type(st) == 'table' then exports['fw-vehicles']:ApplyProps(veh, st) end
  end
end

--- Ouvre l'atelier : { server = réponse customs.open, options = pièces disponibles, netId }.
exports('CustomsScreen', function(data)
  local veh = GetVehiclePedIsIn(PlayerPedId(), false)
  if veh == 0 or type(data) ~= 'table' then return end
  customs = { veh = veh, angle = 35 }
  LocalPlayer.state:set('fw:customsPreview', true, false)
  SetVehicleEngineOn(veh, false, true, true)
  FreezeEntityPosition(veh, true)
  camAt(customs.angle)
  FWUI.Open('customs', { cursor = true })
  SendNUIMessage({ action = 'fw:customs:open', data = { visible = true, server = data.server, options = data.options } })
end)

RegisterNUICallback('fw:customs:preview', function(p, cb)
  cb('ok')
  if customs and type(p) == 'table' then exports['fw-vehicles']:ApplyProps(customs.veh, p) end
end)

RegisterNUICallback('fw:customs:camera', function(p, cb)
  cb('ok')
  if customs and type(p) == 'table' and tonumber(p.angle) then customs.angle = tonumber(p.angle); camAt(customs.angle) end
end)

RegisterNUICallback('fw:customs:close', function(_, cb)
  cb('ok')
  SendNUIMessage({ action = 'fw:customs:open', data = { visible = false } })
  endCustoms()
  FWUI.Close('customs')
end)

-- ── Garage / assurance ───────────────────────────────────────────────────────

--- Ouvre le garage : { garage = { id, label } } ; sans garage = assurance seule (commande /assurance).
exports('GarageScreen', function(data)
  FWUI.Open('garage', { cursor = true })
  SendNUIMessage({ action = 'fw:garage:open', data = { visible = true, garage = type(data) == 'table' and data.garage or nil } })
end)

RegisterNUICallback('fw:garage:close', function(_, cb)
  cb('ok')
  SendNUIMessage({ action = 'fw:garage:open', data = { visible = false } })
  FWUI.Close('garage')
end)

AddEventHandler('fw-ui:closed', function(id)
  if id == 'customs' and customs then SendNUIMessage({ action = 'fw:customs:open', data = { visible = false } }); endCustoms() end
  if id == 'garage' then SendNUIMessage({ action = 'fw:garage:open', data = { visible = false } }) end
end)

AddEventHandler('onResourceStop', function(res) if res == GetCurrentResourceName() then endCustoms() end end)
