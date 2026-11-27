-- Missions côté client : contacts PNJ, objectif courant (GPS, marqueur, texte), interactions.
-- Le client ne fait que demander : fw-core vérifie positions, durées, participants et paie la récompense.
-- Définitions : GlobalState `fw:cfg:missions`. Déroulé : événements serveur fw:mission:update / fw:mission:end.
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']

local SPAWN_RADIUS = 60.0
local TALK_DISTANCE = 2.5       -- marge sous la règle serveur (4 m)

local defs = {}
local contacts = {}             -- mission → ped local
local current = nil             -- état reçu du serveur
local blip = nil
local busy = false
local lastArrive = 0

local ERRORS = {
  MISSION_DISABLED = 'Mission indisponible.', MISSION_EMPTY = 'Mission indisponible.', ALREADY_IN_MISSION = 'Vous êtes déjà en mission.',
  ON_COOLDOWN = 'Le contact n’a rien pour vous pour le moment.', TOO_FAR = 'Rapprochez-vous.', NOT_ACTIVE = 'La mission est terminée.',
  WRONG_STEP = 'Ce n’est pas l’objectif actuel.', BUSY = 'Un coéquipier s’en occupe déjà.', TOO_SOON = 'Action interrompue trop tôt.',
  NOT_INTERACTING = 'Action interrompue.', BOARD_ONLY = 'Mission disponible depuis un ordinateur.', HEIST_ONLY = 'Mission de braquage (tableau de la planque).', NOT_LEADER = 'Seul le meneur peut abandonner.', RATE_LIMITED = 'Doucement…',
}
local FAIL = { TIMEOUT = 'Temps écoulé.', GOODS_LOST = 'La marchandise est perdue.', ALL_LEFT = 'Tout le monde est parti.', LEADER_ABANDONED = 'Mission abandonnée.', MISSION_REMOVED = 'Mission retirée.', SERVER_RESTART = 'Redémarrage du serveur.' }

local function notify(key, data)
  data = data or {}
  data.kind = data.kind or 'crew'
  data.key = key
  TriggerEvent('fw:notify', data)
end

local function vec(p) return vector3(p.x, p.y, p.z) end

local function help(text)
  BeginTextCommandDisplayHelp('STRING')
  AddTextComponentSubstringPlayerName(text)
  EndTextCommandDisplayHelp(0, false, false, -1)
end

local function objectiveText(text)
  SetTextFont(4)
  SetTextScale(0.0, 0.42)
  SetTextColour(255, 255, 255, 230)
  SetTextOutline()
  SetTextCentre(true)
  BeginTextCommandDisplayText('STRING')
  AddTextComponentSubstringPlayerName(text)
  EndTextCommandDisplayText(0.5, 0.92)
end

-- ── Définitions et contacts ─────────────────────────────────────────────────
local function deleteContact(id)
  if contacts[id] and DoesEntityExist(contacts[id]) then DeleteEntity(contacts[id]) end
  contacts[id] = nil
end

local function loadDefs(value)
  for id in pairs(contacts) do deleteContact(id) end
  defs = {}
  for _, m in ipairs((type(value) == 'table' and value.list) or {}) do
    if m.enabled and not m.heistOnly and (m.board == nil or m.board == 'contact') and type(m.contact) == 'table' then defs[#defs + 1] = m end
  end
end
loadDefs(GlobalState['fw:cfg:missions'])
AddStateBagChangeHandler('fw:cfg:missions', 'global', function(_, _, value) loadDefs(value) end)

local function spawnContact(m)
  local model = joaat(m.contactModel ~= '' and m.contactModel or 'a_m_m_business_01')
  if not IsModelInCdimage(model) then model = joaat('a_m_m_business_01') end
  RequestModel(model)
  local deadline = GetGameTimer() + 5000
  while not HasModelLoaded(model) and GetGameTimer() < deadline do Wait(0) end
  if not HasModelLoaded(model) then return end
  local ped = CreatePed(4, model, m.contact.x, m.contact.y, m.contact.z - 1.0, m.contact.w or 0.0, false, true)
  SetModelAsNoLongerNeeded(model)
  SetEntityInvincible(ped, true)
  SetBlockingOfNonTemporaryEvents(ped, true)
  FreezeEntityPosition(ped, true)
  TaskStartScenarioInPlace(ped, 'WORLD_HUMAN_STAND_IMPATIENT', 0, true)
  contacts[m.id] = ped
end

CreateThread(function()
  while true do
    local me = GetEntityCoords(PlayerPedId())
    for _, m in ipairs(defs) do
      local near = #(me - vec(m.contact)) < SPAWN_RADIUS
      if near and not contacts[m.id] then spawnContact(m) elseif not near and contacts[m.id] then deleteContact(m.id) end
    end
    Wait(1000)
  end
end)

-- ── État de mission (serveur) ───────────────────────────────────────────────
local function clearBlip()
  if blip then RemoveBlip(blip) end
  blip = nil
end

RegisterNetEvent('fw:mission:update', function(state)
  if type(state) ~= 'table' then return end
  local newStep = not current or current.stepIndex ~= state.stepIndex or current.runId ~= state.runId
  current = state
  clearBlip()
  if state.step then
    blip = AddBlipForCoord(state.step.position.x, state.step.position.y, state.step.position.z)
    SetBlipSprite(blip, 1)
    SetBlipColour(blip, 5)
    SetBlipRoute(blip, true)
    SetBlipRouteColour(blip, 5)
    BeginTextCommandSetBlipName('STRING')
    AddTextComponentSubstringPlayerName(state.step.label)
    EndTextCommandSetBlipName(blip)
    if newStep then notify('mission.step', { label = state.step.label, index = state.stepIndex + 1, count = state.stepCount }) end
  end
end)

RegisterNetEvent('fw:mission:end', function(r)
  clearBlip()
  current = nil
  if type(r) ~= 'table' then return end
  if r.status == 'success' then notify('mission.success', { kind = 'money', amount = r.reward, crew = r.crewShare })
  else notify('mission.failed', { kind = 'police', reason = FAIL[r.reason] or tostring(r.reason) }) end
end)

local function call(name, payload)
  local res = core:Rpc(name, payload)
  if not res.ok then notify('mission.error', { kind = 'police', reason = ERRORS[res.data] or tostring(res.data) }) end
  return res
end

local function interact(step)
  busy = true
  local res = call('mission.interactBegin', { runId = current.runId })
  if not res.ok then busy = false return end
  local seconds = (res.data and res.data.seconds) or step.interactSeconds
  local ped = PlayerPedId()
  TaskStartScenarioInPlace(ped, 'PROP_HUMAN_BUM_BIN', 0, true)
  local finishAt = GetGameTimer() + seconds * 1000 + 250
  local cancelled = false
  while GetGameTimer() < finishAt do
    help(('%s… %d s  ~INPUT_VEH_DUCK~ annuler'):format(step.label, math.ceil((finishAt - GetGameTimer()) / 1000)))
    if IsControlJustPressed(0, 73) or IsEntityDead(ped) or #(GetEntityCoords(ped) - vec(step.position)) > step.radius then cancelled = true break end
    Wait(0)
  end
  ClearPedTasks(ped)
  if not cancelled and current then call('mission.interactFinish', { runId = current.runId }) end
  busy = false
end

-- ── Boucle : contacts proches et objectif courant ───────────────────────────
CreateThread(function()
  while true do
    local sleep = 500
    local ped = PlayerPedId()
    local me = GetEntityCoords(ped)
    if not current then
      for _, m in ipairs(defs) do
        if contacts[m.id] and #(me - vec(m.contact)) < TALK_DISTANCE then
          sleep = 0
          help(('~INPUT_CONTEXT~ Parler à %s'):format(m.label))
          if IsControlJustPressed(0, 38) and not busy then
            busy = true
            if m.description and m.description ~= '' then notify('mission.briefing', { label = m.label, text = m.description }) end
            CreateThread(function() call('mission.start', { missionId = m.id }); busy = false end)
          end
        end
      end
    else
      sleep = 0
      local step = current.step
      if step then
        local left = math.max(0, math.floor((current.endsAt - GetCloudTimeAsInt() * 1000) / 1000))
        objectiveText(('%s  (%d/%d) — %02d:%02d'):format(step.label, current.stepIndex + 1, current.stepCount, left // 60, left % 60))
        local p = vec(step.position)
        local d = #(me - p)
        if d < 80.0 and step.type ~= 'eliminate' then DrawMarker(1, p.x, p.y, p.z - 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, step.radius * 2.0, step.radius * 2.0, 0.6, 255, 178, 61, 90, false, false, 2, false, nil, nil, false) end
        if step.type == 'goto' and d <= step.radius and GetGameTimer() - lastArrive > 1500 and not busy then
          lastArrive = GetGameTimer()
          CreateThread(function() busy = true; call('mission.arrive', { runId = current.runId }); busy = false end)
        elseif step.type == 'interact' and d <= step.radius and not busy then
          help(('~INPUT_CONTEXT~ %s'):format(step.label))
          if IsControlJustPressed(0, 38) then CreateThread(function() interact(step) end) end
        end
      end
    end
    Wait(sleep)
  end
end)

RegisterCommand('abandonmission', function()
  if not current then return end
  CreateThread(function() call('mission.abandon', { runId = current.runId }) end)
end, false)

-- Resynchronisation après redémarrage de la ressource.
AddEventHandler('fw:client:spawned', function()
  CreateThread(function() core:Rpc('mission.current', {}) end)
end)

AddEventHandler('onResourceStop', function(name)
  if name ~= GetCurrentResourceName() then return end
  clearBlip()
  for id in pairs(contacts) do deleteContact(id) end
end)
