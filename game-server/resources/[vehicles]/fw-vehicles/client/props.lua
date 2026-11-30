-- État des véhicules (D-122) : le serveur publie `fw:vehprops` sur l'entité (pièces, couleurs, vitres, santé) ;
-- le client propriétaire réseau l'applique. Aucune valeur n'est renvoyée au serveur : l'état payé est celui du serveur.
-- Export ApplyProps(veh, props) : utilisé aussi par l'aperçu de l'atelier (fw-ui).
-- STATUT : écrit, non testé en jeu.

local SLOTS = { engine = 11, brakes = 12, transmission = 13, suspension = 15, armour = 16, spoiler = 0, frontBumper = 1, rearBumper = 2,
  skirts = 3, exhaust = 4, grille = 6, hood = 7, fenders = 8, roof = 10, horn = 14, wheels = 23 }

local function applyProps(veh, p)
  if not veh or veh == 0 or not DoesEntityExist(veh) or type(p) ~= 'table' then return false end
  SetVehicleModKit(veh, 0)
  local mods = type(p.mods) == 'table' and p.mods or {}
  for key, slot in pairs(SLOTS) do
    local idx = tonumber(mods[key]) or -1
    if idx >= GetNumVehicleMods(veh, slot) then idx = -1 end
    SetVehicleMod(veh, slot, idx, false)
  end
  ToggleVehicleMod(veh, 18, p.turbo == true)
  ToggleVehicleMod(veh, 22, p.xenon == true)
  if type(p.colors) == 'table' then
    SetVehicleColours(veh, p.colors.primary or 0, p.colors.secondary or 0)
    SetVehicleExtraColours(veh, p.colors.pearl or 0, p.colors.wheel or 0)
  end
  SetVehicleWindowTint(veh, tonumber(p.tint) or 0)
  if p.fix then
    SetVehicleFixed(veh)
    SetVehicleDeformationFixed(veh)
    SetVehicleEngineHealth(veh, 1000.0)
    SetVehicleBodyHealth(veh, 1000.0)
    SetVehiclePetrolTankHealth(veh, 1000.0)
  elseif type(p.health) == 'table' then
    SetVehicleEngineHealth(veh, math.max(0.0, (p.health.engine or 1000) + 0.0))
    SetVehicleBodyHealth(veh, math.max(0.0, (p.health.body or 1000) + 0.0))
    SetVehiclePetrolTankHealth(veh, math.max(0.0, (p.health.tank or 1000) + 0.0))
  end
  return true
end
exports('ApplyProps', applyProps)

-- Applications en attente : l'entité doit exister localement et nous appartenir (réseau).
local pending = {}   -- netId → { props, v }
local applied = {}   -- netId → version appliquée

AddStateBagChangeHandler('fw:vehprops', nil, function(bagName, _, value)
  if type(value) ~= 'table' then return end
  local netId = tonumber(bagName:match('^entity:(%d+)$'))
  if netId then pending[netId] = value end
end)

CreateThread(function()
  while true do
    local me = PlayerId()
    -- Véhicule conduit : rattrapage si l'état publié n'a pas encore été appliqué ici (changement de propriétaire).
    local veh = GetVehiclePedIsIn(PlayerPedId(), false)
    if veh ~= 0 and NetworkGetEntityIsNetworked(veh) then
      local netId = NetworkGetNetworkIdFromEntity(veh)
      local st = Entity(veh).state['fw:vehprops']
      if type(st) == 'table' and applied[netId] ~= st.v and not pending[netId] then pending[netId] = st end
    end
    for netId, p in pairs(pending) do
      if NetworkDoesNetworkIdExist(netId) then
        local ent = NetToVeh(netId)
        if ent ~= 0 and NetworkGetEntityOwner(ent) == me and not LocalPlayer.state['fw:customsPreview'] then
          if applyProps(ent, p) then applied[netId] = p.v; pending[netId] = nil end
        elseif ent ~= 0 and NetworkGetEntityOwner(ent) ~= me then
          applied[netId] = p.v; pending[netId] = nil   -- appliqué par son propriétaire, synchronisé par le jeu
        end
      end
    end
    Wait(500)
  end
end)
