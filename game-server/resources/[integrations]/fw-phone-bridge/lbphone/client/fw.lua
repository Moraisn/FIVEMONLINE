-- Adaptateur framework LB Phone (côté client) — copié dans lb-phone/client/custom/frameworks/fw.lua.
-- Le téléphone s'active quand le personnage est chargé (State Bag fw:char posé par fw-core) et se coupe à la déconnexion.
-- Pas de jobs / entreprises chez nous pour l'instant : fonctions « entreprise » neutres.
-- STATUT : écrit, non testé en jeu.
if Config.Framework ~= "fw" then return end

local function loaded() return LocalPlayer.state['fw:char'] ~= nil end

AddStateBagChangeHandler('fw:char', ('player:%d'):format(GetPlayerServerId(PlayerId())), function(_, _, value)
  if value ~= nil then
    FetchPhone()
  else
    LogOut()
  end
end)

while not loaded() do Wait(500) end

FrameworkLoaded = true
-- Portefeuille : solde bancaire poussé en direct (fw-core envoie fw:money:balances après chaque mouvement).
RegisterNetEvent('fw:money:balances', function(b)
  if type(b) == 'table' and tonumber(b.bank) then SendReactMessage('wallet:setBalance', math.floor(b.bank)) end
end)


function HasItem(itemName)
  return true -- Config.Item.Require = false
end

function HasJob(jobs)
  return false
end

function GetCompanyData()
  return nil
end

function DepositMoney(amount) return false end
function WithdrawMoney(amount) return false end
function HireEmployee(source) return false end
function FireEmployee(id) return false end
function SetGrade(id, grade) return false end
