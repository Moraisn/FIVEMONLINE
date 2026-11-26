-- Unités de police PNJ, pilotées par le client « hôte » d'un incident (désigné par le serveur : fw:police:assign).
-- Le serveur décide du nombre d'agents (budget global), mesure lui-même la distance des unités aux suspects
-- (repérage, perte de la recherche) et supprime les unités en fin d'incident (fw:police:release).
-- Les unités sont des entités réseau (visibles de tous) ; le client ne fait que les créer et leur donner des ordres.
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']

local SPAWN_MIN, SPAWN_MAX = 120.0, 220.0  -- apparition hors de vue, sur la route
local DESPAWN_DISTANCE = 450.0
local FOOT_DISTANCE = 35.0                 -- en dessous : les agents descendent (arrestation ou combat)
local DRIVEBY_DISTANCE = 45.0              -- 2 ★ et plus : le passager tire pendant la poursuite
local FIRE_LEVEL = 2                       -- à partir de ce niveau, la police ouvre le feu

local incident = nil                       -- données serveur
local units = {}                           -- { veh, peds = {...} }
local lastReported = ''

local CARS = { [1] = { 'police', 'police2' }, [2] = { 'police', 'police2', 'police3' }, [3] = { 'police2', 'police3', 'sheriff' },
  [4] = { 'fbi2', 'police3', 'sheriff2' }, [5] = { 'riot', 'fbi2', 'police3' } }
local PEDS = { [1] = 's_m_y_cop_01', [2] = 's_m_y_cop_01', [3] = 's_m_y_sheriff_01', [4] = 's_m_y_swat_01', [5] = 's_m_y_swat_01' }
local WEAPONS = { [1] = 'WEAPON_PISTOL', [2] = 'WEAPON_PUMPSHOTGUN', [3] = 'WEAPON_PUMPSHOTGUN', [4] = 'WEAPON_CARBINERIFLE', [5] = 'WEAPON_CARBINERIFLE' }

local function load(model)
  local hash = joaat(model)
  if not IsModelInCdimage(hash) then return nil end
  RequestModel(hash)
  local deadline = GetGameTimer() + 4000
  while not HasModelLoaded(hash) and GetGameTimer() < deadline do Wait(0) end
  return HasModelLoaded(hash) and hash or nil
end

-- Relations : la police PNJ est hostile aux suspects (groupe joueur), neutre entre agents.
local COP = joaat('COP')
CreateThread(function()
  SetRelationshipBetweenGroups(5, COP, joaat('PLAYER'))
  SetRelationshipBetweenGroups(5, joaat('PLAYER'), COP)
end)

local function targetPed()
  -- Cible : le suspect le plus proche de l'hôte parmi ceux de l'incident.
  local best, bestD = nil, math.huge
  local me = GetEntityCoords(PlayerPedId())
  for _, sid in ipairs(incident.suspects or {}) do
    local pid = GetPlayerFromServerId(sid)
    if pid ~= -1 then
      local ped = GetPlayerPed(pid)
      local d = #(GetEntityCoords(ped) - me)
      if d < bestD then best, bestD = ped, d end
    end
  end
  return best or PlayerPedId()
end

local function spawnPoint(target)
  local origin = GetEntityCoords(target)
  for _ = 1, 8 do
    local angle = math.random() * math.pi * 2
    local dist = SPAWN_MIN + math.random() * (SPAWN_MAX - SPAWN_MIN)
    local x, y = origin.x + math.cos(angle) * dist, origin.y + math.sin(angle) * dist
    local found, node, heading = GetClosestVehicleNodeWithHeading(x, y, origin.z, 1, 3.0, 0)
    if found and not IsSphereVisible(node.x, node.y, node.z, 5.0) and #(node - origin) > SPAWN_MIN * 0.8 then
      return node, heading
    end
  end
  return nil
end

local function spawnUnit(level, target)
  local node, heading = spawnPoint(target)
  if not node then return nil end
  local cars = CARS[level] or CARS[1]
  local carHash = load(cars[math.random(#cars)])
  local pedHash = load(PEDS[level] or PEDS[1])
  if not carHash or not pedHash then return nil end
  local veh = CreateVehicle(carHash, node.x, node.y, node.z + 0.5, heading, true, true)
  SetEntityAsMissionEntity(veh, true, true)
  SetVehicleSiren(veh, true)
  SetVehicleHasMutedSirens(veh, false)
  local unit = { veh = veh, peds = {} }
  for seat = -1, 0 do
    local ped = CreatePedInsideVehicle(veh, 6, pedHash, seat, true, true)
    SetEntityAsMissionEntity(ped, true, true)
    SetPedRelationshipGroupHash(ped, COP)
    GiveWeaponToPed(ped, joaat(WEAPONS[level] or WEAPONS[1]), 250, false, true)
    SetPedArmour(ped, level >= 4 and 100 or 40)
    SetPedAccuracy(ped, 25 + level * 6)
    SetPedCombatAttributes(ped, 46, true)   -- toujours combattre
    SetPedCombatAttributes(ped, 2, true)    -- tirs depuis le véhicule autorisés (utilisés à partir de 2 ★)
    SetPedCombatAbility(ped, level >= 4 and 2 or 1)
    -- 1 ★ : pas de réaction de combat spontanée (arrestation, pas de tir) ; levé dès 2 ★.
    SetBlockingOfNonTemporaryEvents(ped, level < FIRE_LEVEL)
    SetPedKeepTask(ped, true)
    unit.peds[#unit.peds + 1] = ped
  end
  SetModelAsNoLongerNeeded(carHash)
  SetModelAsNoLongerNeeded(pedHash)
  TaskVehicleChase(unit.peds[1], target)
  SetTaskVehicleChaseBehaviorFlag(unit.peds[1], 1, true)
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
    if DoesEntityExist(u.veh) then ids[#ids + 1] = NetworkGetNetworkIdFromEntity(u.veh) end
    for _, p in ipairs(u.peds) do if DoesEntityExist(p) then ids[#ids + 1] = NetworkGetNetworkIdFromEntity(p) end end
  end
  local key = table.concat(ids, ',')
  if key == lastReported or not incident then return end
  lastReported = key
  CreateThread(function() core:Rpc('police.units', { incidentId = incident.id, netIds = ids }) end)
end

local function releaseAll()
  for _, u in ipairs(units) do deleteUnit(u) end
  units = {}
  incident = nil
  lastReported = ''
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
        local u = spawnUnit(incident.level or 1, target)
        if u then units[#units + 1] = u end
      end
      -- Comportement selon le niveau (réévalué à chaque tour, ordre redonné seulement si le mode change) :
      --   1 ★ : à pied près du suspect → approche arme pointée, sans tirer (arrestation) ;
      --   2 ★ et plus : à pied → combat ; suspect en véhicule → le passager tire pendant que le conducteur poursuit.
      local level = incident.level or 1
      local onFoot = not IsPedInAnyVehicle(target, false)
      for _, u in ipairs(units) do
        if DoesEntityExist(u.veh) then
          local d = #(GetEntityCoords(u.veh) - tpos)
          local mode = u.mode or 'chase'
          if level >= FIRE_LEVEL then
            if onFoot and d < FOOT_DISTANCE then mode = 'combat'
            elseif not onFoot and d < DRIVEBY_DISTANCE and mode ~= 'combat' then mode = 'driveby'
            elseif mode == 'arrest' then mode = 'combat' end
          elseif onFoot and d < FOOT_DISTANCE then
            mode = 'arrest'
          end
          if mode ~= u.mode then
            u.mode = mode
            for i, p in ipairs(u.peds) do
              if DoesEntityExist(p) and not IsEntityDead(p) then
                SetBlockingOfNonTemporaryEvents(p, mode == 'arrest' or mode == 'chase' and level < FIRE_LEVEL)
                if mode == 'combat' then
                  if IsPedInAnyVehicle(p, false) then TaskLeaveVehicle(p, u.veh, 256) end
                  TaskCombatPed(p, target, 0, 16)
                elseif mode == 'arrest' then
                  if IsPedInAnyVehicle(p, false) then TaskLeaveVehicle(p, u.veh, 256) end
                  -- Marche vers le suspect en le tenant en joue, sans tirer (5e argument = false).
                  TaskGoToEntityWhileAimingAtEntity(p, target, target, 2.0, false, 1.0, 1.0, true, false, joaat('FIRING_PATTERN_FULL_AUTO'))
                elseif mode == 'driveby' and i > 1 then
                  TaskCombatPed(p, target, 0, 16) -- passager : tirs depuis le véhicule
                end
              end
            end
          end
        end
      end
      reportUnits()
      Wait(1000)
    else
      Wait(1500)
    end
  end
end)

AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() then releaseAll() end
end)
