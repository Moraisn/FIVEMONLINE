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

local CARS = { [1] = { 'police', 'police2' }, [2] = { 'police', 'police2', 'police3' }, [3] = { 'police2', 'police3', 'sheriff' },
  [4] = { 'fbi2', 'police3', 'sheriff2' }, [5] = { 'riot', 'fbi2', 'police3' } }
local PEDS = { [1] = 's_m_y_cop_01', [2] = 's_m_y_cop_01', [3] = 's_m_y_sheriff_01', [4] = 's_m_y_swat_01', [5] = 's_m_y_swat_01' }
local WEAPONS = { [1] = 'WEAPON_STUNGUN', [2] = 'WEAPON_PUMPSHOTGUN', [3] = 'WEAPON_PUMPSHOTGUN', [4] = 'WEAPON_CARBINERIFLE', [5] = 'WEAPON_CARBINERIFLE' }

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
  if not incident or GetGameTimer() - lastReportAt < 2000 then return end
  lastReportAt = GetGameTimer()
  local id = incident.id
  CreateThread(function() core:Rpc('police.units', { incidentId = id, netIds = ids }) end)
end

local function releaseAll()
  for _, u in ipairs(units) do deleteUnit(u) end
  units = {}
  incident = nil
  lastReportAt = 0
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
                    TaskGoToEntity(p, target, -1, 1.4, 3.0, 0.0, 0)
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
              -- À une étoile, seulement le taser : pas de balle, et approche pendant l'étourdissement.
              if level < FIRE_LEVEL and not inCar and onFoot and not IsPedBeingStunned(target, 0)
                and not IsEntityPlayingAnim(target, 'missminuteman_1ig_2', 'handsup_enter', 3)
                and #(GetEntityCoords(p) - tpos) < 10.0 and HasEntityClearLosToEntity(p, target, 17)
                and now - (u.lastTaser or 0) > 6000 then
                TaskShootAtEntity(p, target, 800, joaat('FIRING_PATTERN_SINGLE_SHOT'))
                u.lastTaser = now
                u.orders[i].at = now - 5000
              end
            end
          end
          u.weaponLevel = level
        end
      end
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
