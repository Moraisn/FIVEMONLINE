-- Infractions commises par le joueur local ; le serveur recoupe les entités et déduplique.
local core = exports['fw-core']
local recent = {}
local function report(kind, entity)
  local netId = 0
  if entity then
    if not DoesEntityExist(entity) then return end
    if not NetworkGetEntityIsNetworked(entity) then NetworkRegisterEntityAsNetworked(entity) end
    if not NetworkGetEntityIsNetworked(entity) then return end
    netId = NetworkGetNetworkIdFromEntity(entity)
  end
  local key = kind .. ':' .. netId
  local now = GetGameTimer()
  for k, untilAt in pairs(recent) do if untilAt <= now then recent[k] = nil end end
  if recent[key] then return end
  recent[key] = now + (kind == 'vehicle_theft' and 60000 or 5000) -- = déduplication serveur : pas de requête inutile
  CreateThread(function() core:Rpc('police.crime', { kind = kind, netId = netId }) end)
end

-- Ce complément couvre aussi les PNJ locaux et les collisions (absents de weaponDamageEvent).
AddEventHandler('entityDamaged', function(victim, culprit)
  local me = PlayerPedId()
  local vehicle = GetVehiclePedIsIn(me, false)
  if culprit ~= me and (vehicle == 0 or culprit ~= vehicle or GetPedInVehicleSeat(vehicle, -1) ~= me) then return end
  if not DoesEntityExist(victim) or not IsEntityAPed(victim) or IsPedAPlayer(victim) then return end
  CreateThread(function()
    Wait(150)
    if not DoesEntityExist(victim) then return end
    local wasDead = IsEntityDead(victim)
    report('damage', victim)
    -- Un civil peut succomber quelques instants après l'impact.
    Wait(1700)
    if not wasDead and DoesEntityExist(victim) and IsEntityDead(victim) then report('damage', victim) end
  end)
end)

CreateThread(function()
  local previousVehicle = 0
  while true do
    local me = PlayerPedId()
    if not IsEntityDead(me) then
      if IsPedShooting(me) then report('shots_fired') end
      local vehicle = GetVehiclePedIsIn(me, false)
      if vehicle ~= 0 and GetPedInVehicleSeat(vehicle, -1) == me then
        if vehicle ~= previousVehicle and not Entity(vehicle).state['fw:veh'] and not IsEntityAMissionEntity(vehicle) then
          report('vehicle_theft', vehicle)
        end
        previousVehicle = vehicle
      elseif vehicle == 0 then previousVehicle = 0 end
    end
    Wait(100)
  end
end)
