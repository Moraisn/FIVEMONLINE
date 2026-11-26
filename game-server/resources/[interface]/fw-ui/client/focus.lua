-- Pile de focus NUI : une seule source de vérité pour SetNuiFocus (DESIGN_SYSTEM : règle de focus).
-- Chaque interface ouverte empile une entrée ; le focus effectif est celui du sommet.
-- Échap / Retour ferme toujours le sommet. STATUT : écrit, non testé en jeu.

local stack = {}

local function apply()
  local top = stack[#stack]
  if top then
    SetNuiFocus(true, top.cursor)
    SetNuiFocusKeepInput(top.keepInput)
  else
    SetNuiFocus(false, false)
    SetNuiFocusKeepInput(false)
  end
end

local function indexOf(id)
  for i, entry in ipairs(stack) do
    if entry.id == id then return i end
  end
end

--- Ouvre une interface. opts : { cursor = true, keepInput = false }
local function open(id, opts)
  opts = opts or {}
  local i = indexOf(id)
  if i then table.remove(stack, i) end
  -- locked = true : Échap ne ferme pas (écran obligatoire, ex. création du premier personnage).
  stack[#stack + 1] = { id = id, cursor = opts.cursor ~= false, keepInput = opts.keepInput == true, locked = opts.locked == true }
  apply()
  SendNUIMessage({ type = 'focus', id = id, open = true })
end

local function close(id)
  local i = id and indexOf(id) or #stack
  if not i or i == 0 then return end
  local entry = table.remove(stack, i)
  apply()
  SendNUIMessage({ type = 'focus', id = entry.id, open = false })
  TriggerEvent('fw-ui:closed', entry.id)
end

FWUI = FWUI or {}
FWUI.Open = open
FWUI.Close = close
FWUI.HasFocus = function() return #stack > 0 end

exports('Open', open)
exports('Close', close)
exports('HasFocus', FWUI.HasFocus)

RegisterNUICallback('close', function(_, cb)
  local top = stack[#stack]
  if top and not top.locked then close(nil) end
  cb({ ok = true })
end)

-- Filet de sécurité : si la ressource redémarre, ne jamais laisser le joueur bloqué avec le curseur.
AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() then SetNuiFocus(false, false) end
end)
