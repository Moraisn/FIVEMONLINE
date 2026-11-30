-- Applications et contacts LB Phone (D-125). Uniquement des exports documentés de LB Phone
-- (AddCustomApp, CreateCustomNumber, AddContact, CreateCall, EndCustomCall, SendNotification, OpenApp) :
-- https://docs.lbscripts.com/phone/custom-apps/ et /phone/exports/client-exports/ (lus le 2026-11-28).
-- Les applications (fw-phone-bridge/ui) n'appellent fw-core que par une liste blanche de routes ; le serveur
-- vérifie tout (positions, propriété, paiements). STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local RES = GetCurrentResourceName()
local ICON = ('https://cfx-nui-%s/ui/dist/icons/%%s.svg'):format(RES)

local APPS = {
  { identifier = 'fw-heists', name = 'Braquages', description = 'Planification des gros braquages', icon = 'heists', page = 'heists' },
  { identifier = 'fw-mechanic', name = 'Mécano', description = 'Livraison de vos véhicules, assurance', icon = 'mechanic', page = 'mechanic' },
  { identifier = 'fw-crew', name = 'Crew', description = 'Membres, niveau et banque de votre crew', icon = 'crew', page = 'crew' },
}

-- Contacts joignables (numéros personnalisés : l'appel est pris par ce script, pas par un joueur).
local CONTACTS = {
  brain = { number = '5550100', first = 'Le', last = 'cerveau', portrait = 'CHAR_LESTER' },
  mechanic = { number = '5550111', first = 'Mécano', last = '', portrait = 'CHAR_MP_MECHANIC' },
  insurance = { number = '5550122', first = 'Assurance', last = 'véhicules', portrait = 'CHAR_MP_MORS_MUTUAL' },
}

-- Routes fw-core accessibles depuis les applications (le serveur revérifie chaque appel).
local ALLOWED = { ['heist.phone'] = true, ['vehicle.list'] = true, ['vehicle.insurance'] = true, ['crew.phone'] = true, ['crew.deposit'] = true, ['crew.withdraw'] = true }

local function phone() return GetResourceState('lb-phone') == 'started' end
local function notifyPhone(app, title, content, buttons)
  if not phone() then return end
  exports['lb-phone']:SendNotification({ app = app, title = title, content = content, customData = buttons and { buttons = buttons } or nil })
end
local function requestId() return ('%x%x%x'):format(GetGameTimer(), math.random(0, 0xFFFFFF), GetPlayerServerId(PlayerId())) end

-- ── Applications ─────────────────────────────────────────────────────────────
local function registerApps()
  for _, app in ipairs(APPS) do
    local ok, err = exports['lb-phone']:AddCustomApp({
      identifier = app.identifier, name = app.name, description = app.description, developer = 'MERIDIAN',
      defaultApp = true, size = 2048, icon = ICON:format(app.icon), ui = RES .. '/ui/dist/' .. app.page .. '.html', fixBlur = true,
    })
    if not ok then print(('[fw-phone-bridge] AddCustomApp %s : %s'):format(app.identifier, tostring(err))) end
  end
end

RegisterNUICallback('fw:rpc', function(d, cb)
  if type(d) ~= 'table' or not ALLOWED[d.name] then return cb({ ok = false, data = 'NOT_ALLOWED' }) end
  cb(core:Rpc(d.name, type(d.payload) == 'table' and d.payload or {}))
end)

RegisterNUICallback('fw:phone:gps', function(p, cb)
  if type(p) == 'table' and tonumber(p.x) and tonumber(p.y) then
    SetNewWaypoint(p.x + 0.0, p.y + 0.0)
    return cb({ ok = true, data = {} })
  end
  cb({ ok = false, data = 'BAD_SPOT' })
end)

RegisterNUICallback('fw:phone:mechanicConfig', function(_, cb)
  local c = GlobalState['fw:cfg:customs'] or {}
  cb({ ok = true, data = { deliveryFee = tonumber(c.deliveryFee) or 500 } })
end)

RegisterNUICallback('fw:phone:locate', function(p, cb)
  local r = core:Rpc('vehicle.locate', { vehicleId = tonumber(p and p.vehicleId) or 0 })
  if r.ok then SetNewWaypoint(r.data.x + 0.0, r.data.y + 0.0) end
  cb(r)
end)

--- Point de livraison : nœud de route le plus proche d'un point situé devant le joueur (le serveur revérifie la distance).
local function deliverySpot()
  local ped = PlayerPedId()
  local me = GetEntityCoords(ped)
  local ahead = GetOffsetFromEntityInWorldCoords(ped, 0.0, 25.0, 0.0)
  for nth = 1, 8 do
    local found, pos, heading = GetNthClosestVehicleNodeWithHeading(ahead.x, ahead.y, ahead.z, nth, 1, 3.0, 0)
    if found then
      local d = #(pos - me)
      if d >= 8.0 and d <= 120.0 then return { x = pos.x, y = pos.y, z = pos.z + 0.5, w = heading } end
    end
  end
  return nil
end

RegisterNUICallback('fw:phone:deliver', function(p, cb)
  local at = deliverySpot()
  if not at then return cb({ ok = false, data = 'BAD_SPOT' }) end
  local r = core:Rpc('vehicle.deliver', { vehicleId = tonumber(p and p.vehicleId) or 0, at = at, requestId = requestId() })
  if r.ok then
    SetNewWaypoint(at.x, at.y)
    notifyPhone('fw-mechanic', 'Mécano', ('Votre véhicule (%s) vous attend, je l’ai garé tout près.'):format(r.data.plate or ''))
  end
  cb(r)
end)

-- ── Contacts : appels pris par le script (répliques en sous-titres) ─────────
local function subtitle(text, ms)
  BeginTextCommandPrint('STRING')
  AddTextComponentSubstringPlayerName(text)
  EndTextCommandPrint(ms, true)
end

local function talk(lines, onDone)
  CreateThread(function()
    Wait(900)
    for _, l in ipairs(lines) do
      subtitle(l, 3800)
      Wait(4000)
    end
    exports['lb-phone']:EndCustomCall()
    if onDone then onDone() end
  end)
end

local function brainLines()
  local r = core:Rpc('heist.phone', {})
  if not r.ok then return { 'Pas maintenant, je te rappelle.' } end
  for _, h in ipairs(r.data.heists or {}) do
    if h.started and (h.cooldownSeconds or 0) == 0 then
      if h.ready then return { ('C’est moi. %s : tout est prêt.'):format(h.label), 'Retrouve ton équipe au tableau de la planque et lance la finale.' } end
      return { ('C’est moi. On en est où sur %s ?'):format(h.label), ('Prochaine étape — %s.'):format(h.next), 'Le reste se passe au tableau. Ne m’appelle pas pour rien.' }
    end
  end
  if #(r.data.hideouts or {}) == 0 then return { 'Tu veux bosser avec moi ? Trouve-toi d’abord une planque.', 'L’agence immobilière en a. Rappelle-moi quand c’est fait.' } end
  return { 'J’ai des plans pour toi.', 'Passe au tableau de ta planque, choisis un coup, et on commence la mise en place.' }
end

local HANDLERS = {
  brain = function(call)
    call.setName('Le cerveau')
    call.accept()
    CreateThread(function() talk(brainLines()) end)
  end,
  mechanic = function(call)
    call.setName('Mécano')
    call.accept()
    talk({ 'Garage, j’écoute.', 'Dis-moi quel véhicule je t’amène, je t’envoie la liste.' }, function() exports['lb-phone']:OpenApp('fw-mechanic') end)
  end,
  insurance = function(call)
    call.setName('Assurance')
    call.accept()
    talk({ 'Service sinistres, bonjour.', 'Vos véhicules détruits sont dans l’application Mécano, onglet Assurance. La franchise est prélevée sur votre compte.' },
      function() exports['lb-phone']:OpenApp('fw-mechanic') end)
  end,
}

local function registerContacts()
  for key, c in pairs(CONTACTS) do
    local ok, why = exports['lb-phone']:CreateCustomNumber(c.number, { onCall = function(call) HANDLERS[key](call) end })
    if not ok then print(('[fw-phone-bridge] CreateCustomNumber %s : %s'):format(c.number, tostring(why))) end
  end
end

local function addContacts()
  for _, c in pairs(CONTACTS) do
    exports['lb-phone']:AddContact({ number = c.number, firstname = c.first, lastname = c.last })
  end
end

-- Bouton « Rappeler » des notifications.
AddEventHandler('fw-phone:callContact', function(a, b)
  local d = type(b) == 'table' and b or a
  local c = type(d) == 'table' and CONTACTS[d.contact] or nil
  if c then exports['lb-phone']:CreateCall({ number = c.number }) end
end)

RegisterNUICallback('fw:phone:call', function(p, cb)
  cb({ ok = true, data = {} })
  local c = type(p) == 'table' and CONTACTS[p.contact] or nil
  if c then exports['lb-phone']:CreateCall({ number = c.number }) end
end)

-- Notifications du téléphone pour les gros braquages (en plus de la notification « personnage » à l'écran).
RegisterNetEvent('fw:notify', function(n)
  if type(n) ~= 'table' or type(n.key) ~= 'string' then return end
  local call = { { title = 'Rappeler', event = 'fw-phone:callContact', server = false, data = { contact = 'brain' }, remove = true } }
  if n.key == 'heist.scoped' then
    notifyPhone('fw-heists', 'Le cerveau', ('Repérage de « %s » terminé. Cible : %s. Choisis ton approche.'):format(n.label or '?', n.target or '?'), call)
  elseif n.key == 'heist.prep' then
    local left = tonumber(n.left) or 0
    notifyPhone('fw-heists', 'Le cerveau', left > 0 and ('Préparation terminée pour « %s ». Encore %d.'):format(n.label or '?', left)
      or ('« %s » : toutes les préparations sont faites. La finale t’attend au tableau.'):format(n.label or '?'), call)
  elseif n.key == 'police.raid' then
    notifyPhone('fw-heists', 'Indic', ('Descente de police à « %s ». Saisi : %s. Faites-vous discrets.'):format(n.label or '?', n.seized or 'rien'))
  elseif n.key == 'heist.done' then
    notifyPhone('fw-heists', 'Le cerveau', ('« %s » : beau travail. Faites-vous oublier quelque temps.'):format(n.label or '?'))
  end
end)

-- ── Démarrage ────────────────────────────────────────────────────────────────
local registered = false
local function setup()
  if registered or not phone() then return end
  registered = true
  Wait(500) -- recommandation de la documentation LB Phone
  registerApps()
  registerContacts()
end

CreateThread(function()
  if not phone() then print('[fw-phone-bridge] lb-phone absent : applications non enregistrées') end
  setup()
end)
AddEventHandler('onClientResourceStart', function(res) if res == 'lb-phone' then registered = false; CreateThread(setup) end end)
-- Contacts : une fois le personnage chargé (le téléphone a alors son numéro).
AddEventHandler('fw:client:spawned', function() CreateThread(function() Wait(3000); if phone() then addContacts() end end) end)
