-- Écrans des propriétés (D-120) : agence immobilière, panneau intérieur, tableau des braquages (src/properties).
-- Ouverts par fw-properties (export PropertyScreen) ; les écrans appellent eux-mêmes les RPC property.* / heist.*.
-- Ici : focus, fermeture, GPS, actions du panneau intérieur (sortir, coffre, tableau, personnaliser).
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local current = nil      -- écran ouvert : 'agency' | 'interior' | 'board'
local interior = nil     -- dernier bien dans lequel on se trouve (envoyé par fw-properties)

local MESSAGES = { agency = 'fw:properties:agency', interior = 'fw:properties:interior', board = 'fw:properties:board', computer = 'fw:properties:computer' }

local function hide(screen)
  if MESSAGES[screen] then SendNUIMessage({ action = MESSAGES[screen], data = { visible = false } }) end
end

local function show(screen, data)
  if current and current ~= screen then hide(current) end
  current = screen
  FWUI.Open('properties', { cursor = true })
  local payload = data or {}
  payload.visible = true
  SendNUIMessage({ action = MESSAGES[screen], data = payload })
end

local function closeAll()
  if current then hide(current) end
  current = nil
  FWUI.Close('properties')
end

--- Ouvre un écran : 'agency' ({ focus, atDoor }), 'interior' ({ info }), 'board'.
exports('PropertyScreen', function(screen, data)
  if not MESSAGES[screen] then return end
  if screen == 'interior' and type(data) == 'table' and data.info then interior = data.info end
  show(screen, data)
end)

AddEventHandler('fw-ui:closed', function(id)
  if id == 'properties' and current then hide(current); current = nil end
end)

RegisterNUICallback('fw:properties:close', function(_, cb)
  cb('ok')
  closeAll()
end)

RegisterNUICallback('fw:properties:gps', function(p, cb)
  cb('ok')
  if type(p) == 'table' and tonumber(p.x) and tonumber(p.y) then
    SetNewWaypoint(p.x + 0.0, p.y + 0.0)
    exports['fw-ui']:Notify({ type = 'BLEU', content = 'Itinéraire placé sur le GPS.', duration = 4 })
  end
end)

RegisterNUICallback('fw:properties:action', function(data, cb)
  cb('ok')
  local action = type(data) == 'table' and data.action or nil
  closeAll()
  CreateThread(function()
    if action == 'exit' then
      local r = core:Rpc('property.exit', {})
      if not r.ok then exports['fw-ui']:Notify({ type = 'ROUGE', content = 'Approchez-vous de la porte.', duration = 4 }) end
    elseif action == 'stash' and interior then
      local r = core:Rpc('property.stash', { ownedId = interior.ownedId })
      if r.ok then exports['fw-ui']:OpenWithData(r.data)
      else exports['fw-ui']:Notify({ type = 'ROUGE', content = ('Coffre indisponible (%s)'):format(tostring(r.data)), duration = 4 }) end
    elseif action == 'board' then
      show('board')
    elseif action == 'computer' then
      show('computer')
    elseif action == 'customize' and interior then
      show('agency', { focus = interior.catalogKey })
    end
  end)
end)
