-- Effets des paliers de surveillance (D-131) : mise en scène seulement. Le serveur tire au sort, mesure la vitesse et la
-- position, et décide de l'issue (fw-core services/patrols.ts).
-- - Contrôle routier : une voiture de patrouille se cale derrière le joueur, sirène ; une fois arrêté, un agent vient
--   à la portière. Fuite / contrebande trouvée → la patrouille rejoint la poursuite (FwPoliceAdoptUnit, units.lua).
-- - Interception : une voiture et deux agents attendent devant le bien à la sortie.
-- - Enquête : simple message (le serveur a déjà monté les étoiles).
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local COP = joaat('FW_PURSUIT') -- groupe créé par units.lua

local stop = nil       -- { veh, peds, phase }
local intercept = nil  -- { veh, peds }

local function notify(message, color, label)
  exports['fw-ui']:IllegalNotify({ name = 'Indic', portrait = 'CHAR_BLOCKED', label = label or 'Police', labelColor = '#2e6fd8', message = message, color = color or 'rouge', duration = 9 })
end

local function load(model)
  local h = joaat(model)
  if not IsModelInCdimage(h) then return nil end
  RequestModel(h)
  local deadline = GetGameTimer() + 4000
  while not HasModelLoaded(h) and GetGameTimer() < deadline do Wait(0) end
  return HasModelLoaded(h) and h or nil
end

local function netIdsOf(u)
  local ids = {}
  for _, e in ipairs({ u.veh, table.unpack(u.peds) }) do
    if e and e ~= 0 and DoesEntityExist(e) and NetworkGetEntityIsNetworked(e) then
      local n = NetworkGetNetworkIdFromEntity(e)
      if n and n > 0 then ids[#ids + 1] = n end
    end
  end
  return ids
end

--- Voiture + agents (réseau) ; les agents ne réagissent à rien tant que le serveur n'a rien décidé.
local function spawnCrew(pos, heading, carModel, seats)
  local carHash, pedHash = load(carModel), load('s_m_y_cop_01')
  if not carHash or not pedHash then return nil end
  local veh = CreateVehicle(carHash, pos.x, pos.y, pos.z + 0.5, heading, true, true)
  if veh == 0 then return nil end
  SetEntityAsMissionEntity(veh, true, true)
  SetVehicleOnGroundProperly(veh)
  local u = { veh = veh, peds = {} }
  for seat = -1, seats - 2 do
    local ped = CreatePedInsideVehicle(veh, 6, pedHash, seat, true, true)
    if ped ~= 0 then
      SetEntityAsMissionEntity(ped, true, true)
      SetPedRelationshipGroupHash(ped, COP)
      GiveWeaponToPed(ped, joaat('WEAPON_PISTOL'), 120, false, false)
      SetBlockingOfNonTemporaryEvents(ped, true)
      SetPedKeepTask(ped, true)
      SetPedFleeAttributes(ped, 0, false)
      u.peds[#u.peds + 1] = ped
    end
  end
  SetModelAsNoLongerNeeded(carHash)
  SetModelAsNoLongerNeeded(pedHash)
  local ids = netIdsOf(u)
  if #ids > 0 then CreateThread(function() core:Rpc('police.patrolUnits', { netIds = ids }) end) end
  return u
end

local function deleteCrew(u)
  if not u then return end
  for _, p in ipairs(u.peds) do if DoesEntityExist(p) then DeleteEntity(p) end end
  if DoesEntityExist(u.veh) then DeleteEntity(u.veh) end
end

--- Repartir tranquillement puis disparaître.
local function dismiss(u, afterMs)
  if not u then return end
  CreateThread(function()
    local driver = u.peds[1]
    for i, p in ipairs(u.peds) do
      if DoesEntityExist(p) and not IsEntityDead(p) then
        ClearPedTasks(p)
        if not IsPedInVehicle(p, u.veh, false) then TaskEnterVehicle(p, u.veh, 10000, i - 2, 1.0, 1, 0) end
      end
    end
    Wait(6000)
    if driver and DoesEntityExist(driver) and DoesEntityExist(u.veh) then
      SetVehicleSiren(u.veh, false)
      TaskVehicleDriveWander(driver, u.veh, 15.0, 786603)
    end
    Wait(afterMs or 20000)
    deleteCrew(u)
  end)
end

--- Rejoindre la poursuite (la police est désormais après le joueur). Si ce client n'est pas l'hôte de l'incident,
--- la patrouille s'efface après un moment (les unités de l'incident prennent le relais).
local function handOver(u)
  if not u then return end
  CreateThread(function()
    for _, p in ipairs(u.peds) do if DoesEntityExist(p) then SetBlockingOfNonTemporaryEvents(p, false) end end
    local deadline = GetGameTimer() + 10000
    while GetGameTimer() < deadline do
      if FwPoliceAdoptUnit and FwPoliceAdoptUnit(u) then return end
      Wait(500)
    end
    Wait(30000)
    deleteCrew(u)
  end)
end

-- ── Contrôle routier ───────────────────────────────────────────────────────────────────────
RegisterNetEvent('fw:police:stop', function(d)
  if stop then return end
  local me = PlayerPedId()
  local myVeh = GetVehiclePedIsIn(me, false)
  if myVeh == 0 then return end
  local pos, fwd = GetEntityCoords(myVeh), GetEntityForwardVector(myVeh)
  local back = pos - fwd * 45.0
  local found, node, heading = GetClosestVehicleNodeWithHeading(back.x, back.y, back.z, 1, 3.0, 0)
  if not found then node, heading = back, GetEntityHeading(myVeh) end
  local u = spawnCrew(node, heading, math.random() < 0.5 and 'police' or 'police2', 2)
  if not u then return end
  stop = { veh = u.veh, peds = u.peds, phase = 'pullover' }
  SetVehicleSiren(u.veh, true)
  SetVehicleEngineOn(u.veh, true, true, false)
  TaskVehicleEscort(u.peds[1], u.veh, myVeh, -1, 30.0, 786603, 8.0, 0, 20.0)
  notify(('Contrôle de police : gare-toi et coupe le moteur. Tu as %d secondes.'):format(tonumber(d and d.seconds) or 30), 'rouge', 'Contrôle routier')
  PlaySoundFrontend(-1, 'TIMER_STOP', 'HUD_MINI_GAME_SOUNDSET', true)
end)

RegisterNetEvent('fw:police:stopUpdate', function(d)
  if not stop or type(d) ~= 'table' or d.phase ~= 'inspection' then return end
  stop.phase = 'inspection'
  local u = stop
  CreateThread(function()
    local driver = u.peds[1]
    if not DoesEntityExist(driver) then return end
    TaskVehicleTempAction(driver, u.veh, 27, 3000) -- freinage
    Wait(1500)
    local agent = u.peds[2] or driver
    TaskLeaveVehicle(agent, u.veh, 0)
    Wait(2000)
    local myVeh = GetVehiclePedIsIn(PlayerPedId(), false)
    local target = myVeh ~= 0 and GetOffsetFromEntityInWorldCoords(myVeh, -1.4, 0.6, 0.0) or GetEntityCoords(PlayerPedId())
    TaskGoStraightToCoord(agent, target.x, target.y, target.z, 1.0, 12000, GetEntityHeading(myVeh ~= 0 and myVeh or PlayerPedId()) - 90.0, 0.5)
    Wait(6000)
    if stop == u and DoesEntityExist(agent) then TaskStartScenarioInPlace(agent, 'WORLD_HUMAN_CLIPBOARD', 0, true) end
  end)
  notify('Ne bouge pas : l’agent arrive à ta portière.', 'jaune', 'Contrôle routier')
end)

RegisterNetEvent('fw:police:stopEnd', function(d)
  local u = stop
  stop = nil
  if type(d) ~= 'table' then deleteCrew(u) return end
  if d.result == 'clear' then
    notify('Rien à signaler. Tu peux repartir… on t’a à l’œil.', 'vert', 'Contrôle routier')
    dismiss(u)
  elseif d.result == 'found' then
    local what = type(d.items) == 'table' and table.concat(d.items, ', ') or 'de la contrebande'
    notify(('Fouille : ils ont trouvé %s ! Tu es recherché.'):format(what), 'rouge', 'Contrôle routier')
    handOver(u)
  elseif d.result == 'fled' then
    notify('Refus d’obtempérer : la patrouille te prend en chasse !', 'rouge', 'Contrôle routier')
    handOver(u)
  else
    handOver(u) -- autre infraction pendant le contrôle : la patrouille rejoint la poursuite
  end
end)

-- ── Interception devant un bien ─────────────────────────────────────────────────────────────
RegisterNetEvent('fw:police:intercept', function(d)
  if type(d) ~= 'table' or type(d.entrance) ~= 'table' then return end
  deleteCrew(intercept)
  intercept = nil
  local e = vector3(d.entrance.x + 0.0, d.entrance.y + 0.0, d.entrance.z + 0.0)
  CreateThread(function()
    Wait(800) -- le temps que la sortie (téléportation) soit appliquée
    local best = nil
    for i = 0, 7 do
      local a = i * math.pi / 4
      local p = e + vector3(math.cos(a) * 32.0, math.sin(a) * 32.0, 0.0)
      local found, node, heading = GetClosestVehicleNodeWithHeading(p.x, p.y, p.z, 1, 3.0, 0)
      local dist = found and #(node - e) or 0
      if found and dist > 15.0 and dist < 60.0 then best = { node, heading } break end
    end
    if not best then return end
    local u = spawnCrew(best[1], best[2], 'police3', 2)
    if not u then return end
    intercept = u
    SetVehicleLights(u.veh, 2)
    for _, p in ipairs(u.peds) do
      TaskLeaveVehicle(p, u.veh, 0)
    end
    Wait(2500)
    for _, p in ipairs(u.peds) do
      if DoesEntityExist(p) then
        TaskTurnPedToFaceCoord(p, e.x, e.y, e.z, -1)
        TaskStartScenarioInPlace(p, 'WORLD_HUMAN_COP_IDLES', 0, true)
      end
    end
  end)
  notify(('Des flics planquent devant chez toi ! Rentre dans les %d secondes ou ils te tombent dessus.'):format(tonumber(d.seconds) or 8), 'rouge', 'Interception')
  PlaySoundFrontend(-1, 'TIMER_STOP', 'HUD_MINI_GAME_SOUNDSET', true)
end)

RegisterNetEvent('fw:police:interceptEnd', function(d)
  local u = intercept
  intercept = nil
  local result = type(d) == 'table' and d.result or 'gone'
  if result == 'spotted' then
    notify('Repéré à la sortie : la police t’arrête !', 'rouge', 'Interception')
    handOver(u)
  elseif result == 'hidden' then
    deleteCrew(u) -- ils restent en planque (le serveur les fera revenir à la prochaine sortie)
  else
    dismiss(u, 5000)
  end
end)

-- ── Enquête ─────────────────────────────────────────────────────────────────────────────────
RegisterNetEvent('fw:police:investigation', function(d)
  notify(('Tu es fiché : la police arrive directement à %d étoiles.'):format(tonumber(d and d.level) or 2), 'rouge', 'Enquête')
end)

AddEventHandler('onResourceStop', function(res)
  if res ~= GetCurrentResourceName() then return end
  if stop then deleteCrew(stop) end
  deleteCrew(intercept)
end)
