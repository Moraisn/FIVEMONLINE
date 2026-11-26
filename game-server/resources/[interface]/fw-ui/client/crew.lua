-- Crew (écrans repris de Vision) : menu radial F1 (créer / gérer son crew), gestion du crew (orgaManagement),
-- création (activityCreationMenu), invitations. Tout passe par les RPC crew.* de fw-core, qui vérifient les
-- permissions de grade. STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local spawned = false
local radialOpen, gestionOpen, creationOpen = false, false, false
local confirmLeave = false

AddEventHandler('fw:client:spawned', function() spawned = true end)

local function cdn(path)
  local base = GetConvar('fw_cdn_url', '')
  if base == '' then base = './vision-assets/' elseif base:sub(-1) ~= '/' then base = base .. '/' end
  return base .. path
end
local function icon(name) return cdn('assets/radialmenus/' .. name) end

local ERRORS = {
  NOT_IN_CREW = "Vous n'avez pas de crew.", NO_PERMISSION = 'Votre grade ne le permet pas.', TARGET_PROTECTED = 'Grade égal ou supérieur au vôtre.',
  CANNOT_GRANT = 'Vous ne pouvez pas donner une permission que vous n’avez pas.', ALREADY_TOP = 'Déjà au grade le plus haut possible.',
  ALREADY_BOTTOM = 'Déjà au grade le plus bas.', NAME_TAKEN = 'Nom ou tag déjà pris.', ALREADY_IN_CREW = 'Vous êtes déjà dans un crew.',
  INVALID_NAME = 'Nom invalide : lettres, chiffres, espaces, 3 à 40 caractères (le tag est tiré du « Nom »).', INVALID_PAYLOAD = 'Champs invalides (Nom : 2 à 40 caractères).',
  TOO_FAR = 'Personne à proximité.', TARGET_OFFLINE = 'Personne à proximité.', INSUFFICIENT_FUNDS = 'Fonds insuffisants pour créer un crew.',
  FOUNDER_MUST_TRANSFER = 'Le fondateur doit d’abord transmettre le crew.', ALREADY_INVITED = 'Déjà invité.', CREW_FULL = 'Crew complet.',
  RATE_LIMITED = 'Doucement…',
}

local function notify(color, text) exports['fw-ui']:Notify({ type = color, content = text, duration = 5 }) end
local function fail(code) notify('ROUGE', ERRORS[code] or ('Action impossible (%s)'):format(tostring(code))) end
local function rpc(name, payload)
  local r = core:Rpc(name, payload or {})
  if not r.ok then fail(r.data) end
  return r
end
local function requestId() return ('%x%x%x'):format(GetGameTimer(), math.random(0, 0xFFFFFF), GetPlayerServerId(PlayerId())) end

-- ── Radial ───────────────────────────────────────────────────────────────────
local function setRadial(visible, data)
  if data then SendNUIMessage({ action = 'nui:radial-menu:data', data = data }) end
  SendNUIMessage({ action = 'nui:radial-menu:visible', data = visible })
  if visible and not radialOpen then FWUI.Open('radial', { cursor = true }) end
  if not visible and radialOpen then FWUI.Close('radial') end
  radialOpen = visible
end

local function openRadial()
  local r = core:Rpc('crew.radial', {})
  if not r.ok then return end
  local c = r.data
  if not c then
    -- Sans crew : créer, ou répondre aux invitations.
    local elements = { { name = 'Créer un crew', icon = icon('gestion.svg'), action = 'OpenCrewCreation' } }
    local inv = core:Rpc('crew.invitations', {})
    for _, i in ipairs(inv.ok and inv.data or {}) do
      elements[#elements + 1] = { name = ('Rejoindre %s'):format(i.crewName or i.name or 'le crew'), icon = icon('mission.svg'), action = 'AcceptInvite', args = tostring(i.id) }
      elements[#elements + 1] = { name = ('Refuser %s'):format(i.crewName or i.name or ''), icon = icon('leave.svg'), action = 'DeclineInvite', args = tostring(i.id) }
    end
    local pr = LocalPlayer.state['fw:progress']
    return setRadial(true, { elements = elements, title = pr and ('Crew · niveau %d (%d %%)'):format(pr.level, pr.percent) or 'Crew', key = 'F1' })
  end
  local elements = {}
  if c.canManage then elements[#elements + 1] = { name = 'Gestion', icon = icon('gestion.svg'), action = 'OpenCrewGestion' } end
  if c.canInvite then elements[#elements + 1] = { name = 'Inviter', icon = icon('gestion.svg'), action = 'InviteCrew' } end
  elements[#elements + 1] = { name = 'Membres', icon = icon('mission.svg'), action = 'OpenCrewGestion' }
  elements[#elements + 1] = { name = 'Quitter le crew', icon = icon('leave.svg'), action = 'LeaveCrew' }
  local pct = c.next > 0 and math.floor(math.min(100, c.xp / c.next * 100)) or 0
  local pr = LocalPlayer.state['fw:progress']
  setRadial(true, { elements = elements, title = pr and ('%s · vous : niveau %d'):format(c.crew, pr.level) or c.crew, key = 'F1',
    bar = { crew = ('%s [%s]'):format(c.crew, c.tag), time = '0', color = c.color, value = tostring(pct), valueString = ('%d/%d'):format(c.xp, c.next),
      rank = ('Niveau %d · %s'):format(c.level, c.role), postAsync = { url = 'fw', data = {} } } })
end

RegisterCommand('+fw_crew_radial', function()
  if radialOpen then return setRadial(false) end
  if not spawned or FWUI.HasFocus() or IsPauseMenuActive() then return end
  CreateThread(openRadial)
end, false)
RegisterCommand('-fw_crew_radial', function() end, false)
RegisterKeyMapping('+fw_crew_radial', 'Menu du crew', 'keyboard', 'F1')

AddEventHandler('fw-ui:closed', function(id)
  if id == 'radial' and radialOpen then
    radialOpen = false
    SendNUIMessage({ action = 'nui:radial-menu:visible', data = false })
  elseif id == 'crew-gestion' and gestionOpen then
    gestionOpen = false
    SendNUIMessage({ action = 'nui:orgaManagement:visible', data = false })
  elseif id == 'crew-creation' and creationOpen then
    creationOpen = false
    SendNUIMessage({ action = 'nui:activity-creation:visible', data = false })
  end
end)

-- ── Gestion du crew ──────────────────────────────────────────────────────────
local function openGestion()
  local r = rpc('crew.screen')
  if not r.ok then return end
  SendNUIMessage({ action = 'nui:orgaManagement:data', data = r.data })
  if not gestionOpen then
    gestionOpen = true
    FWUI.Open('crew-gestion', { cursor = true })
    SendNUIMessage({ action = 'nui:orgaManagement:visible', data = true })
  end
end

local function closeGestion()
  if not gestionOpen then return end
  gestionOpen = false
  SendNUIMessage({ action = 'nui:orgaManagement:visible', data = false })
  FWUI.Close('crew-gestion')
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

-- Actions du radial (nui:radial-menu:callback → { button, args })
local ACTIONS = {
  OpenCrewGestion = openGestion,
  InviteCrew = function()
    local t = nearestPlayer(5.0)
    if not t then return fail('TOO_FAR') end
    if rpc('crew.inviteNearest', { target = t }).ok then notify('VERT', 'Invitation envoyée.') end
  end,
  LeaveCrew = function()
    if not confirmLeave then
      confirmLeave = true
      return setRadial(true, { elements = {
        { name = 'Confirmer le départ', icon = icon('leave.svg'), action = 'LeaveCrew' },
        { name = 'Annuler', icon = icon('back.svg'), action = 'CancelLeave' },
      }, title = 'Quitter le crew ?', key = 'F1' })
    end
    confirmLeave = false
    if rpc('crew.leave').ok then notify('VERT', 'Vous avez quitté le crew.') end
  end,
  CancelLeave = function() confirmLeave = false end,
  OpenCrewCreation = function()
    creationOpen = true
    FWUI.Open('crew-creation', { cursor = true })
    SendNUIMessage({ action = 'nui:activity-creation:data', data = { type = 'crew' } })
    SendNUIMessage({ action = 'nui:activity-creation:visible', data = true })
  end,
  AcceptInvite = function(id)
    if rpc('crew.respond', { invitationId = tonumber(id), accept = true }).ok then notify('VERT', 'Bienvenue dans le crew !') end
  end,
  DeclineInvite = function(id) rpc('crew.respond', { invitationId = tonumber(id), accept = false }) end,
}

RegisterNUICallback('nui:radial-menu:callback', function(data, cb)
  local fn = type(data) == 'table' and ACTIONS[data.button] or nil
  if not fn then return cb(false) end
  cb(true)
  local keepOpen = data.button == 'LeaveCrew' and not confirmLeave
  if not keepOpen then setRadial(false) end
  CreateThread(function() fn(data.args) end)
end)
RegisterNUICallback('nui:radial-menu:close', function(_, cb) cb(true); confirmLeave = false; setRadial(false) end)
RegisterNUICallback('nui:radial-menu:back', function(_, cb) cb(true); confirmLeave = false; CreateThread(openRadial) end)

-- Callbacks de l'écran de gestion (format Vision)
RegisterNUICallback('nui:orgaManagement:close', function(_, cb) cb('ok'); closeGestion() end)
RegisterNUICallback('nui:orgaManagement:requestMemberCam', function(_, cb) cb('ok') end) -- pas de scène de peds (Vision) : sans effet
RegisterNUICallback('nui:orgaManagement:tp', function(_, cb) cb('ok') end)            -- pas de propriétés de crew pour l'instant
RegisterNUICallback('nui:orgaManagement:invoices:list', function(_, cb) cb({ items = {} }) end)
RegisterNUICallback('nui:orgaManagement:invoices:delete', function(_, cb) cb({ ok = false }) end)

RegisterNUICallback('nui:orgaManagement:kickMember', function(data, cb)
  CreateThread(function()
    local r = rpc('crew.kick', { characterId = tonumber(data and data.identifier) or 0 })
    cb({ status = r.ok, message = r.ok and 'Membre exclu.' or (ERRORS[r.data] or tostring(r.data)) })
    if r.ok then openGestion() end
  end)
end)

RegisterNUICallback('nui:orgaManagement:UpdateRole', function(data, cb)
  CreateThread(function()
    local r = rpc('crew.moveMember', { characterId = tonumber(data and data.identifier) or 0, up = data and data.up == true })
    cb({ status = r.ok, newRole = r.ok and r.data.newRole or nil, message = r.ok and 'Grade modifié.' or (ERRORS[r.data] or tostring(r.data)) })
    if r.ok then openGestion() end
  end)
end)

RegisterNUICallback('nui:orgaManagement:submit', function(data, cb)
  cb('ok')
  CreateThread(function()
    if rpc('crew.settings', { color = tonumber(data.color) or 0, devise = tostring(data.devise or ''):sub(1, 200) }).ok then notify('VERT', 'Crew mis à jour.') end
  end)
end)

RegisterNUICallback('nui:orgaManagement:UpdateRoles', function(data, cb)
  cb({ ok = true })
  if type(data) ~= 'table' then return end
  local grade = data.gradeName or data.grade
  if type(grade) ~= 'string' then return end
  local perms = {}
  for _, p in ipairs(data.permissions or {}) do if type(p.idname) == 'string' then perms[p.idname] = p.IsAcces == true end end
  local rename = type(data.renames) == 'table' and data.renames[grade] or nil
  CreateThread(function()
    if rpc('crew.rolePermissions', { role = grade, permissions = perms, rename = type(rename) == 'string' and rename or nil }).ok then
      notify('VERT', 'Permissions enregistrées.')
      openGestion()
    end
  end)
end)

RegisterNUICallback('nui:orgaManagement:saveGrades', function(_, cb)
  cb({ ok = false })
  notify('ROUGE', 'Ajout / suppression de grades : pas encore disponible (renommer un grade fonctionne depuis les permissions).')
end)

-- Création
RegisterNUICallback('nui:activity-creation:close', function(_, cb)
  cb('ok')
  if creationOpen then creationOpen = false; SendNUIMessage({ action = 'nui:activity-creation:visible', data = false }); FWUI.Close('crew-creation') end
end)

RegisterNUICallback('nui:activity-creation:submit', function(data, cb)
  cb('ok')
  if type(data) ~= 'table' then return end
  CreateThread(function()
    local r = rpc('crew.createScreen', { name = tostring(data.name or ''):sub(1, 40), label = tostring(data.label or ''):sub(1, 40), color = tostring(data.colorHex or ''),
      devise = tostring(data.motto or ''):sub(1, 200), requestId = requestId() })
    if r.ok then
      notify('VERT', 'Crew créé ! Ouvrez le menu avec F1.')
      creationOpen = false
      SendNUIMessage({ action = 'nui:activity-creation:visible', data = false })
      FWUI.Close('crew-creation')
    end
  end)
end)

-- Montée de niveau du crew (serveur) : écran de Vision.
local levelUpOpen = false
RegisterNetEvent('fw:progression:crewLevel', function(payload)
  if type(payload) ~= 'table' then return end
  SendNUIMessage({ action = 'nui:crewLevelUp:show', data = payload })
  if not levelUpOpen then levelUpOpen = true; FWUI.Open('crew-levelup', { cursor = true }) end
end)
RegisterNUICallback('nui:crewLevelUp:close', function(_, cb)
  cb('ok')
  SendNUIMessage({ action = 'nui:crewLevelUp:hide' })
  if levelUpOpen then levelUpOpen = false; FWUI.Close('crew-levelup') end
end)

-- Invitation reçue (notification serveur crew.invited) : rappel de la touche.
RegisterNetEvent('fw:notify', function(n)
  if type(n) == 'table' and n.key == 'crew.invited' then
    notify('VIOLET', 'Invitation de crew reçue : ouvrez le menu avec F1 pour répondre.')
  end
end)
