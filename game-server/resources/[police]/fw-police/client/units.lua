-- Unités de police PNJ, pilotées par le client « hôte » d'un incident (désigné par le serveur : fw:police:assign).
-- Le serveur décide du nombre d'agents (budget global), mesure lui-même la distance des unités aux suspects
-- (repérage, perte de la recherche) et supprime les unités en fin d'incident (fw:police:release).
-- Les unités sont des entités réseau (visibles de tous) ; le client ne fait que les créer et leur donner des ordres.
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']

local SPAWN_MIN, SPAWN_MAX = 90.0, 160.0  -- apparition hors de vue, sur la route
local DESPAWN_DISTANCE = 600.0
local FOOT_DISTANCE = 35.0                 -- en dessous : les agents descendent (arrestation ou combat)
local DRIVEBY_DISTANCE = 45.0              -- 2 ★ et plus : le passager tire pendant la poursuite
local FIRE_LEVEL = 2                       -- à partir de ce niveau, la police ouvre le feu

local incident = nil                       -- données serveur
local units = {}                           -- { veh, peds = {...} }
local lastReportAt = 0
local lastReported = ''                 -- dernier relevé envoyé (on n'envoie qu'en cas de changement)
local heli = nil                           -- { veh, peds } : hélicoptère (3 ★ et plus, si le serveur l'autorise)
local roadblock = nil                      -- { vehs, peds, stinger, pos, at } : barrage devant le suspect en fuite
local lastRoadblockAt = 0

local CARS = { [1] = { 'police', 'police2' }, [2] = { 'police', 'police2', 'police3' }, [3] = { 'police2', 'police3', 'sheriff' },
  [4] = { 'fbi2', 'police3', 'sheriff2' }, [5] = { 'riot', 'fbi2', 'police3' } }
local PEDS = { [1] = 's_m_y_cop_01', [2] = 's_m_y_cop_01', [3] = 's_m_y_sheriff_01', [4] = 's_m_y_swat_01', [5] = 's_m_y_swat_01' }
-- 1 ★ : arme de poing dégainée mais JAMAIS utilisée (arrestation) ; tirs à partir de FIRE_LEVEL.
local WEAPONS = { [1] = 'WEAPON_PISTOL', [2] = 'WEAPON_PUMPSHOTGUN', [3] = 'WEAPON_PUMPSHOTGUN', [4] = 'WEAPON_CARBINERIFLE', [5] = 'WEAPON_CARBINERIFLE' }

local function load(model)
  local hash = joaat(model)
  if not IsModelInCdimage(hash) then return nil end
  RequestModel(hash)
  local deadline = GetGameTimer() + 4000
  while not HasModelLoaded(hash) and GetGameTimer() < deadline do Wait(0) end
  return HasModelLoaded(hash) and hash or nil
end

-- Groupe dédié : aucun combat spontané contre les joueurs non recherchés.
AddRelationshipGroup('FW_PURSUIT')
local COP = joaat('FW_PURSUIT')
SetRelationshipBetweenGroups(0, COP, COP)
SetRelationshipBetweenGroups(3, COP, joaat('PLAYER'))
SetRelationshipBetweenGroups(3, joaat('PLAYER'), COP)

local function targetPed()
  -- Cible : le suspect le plus proche de l'hôte parmi ceux de l'incident.
  local best, bestD = nil, math.huge
  local me = GetEntityCoords(PlayerPedId())
  for _, sid in ipairs(incident.suspects or {}) do
    local pid = GetPlayerFromServerId(sid)
    if pid ~= -1 then
      local ped = GetPlayerPed(pid)
      local d = #(GetEntityCoords(ped) - me)
      if not IsEntityDead(ped) and d < bestD then best, bestD = ped, d end
    end
  end
  return best
end

local function spawnPoint(target)
  local origin = GetEntityCoords(target)
  local fallback = nil
  for _ = 1, 16 do
    local angle = math.random() * math.pi * 2
    local dist = SPAWN_MIN + math.random() * (SPAWN_MAX - SPAWN_MIN)
    local x, y = origin.x + math.cos(angle) * dist, origin.y + math.sin(angle) * dist
    local found, node, heading = GetClosestVehicleNodeWithHeading(x, y, origin.z, 1, 3.0, 0)
    if found and #(node - origin) > SPAWN_MIN * 0.8 then fallback = { node, heading } end
    if found and not IsSphereVisible(node.x, node.y, node.z, 5.0) and #(node - origin) > SPAWN_MIN * 0.8 then
      return node, heading
    end
  end
  -- En ville dense, un point routier visible vaut mieux que zéro renfort.
  if fallback then return fallback[1], fallback[2] end
  return nil
end

local function spawnUnit(level, target, count)
  local node, heading = spawnPoint(target)
  if not node then return nil end
  local cars = CARS[level] or CARS[1]
  local carHash = load(cars[math.random(#cars)])
  local pedHash = load(PEDS[level] or PEDS[1])
  if not carHash or not pedHash then return nil end
  local veh = CreateVehicle(carHash, node.x, node.y, node.z + 0.5, heading, true, true)
  if veh == 0 then return nil end
  SetEntityAsMissionEntity(veh, true, true)
  SetVehicleEngineOn(veh, true, true, false)
  SetVehicleSiren(veh, true)
  SetVehicleHasMutedSirens(veh, false)
  local unit = { veh = veh, peds = {} }
  for seat = -1, math.min(2, count) - 2 do
    local ped = CreatePedInsideVehicle(veh, 6, pedHash, seat, true, true)
    SetEntityAsMissionEntity(ped, true, true)
    SetPedRelationshipGroupHash(ped, COP)
    GiveWeaponToPed(ped, joaat(WEAPONS[level] or WEAPONS[1]), 250, false, true)
    SetPedArmour(ped, level >= 4 and 100 or 40)
    SetPedAccuracy(ped, 25 + level * 6)
    SetDriverAbility(ped, 1.0)
    SetDriverAggressiveness(ped, 1.0)
    SetPedFleeAttributes(ped, 0, false)
    SetPedCombatMovement(ped, 2)
    SetPedCombatRange(ped, 2)
    SetPedCombatAttributes(ped, 46, true)   -- toujours combattre
    SetPedCombatAttributes(ped, 2, true)    -- tirs depuis le véhicule autorisés (utilisés à partir de 2 ★)
    SetPedCombatAbility(ped, level >= 4 and 2 or 1)
    -- 1 ★ : pas de réaction de combat spontanée (arrestation, pas de tir) ; levé dès 2 ★.
    SetBlockingOfNonTemporaryEvents(ped, true)
    SetPedKeepTask(ped, true)
    unit.peds[#unit.peds + 1] = ped
  end
  SetModelAsNoLongerNeeded(carHash)
  SetModelAsNoLongerNeeded(pedHash)
  TaskVehicleChase(unit.peds[1], target)
  SetTaskVehicleChaseBehaviorFlag(unit.peds[1], 1, true)
  SetTaskVehicleChaseIdealPursuitDistance(unit.peds[1], 7.0)
  SetDriveTaskDrivingStyle(unit.peds[1], 1074528293)
  SetDriveTaskCruiseSpeed(unit.peds[1], 55.0)
  return unit
end

local function deleteUnit(u)
  for _, p in ipairs(u.peds) do if DoesEntityExist(p) then DeleteEntity(p) end end
  if DoesEntityExist(u.veh) then DeleteEntity(u.veh) end
end

local function aliveAgents()
  local n = 0
  for _, u in ipairs(units) do for _, p in ipairs(u.peds) do if DoesEntityExist(p) and not IsEntityDead(p) then n = n + 1 end end end
  return n
end

local function reportUnits()
  local ids = {}
  for _, u in ipairs(units) do
    -- Seulement les entités réseau (identifiant > 0) : un 0 rendait tout le rapport invalide côté serveur
    -- (refus comptés comme violations → expulsion « Trop de requêtes invalides » en pleine poursuite).
    local function add(e)
      if #ids < 60 and e ~= 0 and DoesEntityExist(e) and NetworkGetEntityIsNetworked(e) then
        local n = NetworkGetNetworkIdFromEntity(e)
        if n and n > 0 then ids[#ids + 1] = n end
      end
    end
    add(u.veh)
    for _, p in ipairs(u.peds) do add(p) end
  end
  if heli then
    if #ids < 60 and DoesEntityExist(heli.veh) and NetworkGetEntityIsNetworked(heli.veh) then ids[#ids + 1] = NetworkGetNetworkIdFromEntity(heli.veh) end
  end
  if roadblock then
    for _, e in ipairs(roadblock.vehs) do if #ids < 60 and DoesEntityExist(e) and NetworkGetEntityIsNetworked(e) then ids[#ids + 1] = NetworkGetNetworkIdFromEntity(e) end end
    for _, e in ipairs(roadblock.peds) do if #ids < 60 and DoesEntityExist(e) and NetworkGetEntityIsNetworked(e) then ids[#ids + 1] = NetworkGetNetworkIdFromEntity(e) end end
  end
  if not incident then return end
  table.sort(ids)
  local key = incident.id .. ':' .. table.concat(ids, ',')
  -- Le serveur nettoie lui-même les unités disparues : rien à renvoyer tant que la liste ne change pas.
  if key == lastReported or GetGameTimer() - lastReportAt < 3000 then return end
  lastReportAt = GetGameTimer()
  lastReported = key
  local id = incident.id
  CreateThread(function() core:Rpc('police.units', { incidentId = id, netIds = ids }) end)
end

-- ── Hélicoptère (GAME_DESIGN §6 : « 3 ★ plusieurs unités + hélico possible ») ─────────────
local function deleteHeli()
  if heli then deleteUnit(heli) end
  heli = nil
end

local function spawnHeli(target)
  local tpos = GetEntityCoords(target)
  local hHash, pHash = load('polmav'), load('s_m_y_pilot_01')
  if not hHash or not pHash then return end
  local a = math.random() * math.pi * 2
  local veh = CreateVehicle(hHash, tpos.x + math.cos(a) * 250.0, tpos.y + math.sin(a) * 250.0, tpos.z + 90.0, 0.0, true, true)
  if veh == 0 then return end
  SetEntityAsMissionEntity(veh, true, true)
  SetVehicleEngineOn(veh, true, true, false)
  SetHeliBladesFullSpeed(veh)
  local pilot = CreatePedInsideVehicle(veh, 6, pHash, -1, true, true)
  SetEntityAsMissionEntity(pilot, true, true)
  SetPedRelationshipGroupHash(pilot, COP)
  SetBlockingOfNonTemporaryEvents(pilot, true)
  SetPedKeepTask(pilot, true)
  SetModelAsNoLongerNeeded(hHash)
  SetModelAsNoLongerNeeded(pHash)
  SetVehicleSearchlight(veh, true, true)
  TaskHeliChase(pilot, target, 0.0, 0.0, 45.0)
  heli = { veh = veh, peds = { pilot }, at = GetGameTimer() }
end

local function tickHeli(target, level)
  local wanted = incident and incident.allowHeli and level >= 3
  if not wanted then if heli then deleteHeli() end return end
  if heli and (not DoesEntityExist(heli.veh) or IsEntityDead(heli.veh) or not DoesEntityExist(heli.peds[1]) or IsEntityDead(heli.peds[1])) then deleteHeli() end
  if not heli then spawnHeli(target) return end
  if GetGameTimer() - (heli.at or 0) > 8000 then
    heli.at = GetGameTimer()
    TaskHeliChase(heli.peds[1], target, 0.0, 0.0, 45.0)
    SetVehicleSearchlight(heli.veh, true, true)
  end
end

-- ── Barrage routier (directeur : allowRoadblocks, 3 ★ et plus) ─────────────────────────────
-- Deux voitures en travers de la route à ~200 m devant le suspect qui fuit en voiture, des agents à pied derrière,
-- une herse (« fw:stinger ») qui crève les pneus (appliqué par le client du conducteur : roadblock.lua).
local ROADBLOCK_AHEAD, ROADBLOCK_COOLDOWN, ROADBLOCK_TTL = 200.0, 45000, 120000

local function deleteRoadblock()
  if not roadblock then return end
  for _, e in ipairs(roadblock.peds) do if DoesEntityExist(e) then DeleteEntity(e) end end
  for _, e in ipairs(roadblock.vehs) do if DoesEntityExist(e) then DeleteEntity(e) end end
  if roadblock.stinger and DoesEntityExist(roadblock.stinger) then DeleteEntity(roadblock.stinger) end
  roadblock = nil
end

local function spawnRoadblock(target, level)
  local veh = GetVehiclePedIsIn(target, false)
  local tpos = GetEntityCoords(target)
  local v = GetEntityVelocity(veh)
  local speed = math.sqrt(v.x * v.x + v.y * v.y)
  if speed < 1.0 then return end
  local dir = vector3(v.x / speed, v.y / speed, 0.0)
  local ahead = tpos + dir * ROADBLOCK_AHEAD
  local found, node = GetClosestVehicleNodeWithHeading(ahead.x, ahead.y, ahead.z, 1, 3.0, 0)
  if not found then return end
  local toNode = node - tpos
  local dist = #toNode
  if dist < 120.0 or dist > 320.0 or (toNode.x * dir.x + toNode.y * dir.y) < dist * 0.6 then return end -- vraiment devant
  local face = vector3(-dir.x, -dir.y, 0.0)                    -- vers le suspect
  local right = vector3(-face.y, face.x, 0.0)
  local heading = GetHeadingFromVector_2d(face.x, face.y)
  local carHash = load(level >= 4 and 'fbi2' or 'police3')
  local pedHash = load(PEDS[level] or PEDS[3])
  local spikeHash = load('p_ld_stinger_s')
  if not carHash or not pedHash then return end
  local rb = { vehs = {}, peds = {}, pos = node, at = GetGameTimer() }
  for _, side in ipairs({ -1, 1 }) do
    local p = node + right * (2.8 * side)
    local car = CreateVehicle(carHash, p.x, p.y, p.z + 0.3, heading + 90.0, true, true)
    if car ~= 0 then
      SetEntityAsMissionEntity(car, true, true)
      SetVehicleOnGroundProperly(car)
      SetVehicleSiren(car, true)
      SetVehicleDoorsLocked(car, 2)
      rb.vehs[#rb.vehs + 1] = car
    end
    local cp = node - face * 4.0 + right * (2.5 * side)
    local cop = CreatePed(6, pedHash, cp.x, cp.y, cp.z, heading, true, true)
    if cop ~= 0 then
      SetEntityAsMissionEntity(cop, true, true)
      SetPedRelationshipGroupHash(cop, COP)
      GiveWeaponToPed(cop, joaat(WEAPONS[level] or WEAPONS[3]), 250, false, true)
      SetPedArmour(cop, level >= 4 and 100 or 50)
      SetPedAccuracy(cop, 25 + level * 6)
      SetBlockingOfNonTemporaryEvents(cop, true)
      SetPedKeepTask(cop, true)
      TaskAimGunAtEntity(cop, target, -1, false)
      rb.peds[#rb.peds + 1] = cop
    end
  end
  if spikeHash then
    local sp = node + face * 9.0
    local spike = CreateObject(spikeHash, sp.x, sp.y, sp.z, true, true, false)
    if spike ~= 0 then
      SetEntityHeading(spike, heading + 90.0)
      PlaceObjectOnGroundProperly(spike)
      FreezeEntityPosition(spike, true)
      SetEntityAsMissionEntity(spike, true, true)
      Entity(spike).state:set('fw:stinger', true, true)
      rb.stinger = spike
    end
    SetModelAsNoLongerNeeded(spikeHash)
  end
  SetModelAsNoLongerNeeded(carHash)
  SetModelAsNoLongerNeeded(pedHash)
  roadblock = rb
  lastRoadblockAt = GetGameTimer()
end

local function tickRoadblock(target, level)
  local allowed = incident and incident.allowRoadblocks and level >= 3
  if roadblock then
    local tpos = GetEntityCoords(target)
    local d = #(tpos - roadblock.pos)
    -- Fin : suspect passé loin derrière, durée écoulée, plus autorisé.
    if not allowed or GetGameTimer() - roadblock.at > ROADBLOCK_TTL or (d > 350.0 and GetGameTimer() - roadblock.at > 15000) then deleteRoadblock() return end
    if d < 60.0 and level >= FIRE_LEVEL and not roadblock.engaged then
      roadblock.engaged = true
      for _, cop in ipairs(roadblock.peds) do if DoesEntityExist(cop) and not IsEntityDead(cop) then TaskCombatPed(cop, target, 0, 16) end end
    end
    return
  end
  if not allowed or not IsPedInAnyVehicle(target, false) or GetEntitySpeed(target) < 12.0 then return end
  if GetGameTimer() - lastRoadblockAt < ROADBLOCK_COOLDOWN then return end
  lastRoadblockAt = GetGameTimer() -- même en cas d'échec : pas de nouvel essai à chaque tour
  spawnRoadblock(target, level)
end

local function releaseAll()
  for _, u in ipairs(units) do deleteUnit(u) end
  units = {}
  deleteRoadblock()
  deleteHeli()
  incident = nil
  lastReportAt = 0
  lastReported = ''
end

--- Rattache à la poursuite une unité déjà sur place (contrôle routier, interception : patrol.lua).
--- Renvoie false tant que ce client n'est pas l'hôte d'un incident.
function FwPoliceAdoptUnit(u)
  if not incident or type(u) ~= 'table' or not u.veh then return false end
  for _, p in ipairs(u.peds or {}) do if DoesEntityExist(p) then SetPedRelationshipGroupHash(p, COP) end end
  units[#units + 1] = { veh = u.veh, peds = u.peds or {} }
  return true
end

RegisterNetEvent('fw:police:assign', function(data)
  if type(data) ~= 'table' or type(data.id) ~= 'string' then return end
  if incident and incident.id ~= data.id then releaseAll() end
  incident = data
end)

RegisterNetEvent('fw:police:release', function(id)
  if incident and incident.id == id then releaseAll() end
end)

-- Boucle de l'hôte : compléter les effectifs, nettoyer, faire descendre les agents à proximité.
CreateThread(function()
  while true do
    if incident then
      local target = targetPed()
      if not target then releaseAll() else
      local tpos = GetEntityCoords(target)
      -- Nettoyage : unités détruites, vides ou trop loin.
      for i = #units, 1, -1 do
        local u = units[i]
        local alive = 0
        for _, p in ipairs(u.peds) do if DoesEntityExist(p) and not IsEntityDead(p) then alive = alive + 1 end end
        local far = DoesEntityExist(u.veh) and #(GetEntityCoords(u.veh) - tpos) > DESPAWN_DISTANCE
        if alive == 0 or far then deleteUnit(u) table.remove(units, i) end
      end
      -- Renforts jusqu'au nombre d'agents alloué par le serveur (2 par véhicule).
      local tries = 0
      while aliveAgents() < (incident.agents or 0) and tries < 2 do
        tries = tries + 1
        local u = spawnUnit(incident.level or 1, target, (incident.agents or 0) - aliveAgents())
        if u then units[#units + 1] = u end
      end
      -- Le niveau de la cible fait foi, même dans un incident partagé avec un criminel à 5 étoiles.
      local sid = GetPlayerServerId(NetworkGetPlayerIndexFromPed(target))
      local level = (incident.suspectLevels or {})[tostring(sid)] or (incident.suspectLevels or {})[sid] or 1
      local onFoot = not IsPedInAnyVehicle(target, false)
      local now = GetGameTimer()
      for _, u in ipairs(units) do
        if DoesEntityExist(u.veh) then
          local d = #(GetEntityCoords(u.veh) - tpos)
          local dismount = (onFoot and d < FOOT_DISTANCE) or (not onFoot and GetEntitySpeed(target) < 1.5 and d < 18.0)
          for i, p in ipairs(u.peds) do
            if DoesEntityExist(p) and not IsEntityDead(p) then
              if u.weaponLevel ~= level then
                RemoveAllPedWeapons(p, true)
                GiveWeaponToPed(p, joaat(WEAPONS[level] or WEAPONS[1]), 250, false, true)
              end
              local inCar = IsPedInVehicle(p, u.veh, false)
              local mode = dismount and (inCar and 'exit' or 'foot') or (inCar and 'chase' or 'enter')
              -- Continuer à pied si le suspect court ; remonter s'il reprend une voiture.
              if onFoot and not inCar then mode = 'foot' end
              u.orders = u.orders or {}
              local prev = u.orders[i] or {}
              local refresh = prev.mode ~= mode or prev.target ~= target or prev.level ~= level or now - (prev.at or 0) > 6000
              if refresh then
                u.orders[i] = { mode = mode, target = target, level = level, at = now }
                if mode == 'exit' then
                  TaskLeaveVehicle(p, u.veh, 256)
                elseif mode == 'foot' then
                  if level >= FIRE_LEVEL then
                    TaskCombatPed(p, target, 0, 16)
                  else
                    -- 1 ★ : on avance arme pointée SANS tirer (shoot = false) jusqu'au contact : arrestation.
                    TaskGoToEntityWhileAimingAtEntity(p, target, target, 1.6, false, 1.5, 4.0, true, false, joaat('FIRING_PATTERN_SINGLE_SHOT'))
                  end
                elseif mode == 'enter' then
                  TaskEnterVehicle(p, u.veh, 6000, i - 2, 3.0, 1, 0)
                  -- Laisser le temps à la tâche de rejoindre et ouvrir la voiture.
                elseif i == 1 then
                  TaskVehicleChase(p, target)
                  SetTaskVehicleChaseBehaviorFlag(p, 1, true)
                  SetTaskVehicleChaseIdealPursuitDistance(p, 7.0)
                  SetDriveTaskDrivingStyle(p, 1074528293)
                  SetDriveTaskCruiseSpeed(p, 55.0 + level * 3.0)
                elseif level >= FIRE_LEVEL and d < DRIVEBY_DISTANCE then
                  TaskCombatPed(p, target, 0, 16)
                end
              end
              -- 1 ★ : au contact, on tient le suspect en joue (jamais de tir) ; le serveur décide de l'arrestation.
              if level < FIRE_LEVEL and not inCar and onFoot and #(GetEntityCoords(p) - tpos) < 3.0 and now - (u.lastAim or 0) > 4000 then
                TaskAimGunAtEntity(p, target, -1, false)
                u.lastAim = now
                u.orders[i].at = now - 4000
              end
            end
          end
          u.weaponLevel = level
        end
      end
      tickHeli(target, level)
      tickRoadblock(target, level)
      reportUnits()
      end
      Wait(500)
    else
      Wait(1500)
    end
  end
end)

AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() then releaseAll() end
end)
