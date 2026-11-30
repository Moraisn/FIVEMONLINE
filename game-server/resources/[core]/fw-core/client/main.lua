-- fw-core client : neutralisation du wanted natif, rapport d'activité (AFK), lecture des state bags.
-- STATUT : écrit, NON testé en jeu.

local lastInputAt = GetGameTimer()
local lastPos = nil

-- ── Police native désactivée (D-107) ─────────────────────────────────────────
local function disableNativePolice()
  local playerId = PlayerId()
  SetMaxWantedLevel(0)
  ClearPlayerWantedLevel(playerId)
  SetPoliceIgnorePlayer(playerId, (tonumber(LocalPlayer.state['fw:wanted']) or 0) == 0)
  SetDispatchCopsForPlayer(playerId, false)
  for service = 1, 15 do
    EnableDispatchService(service, false)
  end
end

CreateThread(function()
  if not FW.Config.disableNativeWanted then return end
  -- Réappliqué périodiquement : certaines natives sont réinitialisées au respawn / changement de modèle.
  while true do
    disableNativePolice()
    Wait(5000)
  end
end)

-- ── Activité joueur (le serveur détermine l'AFK, D-104) ─────────────────────
CreateThread(function()
  while true do
    Wait(500)
    if IsControlPressed(0, 32) or IsControlPressed(0, 33) or IsControlPressed(0, 34) or IsControlPressed(0, 35)
      or IsControlPressed(0, 24) or IsControlPressed(0, 71) or IsControlPressed(0, 72) then
      lastInputAt = GetGameTimer()
    end
  end
end)

CreateThread(function()
  while true do
    Wait(FW.Config.activityReportInterval)
    local ped = PlayerPedId()
    local pos = GetEntityCoords(ped)
    local moved = lastPos and #(pos - lastPos) >= FW.Config.activityMinMove
    lastPos = pos
    local idleMs = GetGameTimer() - lastInputAt
    -- Rapport léger ; le serveur recoupe avec la position serveur (GetEntityCoords côté serveur).
    TriggerServerEvent('fw:rpc', 0, 'presence.activity', { idleMs = idleMs, moved = moved and true or false })
  end
end)

-- ── State bags (lecture seule côté client) ──────────────────────────────────
AddStateBagChangeHandler('fw:wanted', ('player:%d'):format(GetPlayerServerId(PlayerId())), function(_, _, value)
  TriggerEvent('fw:client:wantedChanged', value or 0)
end)
