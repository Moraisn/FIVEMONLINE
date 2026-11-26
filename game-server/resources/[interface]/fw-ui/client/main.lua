-- Pont fw-core → NUI : relaie les données SERVEUR vers l'interface (aucune valeur calculée ici).
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local ready = false
local queue = {}
local hudVisible = false

local function send(msg)
  if ready then SendNUIMessage(msg) else queue[#queue + 1] = msg end
end

RegisterNUICallback('ready', function(_, cb)
  ready = true
  for _, m in ipairs(queue) do SendNUIMessage(m) end
  queue = {}
  cb({ ok = true })
end)

-- Appel RPC depuis l'interface (proxy vers fw-core). Le serveur valide tout ; on borne seulement le nom.
RegisterNUICallback('rpc', function(data, cb)
  if type(data) ~= 'table' or type(data.name) ~= 'string' or #data.name > 64 then
    return cb({ ok = false, data = 'INVALID' })
  end
  CreateThread(function()
    cb(core:Rpc(data.name, data.payload or {}))
  end)
end)

-- Relais générique UI → autres ressources clientes : l'écran `x` émet `x:action`, reçu via
-- AddEventHandler('fw-ui:x:action', handler). Événement LOCAL (jamais réseau). Nom borné.
RegisterNUICallback('emit', function(data, cb)
  if type(data) ~= 'table' or type(data.event) ~= 'string' or not data.event:match('^[a-z]+:[a-zA-Z]+$') then
    return cb({ ok = false })
  end
  TriggerEvent('fw-ui:' .. data.event, data.data)
  cb({ ok = true })
end)

--- Message vers l'interface depuis une autre ressource (ex. fw-character).
exports('Send', function(msg)
  if type(msg) == 'table' and type(msg.type) == 'string' then send(msg) end
end)

local function setHud(visible)
  if visible == hudVisible then return end
  hudVisible = visible
  send({ type = 'hud:visible', visible = visible })
end

local function refreshBalances()
  local res = core:Rpc('bank.balances', {})
  if res.ok then send({ type = 'money:balances', cash = res.data.cash, bank = res.data.bank }) end
end

-- Apparition du personnage : HUD visible, soldes et crew initiaux.
AddEventHandler('fw:client:spawned', function()
  CreateThread(function()
    refreshBalances()
    local crew = LocalPlayer.state['fw:crew']
    send({ type = 'crew', crew = crew })
    setHud(true)
  end)
end)

-- Soldes poussés par le serveur après chaque mouvement (services/money.ts → pushBalances).
RegisterNetEvent('fw:money:balances', function(b)
  if type(b) == 'table' then send({ type = 'money:balances', cash = b.cash, bank = b.bank }) end
end)

RegisterNetEvent('fw:notify', function(n)
  if type(n) == 'table' and type(n.key) == 'string' then send({ type = 'notify', notification = n }) end
end)

AddEventHandler('fw:client:wantedChanged', function(level)
  send({ type = 'wanted', level = tonumber(level) or 0 })
end)

AddStateBagChangeHandler('fw:crew', ('player:%d'):format(GetPlayerServerId(PlayerId())), function(_, _, value)
  send({ type = 'crew', crew = value })
end)

-- Masquer le HUD pendant le menu pause et les écrans de chargement (boucle unique, 4 Hz).
CreateThread(function()
  while true do
    Wait(250)
    local shouldShow = LocalPlayer.state['fw:char'] ~= nil and not IsPauseMenuActive() and not IsScreenFadedOut()
    setHud(shouldShow)
  end
end)
