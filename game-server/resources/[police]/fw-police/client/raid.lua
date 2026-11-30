-- Descente de police = assaut de la planque (D-130). Le serveur crée les policiers (2 vagues, IA hostile appliquée
-- par fw-missions/client/hostiles.lua), tient le chrono et décide de l'issue (repoussée / saisie). Ici : alerte,
-- panneau d'information (temps restant, policiers restants), blips, zone, et le BOUCLAGE du quartier (voitures en
-- travers des routes autour + herses) posé par un seul défenseur (« hôte »), retiré à la fin.
-- STATUT : écrit, non testé en jeu.

local raid = nil          -- { id, label, entrance, total }
local zone, center = nil, nil
local copBlips = {}
local cordon = {}         -- entités du bouclage (hôte seulement)
local CORDON_RADIUS = 150.0

local function notify(message, color)
  exports['fw-ui']:IllegalNotify({ name = 'Indic', portrait = 'CHAR_BLOCKED', label = 'Descente', labelColor = '#c0392b', message = message, color = color or 'rouge', duration = 9 })
end

local function load(model)
  local h = joaat(model)
  if not IsModelInCdimage(h) then return nil end
  RequestModel(h)
  local deadline = GetGameTimer() + 4000
  while not HasModelLoaded(h) and GetGameTimer() < deadline do Wait(0) end
  return HasModelLoaded(h) and h or nil
end

local function clearCordon()
  for _, e in ipairs(cordon) do if DoesEntityExist(e) then DeleteEntity(e) end end
  cordon = {}
end

--- Bouclage : sur 4 axes autour de la planque, deux voitures en travers + une herse, à ~150 m.
local function buildCordon(entrance)
  clearCordon()
  local carHash, spikeHash = load('police2'), load('p_ld_stinger_s')
  if not carHash then return end
  local c = vector3(entrance.x + 0.0, entrance.y + 0.0, entrance.z + 0.0)
  for i = 0, 3 do
    local a = i * math.pi / 2 + 0.35
    local p = c + vector3(math.cos(a) * CORDON_RADIUS, math.sin(a) * CORDON_RADIUS, 0.0)
    local found, node = GetClosestVehicleNodeWithHeading(p.x, p.y, p.z, 1, 3.0, 0)
    if found and #(node - c) > 80.0 then
      local face = node - c
      local len = math.sqrt(face.x * face.x + face.y * face.y)
      face = vector3(face.x / len, face.y / len, 0.0)
      local right = vector3(-face.y, face.x, 0.0)
      local heading = GetHeadingFromVector_2d(face.x, face.y)
      for _, side in ipairs({ -1, 1 }) do
        local q = node + right * (2.8 * side)
        local car = CreateVehicle(carHash, q.x, q.y, q.z + 0.3, heading + 90.0, true, true)
        if car ~= 0 then
          SetEntityAsMissionEntity(car, true, true)
          SetVehicleOnGroundProperly(car)
          SetVehicleSiren(car, true)
          SetVehicleDoorsLocked(car, 2)
          FreezeEntityPosition(car, true)
          cordon[#cordon + 1] = car
        end
      end
      if spikeHash then
        local sp = node - face * 8.0
        local spike = CreateObject(spikeHash, sp.x, sp.y, sp.z, true, true, false)
        if spike ~= 0 then
          SetEntityHeading(spike, heading + 90.0)
          PlaceObjectOnGroundProperly(spike)
          FreezeEntityPosition(spike, true)
          SetEntityAsMissionEntity(spike, true, true)
          Entity(spike).state:set('fw:stinger', true, true)
          cordon[#cordon + 1] = spike
        end
      end
    end
  end
  SetModelAsNoLongerNeeded(carHash)
  if spikeHash then SetModelAsNoLongerNeeded(spikeHash) end
end

local function clearBlips()
  for _, b in pairs(copBlips) do RemoveBlip(b) end
  copBlips = {}
end

local function clearAll()
  clearBlips()
  if zone then RemoveBlip(zone) end
  if center then RemoveBlip(center) end
  zone, center = nil, nil
  clearCordon()
  exports['fw-ui']:MissionInfo(nil)
  raid = nil
end

local function panel(d)
  exports['fw-ui']:MissionInfo({
    title = ('Descente : %s'):format(d.label or 'planque'),
    steps = {
      { titre = 'Les policiers encerclent la planque', icon = 'goto', validate = true, inProgress = false },
      { titre = 'Défendez la planque', label = (d.wave or 1) >= 2 and 'Renforts arrivés : tenez bon' or 'Défendez la planque', icon = 'eliminate', validate = false, inProgress = true },
    },
    timeLeft = d.left, timeTotal = d.total, counter = ('%d'):format(d.alive or 0), counterLabel = (d.wave or 1) >= 2 and 'Policiers restants (renforts)' or 'Policiers restants',
  })
end

RegisterNetEvent('fw:raid:start', function(d)
  if type(d) ~= 'table' then return end
  clearAll()
  raid = { id = d.id, label = d.label, entrance = d.entrance, total = d.seconds }
  local e = d.entrance
  zone = AddBlipForRadius(e.x + 0.0, e.y + 0.0, e.z + 0.0, CORDON_RADIUS)
  SetBlipColour(zone, 1); SetBlipAlpha(zone, 90)
  center = AddBlipForCoord(e.x + 0.0, e.y + 0.0, e.z + 0.0)
  SetBlipSprite(center, 161); SetBlipColour(center, 1); SetBlipRoute(center, true)
  BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName('Descente de police'); EndTextCommandSetBlipName(center)
  notify(('Les flics débarquent à « %s » ! Tenez la planque %d secondes : s’il n’en reste aucun debout, ils repartent.'):format(d.label or '?', tonumber(d.seconds) or 120))
  PlaySoundFrontend(-1, 'TIMER_STOP', 'HUD_MINI_GAME_SOUNDSET', true)
  if d.host and d.cordon then CreateThread(function() buildCordon(e) end) end
end)

RegisterNetEvent('fw:raid:update', function(d)
  if type(d) ~= 'table' then return end
  if not raid or raid.id ~= d.id then raid = { id = d.id, label = d.label, entrance = d.entrance, total = d.total } end
  panel(d)
end)

RegisterNetEvent('fw:raid:end', function(d)
  local label = (type(d) == 'table' and d.label) or (raid and raid.label) or '?'
  clearAll()
  if type(d) ~= 'table' then return end
  if d.result == 'repelled' then
    notify(('Descente repoussée à « %s » : les flics battent en retraite… pour le moment.'):format(label), 'vert')
  elseif d.result == 'seized' then
    notify(('Les flics ont pris « %s ». Ils fouillent le coffre.'):format(label))
  end
end)

-- Blips rouges sur les policiers de l'assaut.
CreateThread(function()
  while true do
    if raid then
      local seen = {}
      for _, ped in ipairs(GetGamePool('CPed')) do
        local tag = Entity(ped).state['fw:raidcop']
        if tag and tag.raid == raid.id and not IsEntityDead(ped) then
          seen[ped] = true
          if not copBlips[ped] then
            local b = AddBlipForEntity(ped)
            SetBlipSprite(b, 270); SetBlipColour(b, 1); SetBlipScale(b, 0.7)
            BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName('Policier'); EndTextCommandSetBlipName(b)
            copBlips[ped] = b
          end
        end
      end
      for ped, b in pairs(copBlips) do if not seen[ped] then RemoveBlip(b); copBlips[ped] = nil end end
      Wait(700)
    else
      Wait(1500)
    end
  end
end)

AddEventHandler('onResourceStop', function(res) if res == GetCurrentResourceName() then clearAll() end end)
