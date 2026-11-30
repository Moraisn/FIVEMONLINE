-- Pont fw-core → NUI : relaie les données SERVEUR vers l'interface (aucune valeur calculée ici).
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local ready = false
local queue = {}
local hudVisible = false
local inCinematic = false -- cinématique d'arrivée (fw-core/client/arrival.lua) : HUD masqué

local function send(msg)
  if ready then SendNUIMessage(msg) else queue[#queue + 1] = msg end
end

RegisterNUICallback('ready', function(_, cb)
  ready = true
  -- Racine du CDN des visuels (convar répliquée, publique) — D-115.
  SendNUIMessage({ action = 'fw:config', data = { cdnUrl = GetConvar('fw_cdn_url', '') } })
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

--- Message au format des écrans importés de Vision ({ action, data }), D-114.
exports('SendAction', function(action, data)
  if type(action) == 'string' and #action <= 64 then send({ action = action, data = data }) end
end)

--- Notification au format Vision (type, content, duration, name, subject…) depuis une autre ressource.
--- ATTENTION : `content` est interprété comme du HTML par la présentation par défaut → texte de confiance uniquement.
exports('Notify', function(data)
  if type(data) == 'table' then send({ action = 'nui:hud:create-notifications', data = data }) end
end)

-- Annonce du staff (serveur, permission vérifiée côté serveur) : présentation « annonce » de Vision.
RegisterNetEvent('fw:announce', function(a)
  if type(a) ~= 'table' or type(a.message) ~= 'string' then return end
  send({ action = 'nui:hud:create-notifications', data = { type = 'VISION', labeltype = tostring(a.by or 'Staff'), typeannonce = 'annonce', content = a.message, duration = 12 } })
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
  if type(b) == 'table' then send({ type = 'money:balances', cash = b.cash, bank = b.bank, crewBank = b.crewBank }) end
end)

RegisterNetEvent('fw:notify', function(n)
  if type(n) ~= 'table' or type(n.key) ~= 'string' then return end
  -- Activités illégales (braquages, gros braquages) : notification « personnage » de Vision (missioninfo.lua).
  if n.key:match('^robbery%.') or n.key:match('^heist%.') or n.key == 'police.raid' then return TriggerEvent('fw-ui:illegalNotify', n) end
  send({ type = 'notify', notification = n })
end)

AddEventHandler('fw:client:wantedChanged', function(level)
  send({ type = 'wanted', level = tonumber(level) or 0 })
end)

AddStateBagChangeHandler('fw:crew', ('player:%d'):format(GetPlayerServerId(PlayerId())), function(_, _, value)
  send({ type = 'crew', crew = value })
end)

-- Cinématique d'arrivée : HUD masqué, carte d'arrivée affichée puis retirée.
AddEventHandler('fw:client:cinematic', function(active)
  inCinematic = active == true
  if inCinematic then setHud(false) else send({ type = 'arrival:hide' }) end
end)

AddEventHandler('fw:client:arrival', function(a)
  if type(a) ~= 'table' then return end
  send({ type = 'arrival', name = a.name, zone = a.zone, street = a.street, time = a.time })
end)

-- Masquer le HUD pendant le menu pause et les écrans de chargement (boucle unique, 4 Hz).
CreateThread(function()
  while true do
    Wait(250)
    local shouldShow = LocalPlayer.state['fw:char'] ~= nil and not IsPauseMenuActive() and not IsScreenFadedOut() and not inCinematic and not FWUI.escapeOpen
    setHud(shouldShow)
  end
end)
