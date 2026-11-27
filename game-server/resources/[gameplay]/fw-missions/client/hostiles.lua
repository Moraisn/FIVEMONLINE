-- PNJ hostiles des missions (étapes « éliminer », D-121). Le serveur crée les ennemis (entités réseau) et constate
-- leur mort ; ici : (1) IA de combat appliquée par le client PROPRIÉTAIRE de chaque entité (tous les clients exécutent
-- ce fichier, la propriété réseau peut passer de l'un à l'autre), (2) blips rouges et compteur pour les participants.
-- STATUT : écrit, non testé en jeu.

local HOSTILE = joaat('FW_HOSTILE')
local configured = {}   -- entité → true (IA déjà appliquée par ce client)
local enemyBlips = {}   -- netId → blip
local state = nil       -- { runId, alive, total, netIds }

CreateThread(function()
  AddRelationshipGroup('FW_HOSTILE')
  SetRelationshipBetweenGroups(5, HOSTILE, joaat('PLAYER'))
  SetRelationshipBetweenGroups(5, joaat('PLAYER'), HOSTILE)
  SetRelationshipBetweenGroups(1, HOSTILE, joaat('COP'))   -- la police PNJ et les ennemis s'ignorent
  SetRelationshipBetweenGroups(1, joaat('COP'), HOSTILE)
  SetRelationshipBetweenGroups(0, HOSTILE, HOSTILE)
end)

local function applyAi(ped, info)
  SetPedRelationshipGroupHash(ped, HOSTILE)
  SetPedAccuracy(ped, math.max(5, math.min(100, tonumber(info.accuracy) or 30)))
  SetPedCombatAttributes(ped, 46, true)  -- toujours combattre
  SetPedCombatAttributes(ped, 5, true)   -- peut combattre à mains nues / tirer en se déplaçant
  SetPedCombatAbility(ped, 2)
  SetPedCombatRange(ped, 2)
  SetPedCombatMovement(ped, 2)           -- avance vers la cible
  SetPedFleeAttributes(ped, 0, false)
  SetPedDropsWeaponsWhenDead(ped, false)
  SetPedKeepTask(ped, true)
  TaskCombatHatedTargetsAroundPed(ped, 150.0, 0)
end

-- Boucle : appliquer l'IA aux ennemis dont ce client est propriétaire.
CreateThread(function()
  while true do
    for _, ped in ipairs(GetGamePool('CPed')) do
      if not configured[ped] and not IsPedAPlayer(ped) then
        local info = Entity(ped).state['fw:hostile']
        if info and NetworkGetEntityOwner(ped) == PlayerId() and not IsEntityDead(ped) then
          configured[ped] = true
          applyAi(ped, info)
        end
      end
    end
    for ped in pairs(configured) do if not DoesEntityExist(ped) then configured[ped] = nil end end
    Wait(750)
  end
end)

local function clearBlips()
  for _, b in pairs(enemyBlips) do RemoveBlip(b) end
  enemyBlips = {}
end

RegisterNetEvent('fw:mission:update', function(s)
  if type(s) ~= 'table' or type(s.enemies) ~= 'table' then state = nil; clearBlips(); return end
  state = { runId = s.runId, alive = s.enemies.alive or 0, total = s.enemies.total or 0, netIds = s.enemies.netIds or {} }
end)
RegisterNetEvent('fw:mission:end', function() state = nil; clearBlips() end)

-- Blips et compteur (participants).
CreateThread(function()
  while true do
    if state then
      local seen = {}
      for _, netId in ipairs(state.netIds) do
        if NetworkDoesNetworkIdExist(netId) then
          local ped = NetToPed(netId)
          if DoesEntityExist(ped) and not IsEntityDead(ped) then
            seen[netId] = true
            if not enemyBlips[netId] then
              local b = AddBlipForEntity(ped)
              SetBlipSprite(b, 270); SetBlipColour(b, 1); SetBlipScale(b, 0.7); SetBlipAsShortRange(b, false)
              BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName('Ennemi'); EndTextCommandSetBlipName(b)
              enemyBlips[netId] = b
            end
          end
        end
      end
      for netId, b in pairs(enemyBlips) do if not seen[netId] then RemoveBlip(b); enemyBlips[netId] = nil end end
      Wait(500)
    else
      Wait(1000)
    end
  end
end)

CreateThread(function()
  while true do
    if state and state.total > 0 then
      SetTextFont(4); SetTextScale(0.0, 0.48); SetTextColour(255, 80, 80, 230); SetTextCentre(true); SetTextOutline()
      BeginTextCommandDisplayText('STRING')
      AddTextComponentSubstringPlayerName(('Ennemis restants : %d / %d'):format(state.alive, state.total))
      EndTextCommandDisplayText(0.5, 0.92)
      Wait(0)
    else
      Wait(500)
    end
  end
end)

AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() then clearBlips() end
end)
