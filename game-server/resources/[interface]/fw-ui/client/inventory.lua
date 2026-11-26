-- Inventaire (écran repris de Vision) : ouverture TAB, raccourcis d'armes 1–5, roulette d'armes désactivée,
-- HUD de l'arme en main, objets au sol. Toute modification passe par les RPC `inventory.*` de fw-core :
-- ce fichier ne décide de rien (pas d'ajout, pas de quantité calculée ici). STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local open = false
local drops = {}
local spawned = false -- personnage en jeu (fw:client:spawned)
local currentWeapon = nil -- nom de l'arme donnée par le serveur (fw:inventory:weapon)

local function notifyError(code)
  TriggerEvent('fw:notify', { kind = 'error', key = 'inventory.error', code = tostring(code or '') })
end

--- Appel serveur hors du fil NUI ; rafraîchit l'écran sur erreur (le serveur pousse l'état sur succès).
local function call(name, payload, after)
  CreateThread(function()
    local r = core:Rpc(name, payload or {})
    if not r.ok then notifyError(r.data) end
    if after then after(r) end
  end)
end

local function refresh()
  CreateThread(function()
    local r = core:Rpc('inventory.get', {})
    if r.ok then SendNUIMessage({ action = 'nui:inventory:data', data = r.data }) end
  end)
end

local function setOpen(state)
  if open == state then return end
  open = state
  if state then
    FWUI.Open('inventory', { cursor = true })
    refresh()
  else
    FWUI.Close('inventory')
    CreateThread(function() core:Rpc('inventory.closeTarget', {}) end)
  end
  SendNUIMessage({ action = 'nui:inventory:visible', data = state })
end

RegisterCommand('+fw_inventory', function()
  if open then return setOpen(false) end
  if FWUI.HasFocus() or IsPauseMenuActive() or not spawned then return end
  setOpen(true)
end, false)
RegisterCommand('-fw_inventory', function() end, false)
RegisterKeyMapping('+fw_inventory', 'Inventaire', 'keyboard', 'TAB')

AddEventHandler('fw-ui:closed', function(id)
  if id == 'inventory' and open then
    open = false
    CreateThread(function() core:Rpc('inventory.closeTarget', {}) end)
    SendNUIMessage({ action = 'nui:inventory:visible', data = false })
  end
end)

--- Ouvre l'inventaire avec un coffre déjà ouvert par le serveur (coffre de propriété : fw-properties).
exports('OpenWithData', function(data)
  if open or type(data) ~= 'table' then return end
  open = true
  FWUI.Open('inventory', { cursor = true })
  SendNUIMessage({ action = 'nui:inventory:data', data = data })
  SendNUIMessage({ action = 'nui:inventory:visible', data = true })
end)

RegisterNetEvent('fw:inventory:data', function(data)
  SendNUIMessage({ action = 'nui:inventory:data', data = data })
end)

-- ── Callbacks de l'écran ──────────────────────────────────────────────────────

local CATEGORIES = { items = true, weapons = true, clothes = true, keys = true }

--- Item envoyé par l'écran → (catégorie, position) ; l'écran envoie l'item seul ou { item = … }.
local function where(data)
  local it = type(data) == 'table' and (data.item or data) or nil
  if type(it) ~= 'table' or type(it.position) ~= 'table' then return nil end
  local cat = it.type
  if not CATEGORIES[cat] then return nil end
  return cat, { x = tonumber(it.position.x) or -1, y = tonumber(it.position.y) or -1 }, it
end

local function qty(data, it)
  local n = math.floor(tonumber(type(data) == 'table' and data.quantity or nil) or 1)
  if n < 1 then n = 1 end
  if it and it.count and n > it.count then n = it.count end
  return n
end

local function nearestPlayer(maxDist)
  local me = GetEntityCoords(PlayerPedId())
  local best, bestDist = nil, maxDist
  for _, pid in ipairs(GetActivePlayers()) do
    if pid ~= PlayerId() then
      local d = #(GetEntityCoords(GetPlayerPed(pid)) - me)
      if d <= bestDist then best, bestDist = GetPlayerServerId(pid), d end
    end
  end
  return best
end

local handlers = {}

handlers['nui:inventory:close'] = function() setOpen(false) end
handlers['nui:inventory:focus'] = function() end
handlers['nui:inventory:unfocus'] = function() end
handlers['nui:inventory:drag-item'] = function() end

handlers['nui:inventory:move-item'] = function(data)
  local cat, from = where(data)
  local np = type(data) == 'table' and data.newPosition or nil
  if not cat or type(np) ~= 'table' then return end
  call('inventory.move', { category = cat, from = from, to = { x = math.floor(tonumber(np.x) or -1), y = math.floor(tonumber(np.y) or -1) } }, refresh)
end

handlers['nui:inventory:split'] = function(data)
  local cat, from = where(data)
  if not cat then return end
  call('inventory.split', { category = cat, from = from, count = math.floor(tonumber(data.split) or 0) }, refresh)
end

handlers['nui:inventory:use-item'] = function(data)
  local cat, at = where(data)
  if not cat then return end
  call('inventory.use', { category = cat, at = at })
end

handlers['nui:inventory:give'] = function(data)
  local cat, at, it = where(data)
  if not cat then return end
  local target = nearestPlayer(3.0)
  if not target then return notifyError('TARGET_OFFLINE') end
  call('inventory.give', { target = target, category = cat, at = at, count = qty(data, it) })
end

local function dropItem(data)
  local cat, at, it = where(data)
  if not cat then return end
  call('inventory.drop', { category = cat, at = at, count = qty(data, it) })
end
handlers['nui:inventory:drop'] = dropItem
handlers['nui:inventory:throw-item'] = dropItem

handlers['nui:inventory:bind-weapon'] = function(data)
  local cat, at = where(data)
  local slot = math.floor(tonumber(data.bind) or 0)
  if cat ~= 'weapons' or slot < 1 or slot > 5 then return end
  call('inventory.bind', { at = at, slot = slot }, refresh)
end

handlers['nui:inventory:unbind-weapon'] = function(data)
  local it = type(data) == 'table' and data.item or nil
  if type(it) ~= 'table' or type(it.position) ~= 'table' then return end
  call('inventory.bind', { at = { x = it.position.x, y = it.position.y }, slot = 0 }, refresh)
end

handlers['nui:inventory:rename'] = function(data)
  local cat, at = where(data)
  if not cat then return end
  call('inventory.label', { category = cat, at = at, field = 'renamed', value = tostring(data.name or ''):sub(1, 120) })
end

handlers['nui:inventory:set-note'] = function(data)
  local cat, at = where(data)
  if not cat then return end
  call('inventory.label', { category = cat, at = at, field = 'note', value = tostring(data.note or ''):sub(1, 120) })
end

handlers['nui:inventory:giveMoney'] = function()
  local target = nearestPlayer(3.0)
  if not target then return notifyError('TARGET_OFFLINE') end
  CreateThread(function()
    AddTextEntry('FW_GIVE_MONEY', 'Montant à donner')
    DisplayOnscreenKeyboard(1, 'FW_GIVE_MONEY', '', '', '', '', '', 9)
    while UpdateOnscreenKeyboard() == 0 do Wait(0) end
    local amount = math.floor(tonumber(GetOnscreenKeyboardResult() or '') or 0)
    if amount <= 0 then return end
    call('cash.give', { target = target, amount = amount, requestId = ('give-%d-%d'):format(GetGameTimer(), math.random(1, 1e6)) }, refresh)
  end)
end

handlers['nui:inventory:put-clothe'] = function(data)
  local cat, at = where(data)
  if cat ~= 'clothes' then return end
  call('inventory.use', { category = cat, at = at })
end

handlers['nui:inventory:trade'] = function(data)
  local cat, at, it = where(data)
  if not cat then return end
  local from = data.source == 'target' and 'target' or 'inventory'
  call('inventory.transfer', { from = from, category = cat, at = at, count = qty(data, it) }, refresh)
end

handlers['nui:inventory:move-item-in-target'] = function(data)
  local cat, from = where(data)
  local np = type(data) == 'table' and data.newPosition or nil
  if not cat or type(np) ~= 'table' then return end
  call('inventory.moveTarget', { category = cat, from = from, to = { x = math.floor(tonumber(np.x) or -1), y = math.floor(tonumber(np.y) or -1) } }, refresh)
end

-- Fonctions de Vision non reprises (accessoires d'armes, santé détaillée) : refus explicite.
for _, name in ipairs({ 'nui:inventory:attachments:open',
  'nui:inventory:attachments:close', 'nui:inventory:attachments:install', 'nui:inventory:attachments:remove',
  'nui:inventory:attachments:rotate', 'nui:inventory:health:toggle', 'nui:inventory:health:setView', 'nui:jobcasier:back' }) do
  handlers[name] = function()
    if name == 'nui:inventory:attachments:install' then notifyError('NOT_SUPPORTED') end
  end
end

handlers['nui:inventory:toggle-shortcuts'] = function() end

for name, fn in pairs(handlers) do
  RegisterNUICallback(name, function(data, cb)
    cb({ ok = true })
    fn(data)
  end)
end

-- ── Raccourcis 1–5 (le serveur choisit l'arme liée) ──────────────────────────

for i = 1, 5 do
  RegisterCommand(('+fw_shortcut%d'):format(i), function()
    if FWUI.HasFocus() or IsPauseMenuActive() or not spawned then return end
    call('inventory.shortcut', { slot = i })
  end, false)
  RegisterCommand(('-fw_shortcut%d'):format(i), function() end, false)
  RegisterKeyMapping(('+fw_shortcut%d'):format(i), ('Raccourci arme %d'):format(i), 'keyboard', tostring(i))
end

-- ── Roulette d'armes désactivée, HUD arme, synchronisation des munitions ─────

CreateThread(function()
  while true do
    DisableControlAction(0, 37, true) -- roulette d'armes (TAB)
    HudWeaponWheelIgnoreSelection()
    for c = 157, 165 do DisableControlAction(0, c, true) end -- sélection d'arme par chiffres
    DisableControlAction(0, 14, true); DisableControlAction(0, 15, true) -- molette : arme suivante / précédente
    DisableControlAction(0, 16, true); DisableControlAction(0, 17, true)
    Wait(0)
  end
end)

local lastKey, lastAmmo, lastSync = '', -1, 0
CreateThread(function()
  while true do
    local ped = PlayerPedId()
    local data = { visible = false, weapon = '', bullets = 0, maxBullets = 0 }
    local weapon = GetSelectedPedWeapon(ped)
    if IsPedArmed(ped, 4) and currentWeapon and GetHashKey(currentWeapon) == weapon then
      local _, clip = GetAmmoInClip(ped, weapon)
      data = { visible = true, weapon = currentWeapon, bullets = clip or 0, maxBullets = GetMaxAmmoInClip(ped, weapon, true) or 0 }
      local total = GetAmmoInPedWeapon(ped, weapon)
      if total ~= lastAmmo and GetGameTimer() - lastSync > 3000 then
        lastAmmo, lastSync = total, GetGameTimer()
        call('inventory.syncAmmo', { ammo = math.max(0, math.min(9999, total)) })
      end
    end
    local key = ('%s:%s:%d:%d'):format(tostring(data.visible), data.weapon, data.bullets, data.maxBullets)
    if key ~= lastKey then
      lastKey = key
      SendNUIMessage({ action = 'nui:weapon:data', data = data })
    end
    Wait(250)
  end
end)

RegisterNetEvent('fw:inventory:weapon', function(w)
  if type(w) ~= 'table' then return end
  currentWeapon = w.name and tostring(w.name):lower() or nil
  lastAmmo = tonumber(w.ammo) or -1
  if currentWeapon then
    TriggerEvent('fw:notify', { kind = 'crew', key = 'inventory.weapon', label = tostring(w.label or '') })
  end
end)

-- ── Consommables (animation seulement ; l'effet est appliqué par le serveur) ─

local ANIMS = {
  eat = { 'mp_player_inteat@burger', 'mp_player_int_eat_burger' },
  drink = { 'mp_player_intdrink', 'loop_bottle' },
}
RegisterNetEvent('fw:inventory:consumed', function(c)
  local a = ANIMS[type(c) == 'table' and c.anim or 'eat'] or ANIMS.eat
  CreateThread(function()
    RequestAnimDict(a[1])
    local t = GetGameTimer()
    while not HasAnimDictLoaded(a[1]) and GetGameTimer() - t < 2000 do Wait(10) end
    TaskPlayAnim(PlayerPedId(), a[1], a[2], 8.0, -8.0, 3000, 49, 0, false, false, false)
    RemoveAnimDict(a[1])
  end)
end)

-- ── Objets au sol ────────────────────────────────────────────────────────────

RegisterNetEvent('fw:inventory:drops', function(list) drops = type(list) == 'table' and list or {} end)
AddEventHandler('fw:client:spawned', function()
  spawned = true
  CreateThread(function()
    local r = core:Rpc('inventory.drops', {})
    if r.ok then drops = r.data end
  end)
end)

CreateThread(function()
  while true do
    local wait = 500
    local me = GetEntityCoords(PlayerPedId())
    for _, d in ipairs(drops) do
      local pos = vector3(d.x, d.y, d.z)
      local dist = #(me - pos)
      if dist < 10.0 then
        wait = 0
        DrawMarker(2, d.x, d.y, d.z + 0.3, 0, 0, 0, 0, 180.0, 0, 0.2, 0.2, 0.2, 255, 255, 255, 160, false, true, 2, false, nil, nil, false)
        if dist < 2.0 then
          BeginTextCommandDisplayHelp('STRING')
          AddTextComponentSubstringPlayerName(('~INPUT_CONTEXT~ Ramasser %d × %s'):format(d.count, d.label))
          EndTextCommandDisplayHelp(0, false, false, -1)
          if IsControlJustReleased(0, 38) then call('inventory.pickup', { id = d.id }) end
        end
      end
    end
    Wait(wait)
  end
end)

-- ── Coffre de véhicule (K) ───────────────────────────────────────────────────
local function vehicleInFront()
  local ped = PlayerPedId()
  if IsPedInAnyVehicle(ped, false) then return 0 end
  local from = GetEntityCoords(ped)
  local to = GetOffsetFromEntityInWorldCoords(ped, 0.0, 3.5, -0.5)
  local ray = StartShapeTestCapsule(from.x, from.y, from.z, to.x, to.y, to.z, 1.2, 10, ped, 7)
  local _, hit, _, _, ent = GetShapeTestResult(ray)
  return (hit == 1 and ent ~= 0 and IsEntityAVehicle(ent)) and ent or 0
end

--- Ouvre le coffre d'un véhicule (touche K, menu contextuel ALT). Le serveur vérifie accès, verrou et distance.
function FWUI.OpenTrunk(veh)
  if open or not spawned or veh == 0 then return end
  CreateThread(function()
    local r = core:Rpc('inventory.trunk', { netId = NetworkGetNetworkIdFromEntity(veh) })
    if not r.ok then return notifyError(r.data) end
    SetVehicleDoorOpen(veh, 5, false, false)
    open = true
    FWUI.Open('inventory', { cursor = true })
    SendNUIMessage({ action = 'nui:inventory:data', data = r.data })
    SendNUIMessage({ action = 'nui:inventory:visible', data = true })
    -- Coffre refermé quand l'inventaire se ferme.
    while open do Wait(250) end
    if DoesEntityExist(veh) then SetVehicleDoorShut(veh, 5, false) end
  end)
end

RegisterCommand('+fw_trunk', function()
  if open or FWUI.HasFocus() or IsPauseMenuActive() or not spawned then return end
  FWUI.OpenTrunk(vehicleInFront())
end, false)
RegisterCommand('-fw_trunk', function() end, false)
RegisterKeyMapping('+fw_trunk', 'Coffre du véhicule', 'keyboard', 'K')

-- ── Recharger (R) : boîte de munitions de l'inventaire ───────────────────────
RegisterCommand('+fw_reload', function()
  if FWUI.HasFocus() or not currentWeapon then return end
  call('inventory.reload', {})
end, false)
RegisterCommand('-fw_reload', function() end, false)
RegisterKeyMapping('+fw_reload', 'Recharger (munitions de l’inventaire)', 'keyboard', 'R')

-- ── Faim et soif (serveur) : HUD Vision et perte de vie à 0 % ────────────────
RegisterNetEvent('fw:needs', function(n)
  if type(n) ~= 'table' then return end
  SendNUIMessage({ action = 'nui:hud:visible:foodDrink', data = { visible = n.enabled ~= false, food = math.floor(n.hunger or 100), drink = math.floor(n.thirst or 100) } })
end)

RegisterNetEvent('fw:needs:damage', function(amount)
  local ped = PlayerPedId()
  if IsEntityDead(ped) then return end
  SetEntityHealth(ped, math.max(0, GetEntityHealth(ped) - (tonumber(amount) or 0)))
end)
