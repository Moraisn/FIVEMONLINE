-- Client RPC : requête/réponse vers le dispatcher serveur `fw:rpc`.
-- Le serveur valide nom, schéma, session et rate-limit ; le client ne décide de rien.

local pending = {}
local seq = 0
local TIMEOUT_MS = 10000

RegisterNetEvent('fw:rpc:reply', function(id, ok, payload)
  local p = pending[id]
  if not p then return end
  pending[id] = nil
  p:resolve({ ok = ok, data = payload })
end)

--- Appel bloquant (à utiliser dans un thread/coroutine).
--- @return table { ok = boolean, data = any }
function FW.Rpc(name, payload)
  seq = seq + 1
  local id = seq
  local p = promise.new()
  pending[id] = p
  TriggerServerEvent('fw:rpc', id, name, payload or {})
  SetTimeout(TIMEOUT_MS, function()
    if pending[id] then
      pending[id] = nil
      p:resolve({ ok = false, data = 'TIMEOUT' })
    end
  end)
  return Citizen.Await(p)
end

exports('Rpc', FW.Rpc)
