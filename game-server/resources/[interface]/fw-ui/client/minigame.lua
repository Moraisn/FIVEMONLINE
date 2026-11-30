-- Mini-jeux des missions (D-124) : export bloquant Minigame(kind, difficulty) → true / false.
-- kind : 'hack' | 'drill'. Résultat indicatif : le serveur ne contrôle que la position et la durée de l'action.
-- STATUT : écrit, non testé en jeu.

local pending = nil

exports('Minigame', function(kind, difficulty)
  if pending then return false end
  local p = promise.new()
  pending = p
  FWUI.Open('minigame', { cursor = true })
  SendNUIMessage({ action = 'fw:minigame:open', data = { kind = kind == 'drill' and 'drill' or 'hack', difficulty = tonumber(difficulty) or 1 } })
  local ok = Citizen.Await(p)
  pending = nil
  FWUI.Close('minigame')
  return ok == true
end)

RegisterNUICallback('fw:minigame:result', function(d, cb)
  cb('ok')
  if pending then pending:resolve(type(d) == 'table' and d.success == true) end
end)

AddEventHandler('fw-ui:closed', function(id)
  if id == 'minigame' and pending then
    SendNUIMessage({ action = 'fw:minigame:open', data = false })
    pending:resolve(false)
  end
end)
