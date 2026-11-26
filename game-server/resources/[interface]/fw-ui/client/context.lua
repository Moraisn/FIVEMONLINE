-- Menu contextuel (ALT maintenu, repris de Vision : 015_contextmenu.lua + écran contextMenu).
-- ALT maintenu : curseur ; clic sur une entité (joueur, PNJ, véhicule, objet) ou sur le sol : actions disponibles.
-- Les autres ressources ajoutent des boutons avec les exports ContextAddButton / ContextAddSubmenu / ContextAddInfo.
-- Une action ne fait qu'appeler le serveur (RPC) : la condition affichée n'est pas une autorisation.
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local TYPES = { world = 0, ped = 1, vehicle = 2, object = 3 }
local buttons, count = {}, 0
local active, phase = false, 0
local lastEntity, lastPos, hovered = 0, nil, 0

local function add(kind, name, condition, callback, submenu, extra)
  assert(TYPES[kind] ~= nil, 'type d’entité invalide : world, ped, vehicle, object')
  count = count + 1
  local b = { kind = TYPES[kind], name = name, condition = condition or function() return true end, callback = callback, submenu = submenu }
  for k, v in pairs(extra or {}) do b[k] = v end
  buttons[count] = b
  return count
end

local function ContextAddButton(kind, name, condition, callback, submenu) return add(kind, name, condition, callback, submenu) end
local function ContextAddSubmenu(kind, name, condition, submenu) return add(kind, name, condition, nil, submenu, { isSubmenu = true }) end
local function ContextAddInfo(kind, name, condition, value, submenu) return add(kind, name, condition, nil, submenu, { value = value }) end
exports('ContextAddButton', ContextAddButton)
exports('ContextAddSubmenu', ContextAddSubmenu)
exports('ContextAddInfo', ContextAddInfo)
FWUI.ContextAddButton, FWUI.ContextAddSubmenu, FWUI.ContextAddInfo = ContextAddButton, ContextAddSubmenu, ContextAddInfo

-- ── Rayon depuis un point de l'écran ─────────────────────────────────────────
local function dirOf(rot)
  local z, x = math.rad(rot.z), math.rad(rot.x)
  local n = math.abs(math.cos(x))
  return vector3(-math.sin(z) * n, math.cos(z) * n, math.sin(x))
end

local function cross(a, b) return vector3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x) end

--- sx, sy : position normalisée (0..1). Renvoie touché, position, entité.
local function raycastScreen(sx, sy, dist)
  local rot = GetGameplayCamRot(2)
  local from = GetGameplayCamCoord()
  local forward = dirOf(rot)
  local right = vector3(math.cos(math.rad(rot.z)), math.sin(math.rad(rot.z)), 0.0)
  local up = cross(right, forward)
  local tanY = math.tan(math.rad(GetGameplayCamFov()) / 2)
  local tanX = tanY * GetAspectRatio(false)
  local dir = forward + right * ((sx * 2 - 1) * tanX) + up * ((1 - sy * 2) * tanY)
  local len = #dir
  local to = from + (dir / len) * dist
  local ray = StartExpensiveSynchronousShapeTestLosProbe(from.x, from.y, from.z, to.x, to.y, to.z, -1, PlayerPedId(), 0)
  local _, hit, pos, _, ent = GetShapeTestResult(ray)
  return hit == 1, pos, ent
end

local function entityType(ent)
  if not ent or ent == 0 or not DoesEntityExist(ent) then return 0 end
  return GetEntityType(ent)
end

-- ── Construction de la liste ─────────────────────────────────────────────────
local function visible(b, ent, pos)
  if b.kind ~= entityType(ent) then return false end
  local ok, res = pcall(b.condition, ent, pos)
  return ok and res and true or false
end

local function build(parent, ent, pos, depth)
  local list = {}
  if depth > 5 then return list end
  for id = 1, count do
    local b = buttons[id]
    if b.submenu == parent and visible(b, ent, pos) then
      local name = b.name
      if type(name) == 'function' then local ok, v = pcall(name, ent, pos); name = ok and v or '?' end
      local item = { id = id, name = tostring(name) }
      if b.value then local ok, v = pcall(b.value, ent, pos); if ok and v ~= nil then item.value = tostring(v) end end
      if b.isSubmenu then item.child = build(id, ent, pos, depth + 1) end
      if not b.isSubmenu or #item.child > 0 then list[#list + 1] = item end
    end
  end
  return list
end

RegisterNUICallback('ContextMenuPosition', function(data, cb)
  local w, h = GetActiveScreenResolution()
  local hit, pos, ent = raycastScreen((tonumber(data.x) or 0) / w, (tonumber(data.y) or 0) / h, 300.0)
  if not hit then return cb({}) end
  lastEntity, lastPos = (ent and DoesEntityExist(ent)) and ent or 0, pos
  cb(build(nil, lastEntity, lastPos, 0))
end)

RegisterNUICallback('ContextMenuPhase2', function(_, cb) phase = 2; cb('ok') end)
RegisterNUICallback('ContextMenuPreview', function(_, cb) cb('ok') end)

RegisterNUICallback('ContextMenuButtonClick', function(data, cb)
  cb('ok')
  local b = buttons[tonumber(data and data.id) or 0]
  if not active or not b or b.isSubmenu or not b.callback then return end
  if not visible(b, lastEntity, lastPos) then return end
  local ent, pos = lastEntity, lastPos
  CreateThread(function() b.callback(ent, pos, data.checked) end)
end)

local function stop()
  if not active then return end
  active, phase = false, 0
  if hovered ~= 0 and DoesEntityExist(hovered) then ResetEntityAlpha(hovered) end
  hovered = 0
  SendNUIMessage({ action = 'nui:context-menu:cursor', data = false })
  SendNUIMessage({ action = 'nui:context-menu:visible', data = false })
  FWUI.Close('context')
end

RegisterNUICallback('ContextMenuClose', function(_, cb) cb('ok'); SetTimeout(150, stop) end)

local function start()
  if active then return end
  active, phase = true, 1
  SendNUIMessage({ action = 'nui:context-menu:type', data = 1 })
  SendNUIMessage({ action = 'nui:context-menu:visible', data = true })
  FWUI.Open('context', { cursor = true, keepInput = true })
  CreateThread(function()
    local frame = 0
    while active do
      DisableControlAction(0, 1, true); DisableControlAction(0, 2, true)       -- caméra
      DisableControlAction(0, 24, true); DisableControlAction(0, 25, true)     -- tir / visée
      DisablePlayerFiring(PlayerId(), true)
      if phase == 1 then
        frame = frame + 1
        if frame >= 10 then
          frame = 0
          local w, h = GetActiveScreenResolution()
          local cx, cy = GetNuiCursorPosition()
          local hit, _, ent = raycastScreen(cx / w, cy / h, 300.0)
          local e = (hit and entityType(ent) ~= 0) and ent or 0
          if e ~= hovered then
            if hovered ~= 0 and DoesEntityExist(hovered) then ResetEntityAlpha(hovered) end
            hovered = e
            if e ~= 0 then SetEntityAlpha(e, 200, false) end
            SendNUIMessage({ action = 'nui:context-menu:cursor', data = e ~= 0 })
          end
        end
      end
      Wait(0)
    end
  end)
end

RegisterCommand('+fw_context', function()
  if active or IsPauseMenuActive() or FWUI.HasFocus() then return end
  start()
end, false)
RegisterCommand('-fw_context', function()
  if active and phase ~= 2 then stop() end -- menu ouvert : fermé par l'écran (clic ailleurs / Échap)
end, false)
RegisterKeyMapping('+fw_context', 'Menu contextuel', 'keyboard', 'LMENU')

AddEventHandler('fw-ui:closed', function(id) if id == 'context' and active then active = false; phase = 0 end end)

-- ── Boutons de base ──────────────────────────────────────────────────────────
local function notify(color, text) exports['fw-ui']:Notify({ type = color, content = text, duration = 5 }) end
local function call(name, payload, okText)
  local r = core:Rpc(name, payload or {})
  if r.ok then if okText then notify('VERT', okText) end else notify('ROUGE', ('Action impossible (%s)'):format(tostring(r.data))) end
  return r
end
local function isPlayerPed(ent) return ent ~= PlayerPedId() and IsPedAPlayer(ent) end
local function serverIdOf(ent)
  local pid = NetworkGetPlayerIndexFromPed(ent)
  return pid ~= -1 and GetPlayerServerId(pid) or nil
end
local function near(ent, d) return #(GetEntityCoords(PlayerPedId()) - GetEntityCoords(ent)) <= d end
local function staffCan(perm)
  local me = LocalPlayer.state['fw:staff']
  if type(me) ~= 'table' or type(me.permissions) ~= 'table' then return false end
  for _, p in ipairs(me.permissions) do
    if p == '*' or p == perm or (p:sub(-2) == '.*' and perm:sub(1, #p - 1) == p:sub(1, -2)) then return true end
  end
  return false
end
local function requestId() return ('%x%x%x'):format(GetGameTimer(), math.random(0, 0xFFFFFF), GetPlayerServerId(PlayerId())) end
local function input(title, default, max)
  AddTextEntry('FW_CTX_INPUT', title)
  DisplayOnscreenKeyboard(1, 'FW_CTX_INPUT', '', default or '', '', '', '', max or 20)
  while UpdateOnscreenKeyboard() == 0 do Wait(0) end
  if UpdateOnscreenKeyboard() ~= 1 then return nil end
  return GetOnscreenKeyboardResult()
end

-- Joueur
ContextAddInfo('ped', 'Identifiant', isPlayerPed, function(ent) return serverIdOf(ent) end)
ContextAddButton('ped', "Donner de l'argent", function(ent) return isPlayerPed(ent) and near(ent, 3.0) end, function(ent)
  local amount = math.floor(tonumber(input('Montant', '', 9) or '') or 0)
  local target = serverIdOf(ent)
  if amount > 0 and target then call('cash.give', { target = target, amount = amount, requestId = requestId() }, 'Argent donné.') end
end)
ContextAddButton('ped', 'Inviter dans mon crew', function(ent) return isPlayerPed(ent) and near(ent, 5.0) and LocalPlayer.state['fw:crew'] ~= nil end, function(ent)
  local target = serverIdOf(ent)
  if target then call('crew.inviteNearest', { target = target }, 'Invitation envoyée.') end
end)
local staffPlayer = ContextAddSubmenu('ped', 'Staff', function(ent) return isPlayerPed(ent) and staffCan('menu') end)
ContextAddButton('ped', 'Soigner / réanimer', function() return staffCan('players.heal') end, function(ent)
  local t = serverIdOf(ent); if t then call('staff.heal', { target = t }, 'Joueur soigné.') end
end, staffPlayer)
ContextAddButton('ped', 'Geler', function() return staffCan('players.freeze') end, function(ent)
  local t = serverIdOf(ent); if t then call('staff.freeze', { target = t, frozen = true }, 'Joueur gelé.') end
end, staffPlayer)
ContextAddButton('ped', 'Dégeler', function() return staffCan('players.freeze') end, function(ent)
  local t = serverIdOf(ent); if t then call('staff.freeze', { target = t, frozen = false }, 'Joueur dégelé.') end
end, staffPlayer)
ContextAddButton('ped', 'Libérer de prison', function() return staffCan('players.jail') end, function(ent)
  local t = serverIdOf(ent); if t then call('staff.unjail', { target = t }, 'Joueur libéré.') end
end, staffPlayer)
ContextAddButton('ped', 'Ramener vers moi', function() return staffCan('players.teleport') end, function(ent)
  local t = serverIdOf(ent); if t then call('staff.bring', { target = t }) end
end, staffPlayer)

-- Véhicule
local function owned(ent) return Entity(ent).state['fw:veh'] ~= nil end
ContextAddInfo('vehicle', 'Plaque', function() return true end, function(ent) return (GetVehicleNumberPlateText(ent) or ''):gsub('^%s+', ''):gsub('%s+$', '') end)
ContextAddButton('vehicle', 'Ouvrir le coffre', function(ent) return owned(ent) and near(ent, 4.5) end, function(ent)
  if FWUI.OpenTrunk then FWUI.OpenTrunk(ent) end
end)
ContextAddButton('vehicle', 'Verrouiller / déverrouiller', function(ent) return owned(ent) and near(ent, 15.0) end, function(ent)
  call('vehicle.lock', { netId = NetworkGetNetworkIdFromEntity(ent) })
end)
local staffVeh = ContextAddSubmenu('vehicle', 'Staff', function() return staffCan('menu') end)
ContextAddButton('vehicle', 'Supprimer ce véhicule', function() return staffCan('vehicles.delete') end, function(ent)
  call('staff.deleteVehicle', { netId = NetworkGetNetworkIdFromEntity(ent) }, 'Véhicule supprimé.')
end, staffVeh)
ContextAddInfo('vehicle', 'Modèle', function() return staffCan('menu') end, function(ent) return GetDisplayNameFromVehicleModel(GetEntityModel(ent)) end, staffVeh)

-- Sol / monde
ContextAddButton('world', 'Placer un point GPS ici', function() return true end, function(_, pos)
  if pos then SetNewWaypoint(pos.x, pos.y) end
end)
ContextAddButton('world', 'Me téléporter ici', function() return staffCan('players.teleport') end, function(_, pos)
  if pos then call('staff.tp', { x = pos.x, y = pos.y, z = pos.z + 1.0 }) end
end)
ContextAddInfo('world', 'Coordonnées', function() return staffCan('menu') end, function(_, pos)
  return pos and ('%.2f, %.2f, %.2f'):format(pos.x, pos.y, pos.z) or nil
end)

-- Objets et PNJ (staff : modèle, pour la configuration)
ContextAddInfo('object', 'Modèle (hash)', function() return staffCan('menu') end, function(ent) return GetEntityModel(ent) end)
ContextAddInfo('ped', 'Modèle (hash)', function(ent) return not IsPedAPlayer(ent) and staffCan('menu') end, function(ent) return GetEntityModel(ent) end)
