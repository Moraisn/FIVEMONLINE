-- Adaptateur framework LB Phone (côté serveur) — à copier dans lb-phone/server/custom/frameworks/fw.lua
-- avec Config.Framework = "fw" dans la config de LB Phone. N'appelle QUE des exports de fw-core / fw-phone-bridge.
-- Fonctions attendues : https://docs.lbscripts.com/phone/custom-framework/server/ (lu le 2026-11-26)
-- STATUT : installé dans lb-phone (copie de Vision, v2.7.3) le 2026-11-26 ; non testé en jeu.
if Config.Framework ~= "fw" then return end

local core = exports['fw-core']
local bridge = exports['fw-phone-bridge']

function GetIdentifier(source)
  local charId = core:GetCharacterId(source)
  return charId and ('char:' .. charId) or nil
end

-- LB Phone appelle HasItem(source, itemName) ; pas d'objet téléphone requis (Config.Item.Require = false).
function HasItem(source, itemName)
  return true
end

function HasPhoneItem(source, number)
  return true -- pas d'objet téléphone requis au lancement (décision de design à confirmer)
end

function GetCharacterName(source)
  return bridge:GetCharacterName(source)
end

function GetBalance(source)
  return bridge:GetBankBalance(source)
end

-- Chaque mouvement passe par le registre (idempotent, journalisé, motif phone:*).
function AddMoney(source, amount)
  return bridge:PhoneMoney(source, math.floor(amount), 'credit')
end

function RemoveMoney(source, amount)
  return bridge:PhoneMoney(source, math.floor(amount), 'debit')
end

function AddMoneyOffline(identifier, amount)
  return bridge:PhoneMoneyOffline(identifier, math.floor(amount))
end

function GetPlayerVehicles(source)
  return bridge:GetVehicles(source) -- { plate, type, location, model, statistics, impounded }
end

function GetVehicle(source, plate)
  return bridge:GetVehicle(source, plate)
end

function IsAdmin(source)
  return IsPlayerAceAllowed(source, 'fw.admin')
end

-- « Job / company » LB Phone = crew du joueur.
function GetJob(source)
  return bridge:GetCrewAsJob(source) or '' -- chaîne vide = aucun « job » (attendu par LB Phone)
end

function GetEmployees(job) return bridge:GetCrewEmployees(job, true) end
function GetAllEmployees(job) return bridge:GetCrewEmployees(job, false) end
function RefreshCompanies() end
