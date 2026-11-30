-- fw-phone-bridge serveur : services exposés à l'adaptateur LB Phone (lb-phone/server/custom/frameworks/fw.lua).
-- Toute la logique est dans fw-core (services/phone.ts), appelée par l'événement LOCAL `fw:phone:op` avec une
-- fonction de rappel : on attend le résultat (Citizen.Await) au lieu d'appeler des exports asynchrones.
-- Argent : virements via un compte de transit du registre, aucune création d'argent possible (D-126).
-- STATUT : écrit, non testé en jeu.

local function op(name, a, b, fallback)
  local p = promise.new()
  TriggerEvent('fw:phone:op', name, a, b, function(result) p:resolve(result) end)
  SetTimeout(5000, function() if p.state == 0 then p:resolve(fallback) end end) -- jamais bloquer LB Phone
  return Citizen.Await(p)
end

exports('GetCharacterName', function(source)
  local char = Player(source).state['fw:char']
  if not char or type(char.name) ~= 'string' then return nil, nil end
  local first, last = char.name:match('^(%S+)%s+(.+)$')
  return first or char.name, last or ''
end)

exports('GetBankBalance', function(source)
  return tonumber(op('balance', source, nil, 0)) or 0
end)

-- RemoveMoney / AddMoney de LB Phone (portefeuille, envoi d'argent par message).
exports('PhoneMoney', function(source, amount, direction)
  amount = math.floor(tonumber(amount) or 0)
  if amount <= 0 then return false end
  return op(direction == 'debit' and 'debit' or 'credit', source, amount, false) == true
end)

exports('PhoneMoneyOffline', function(identifier, amount)
  return op('creditOffline', identifier, math.floor(tonumber(amount) or 0), false) == true
end)

-- Application Garage intégrée (lecture seule : la livraison passe par l'application Mécano).
exports('GetVehicles', function(source) return op('vehicles', source, nil, {}) or {} end)
exports('GetVehicle', function(source, plate) return nil end) -- valet LB Phone désactivé (anti-duplication)
exports('GetCrewAsJob', function(source) return nil end)
exports('GetCrewEmployees', function(job, onlineOnly) return {} end)
