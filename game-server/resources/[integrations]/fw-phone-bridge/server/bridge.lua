-- fw-phone-bridge serveur : services exposés à l'adaptateur LB Phone. STATUT : partiel, non testé.
local core = exports['fw-core']

local function key(prefix)
  -- Clé d'idempotence unique par opération (l'appelant LB Phone ne fournit pas d'identifiant d'opération).
  return ('%s:%d:%d'):format(prefix, os.time(), math.random(1, 1e9))
end

exports('GetCharacterName', function(source)
  local char = Player(source).state['fw:char']
  if not char then return nil, nil end
  local first, last = char.name:match('^(%S+)%s+(.+)$')
  return first, last
end)

exports('GetBankBalance', function(source)
  local charId = core:GetCharacterId(source)
  if not charId then return 0 end
  return core:GetBalance(core:EnsureAccount('PLAYER', charId, 'bank'))
end)

-- TODO(Phase 6) : préciser la contrepartie des crédits/débits LB Phone (virement entre joueurs ?
-- paiement à une entreprise ?). En attendant, toute opération est refusée plutôt que de créer de l'argent.
exports('PhoneMoney', function(source, amount, direction)
  print(('[fw-phone-bridge] refus PhoneMoney %s %d (src=%d) : contrepartie non définie'):format(direction, amount, source))
  return false
end)

exports('PhoneMoneyOffline', function(identifier, amount)
  print(('[fw-phone-bridge] refus PhoneMoneyOffline %s %d : contrepartie non définie'):format(identifier, amount))
  return false
end)

exports('GetVehicles', function(source) return {} end)       -- fw-vehicles (Phase 2)
exports('GetVehicle', function(source, plate) return nil end)
exports('GetCrewAsJob', function(source) return nil end)     -- fw-crews (Phase 2)
exports('GetCrewEmployees', function(job, onlineOnly) return {} end)
