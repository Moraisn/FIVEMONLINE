-- Missions côté client : contacts PNJ, objectif courant (GPS, marqueur, panneau d'information fw-ui), interactions,
-- notifications « personnage » de Vision (D-123).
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
  NOT_INTERACTING = 'Action interrompue.', BAG_FULL = 'Votre sac est plein.', ALREADY_LOOTED = 'Déjà pris.', NOT_LOOTING = 'Prise interrompue.', BOARD_ONLY = 'Mission disponible depuis un ordinateur.', HEIST_ONLY = 'Mission de braquage (tableau de la planque).', NOT_LEADER = 'Seul le meneur peut abandonner.', RATE_LIMITED = 'Doucement…',
}
local FAIL = { VEHICLE_LOST = 'Le véhicule est détruit.', ARRESTED = 'Vous avez été arrêté.', TIMEOUT = 'Temps écoulé.', GOODS_LOST = 'La marchandise est perdue.', ALL_LEFT = 'Tout le monde est parti.', LEADER_ABANDONED = 'Mission abandonnée.', MISSION_REMOVED = 'Mission retirée.', SERVER_RESTART = 'Redémarrage du serveur.' }

-- Étiquette (couleur) selon l'origine de la mission.
local TAGS = { contact = { 'Contrat', '#7a7a7a' }, apartment = { 'Appartement', '#3b6fd8' }, bunker = { 'Bunker', '#c98a14' }, arcade = { 'Arcade', '#8a4fd8' }, heist = { 'Braquage', '#c0392b' } }

--- Notification du contact (portrait, nom, étiquette, message) : preset ILLEGAL de Vision.
local function say(src, message, color, duration)
  src = src or current or {}
  local tag = TAGS[src.heist and 'heist' or src.board or 'contact'] or TAGS.contact
  exports['fw-ui']:IllegalNotify({ name = src.contactName or 'Contact', portrait = src.portrait, label = src.label and src.label ~= '' and src.label or tag[1],
    labelColor = tag[2], message = message, color = color or 'noir', duration = duration or 8 })
end
local function notify(_, data) say(nil, data and data.reason or '', 'rouge', 5) end

local function vec(p) return vector3(p.x, p.y, p.z) end

local function help(text)
  BeginTextCommandDisplayHelp('STRING')
  AddTextComponentSubstringPlayerName(text)
  EndTextCommandDisplayHelp(0, false, false, -1)
end

-- Panneau d'information en bas à droite (fw-ui, repris de Vision) : étapes, objectif, temps restant, ennemis.
local function panel(state)
  if not state then return exports['fw-ui']:MissionInfo(nil) end
  local steps = {}
  for i, st in ipairs(state.steps or {}) do
    local idx = i - 1
    local icon = st.type == 'goto' and (st.carriesGoods and 'goods' or 'goto') or (st.type == 'loot' and 'goods' or st.type)
    steps[#steps + 1] = { titre = st.label, label = (state.stepIndex == idx) and st.label or nil, icon = icon,
      validate = idx < state.stepIndex, inProgress = idx == state.stepIndex }
  end
  local now = GetCloudTimeAsInt() * 1000
  local data = { title = state.label, steps = steps, timeLeft = math.max(0, math.floor((state.endsAt - now) / 1000)), timeTotal = math.floor((state.durationMs or 0) / 1000) }
  if state.step and state.step.type == 'loot' then
    local mine = state.myBag or 0
    data.counter = ('%d / %d'):format(mine, state.step.bagCapacity or 0)
    data.counterLabel = ('Sac · butin %s $'):format(math.floor(state.loot or 0))
  elseif state.step and state.step.type == 'escape' then
    data.counterLabel = 'Semez la police et quittez la zone'
  end
  if state.enemies and state.enemies.total and state.enemies.total > 0 then
    data.counter = ('%d / %d'):format(state.enemies.alive, state.enemies.total)
    data.counterLabel = 'Ennemis restants'
  end
  exports['fw-ui']:MissionInfo(data)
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

local vehBlip = nil
local function clearVehBlip() if vehBlip then RemoveBlip(vehBlip) end vehBlip = nil end

RegisterNetEvent('fw:mission:update', function(state)
  if type(state) ~= 'table' then return end
  local newStep = not current or current.stepIndex ~= state.stepIndex or current.runId ~= state.runId
  current = state
  clearBlip()
  clearVehBlip()
  local step = state.step
  if step then
    local inVehicle = step.type == 'vehicle' and state.vehicle and NetworkDoesNetworkIdExist(state.vehicle) and GetVehiclePedIsIn(PlayerPedId(), false) == NetToVeh(state.vehicle)
    if step.type == 'vehicle' and state.vehicle and not inVehicle then
      -- D'abord le véhicule à voler, ensuite le point de livraison.
      if NetworkDoesNetworkIdExist(state.vehicle) then
        vehBlip = AddBlipForEntity(NetToVeh(state.vehicle))
        SetBlipSprite(vehBlip, 225); SetBlipColour(vehBlip, 5); SetBlipRoute(vehBlip, true); SetBlipRouteColour(vehBlip, 5)
        BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName('Véhicule à voler'); EndTextCommandSetBlipName(vehBlip)
      end
    elseif step.type == 'escape' then
      blip = AddBlipForRadius(step.position.x, step.position.y, step.position.z, step.radius + 0.0)
      SetBlipColour(blip, 1); SetBlipAlpha(blip, 90)
    else
      blip = AddBlipForCoord(step.position.x, step.position.y, step.position.z)
      SetBlipSprite(blip, 1); SetBlipColour(blip, 5); SetBlipRoute(blip, true); SetBlipRouteColour(blip, 5)
      BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName(step.label); EndTextCommandSetBlipName(blip)
    end
    if newStep then say(state, (step.message and step.message ~= '') and step.message or step.label) end
  end
  panel(state)
end)

-- Téléportation serveur (entrée dans un bâtiment, île) : fondu et chargement des collisions.
RegisterNetEvent('fw:mission:teleported', function(p)
  CreateThread(function()
    DoScreenFadeOut(300)
    Wait(350)
    RequestCollisionAtCoord(p.x + 0.0, p.y + 0.0, p.z + 0.0)
    local deadline = GetGameTimer() + 4000
    while not HasCollisionLoadedAroundEntity(PlayerPedId()) and GetGameTimer() < deadline do Wait(50) end
    DoScreenFadeIn(500)
  end)
end)

RegisterNetEvent('fw:mission:end', function(r)
  clearBlip()
  clearVehBlip()
  local last = current
  current = nil
  panel(nil)
  if type(r) ~= 'table' then return end
  local src = { contactName = r.contactName, portrait = r.portrait, label = r.label, board = last and last.board, heist = last and last.heist }
  if r.status == 'success' then
    local msg = ('Beau travail. %s $ pour vous'):format(math.floor(r.reward or 0))
    if (r.crewShare or 0) > 0 then msg = msg .. (', %s $ pour le crew'):format(math.floor(r.crewShare)) end
    say(src, msg .. '.', 'vert', 10)
  else
    say(src, ('Mission échouée : %s'):format(FAIL[r.reason] or tostring(r.reason)), 'rouge', 10)
  end
end)

local function call(name, payload)
  local res = core:Rpc(name, payload)
  if not res.ok then notify('mission.error', { kind = 'police', reason = ERRORS[res.data] or tostring(res.data) }) end
  return res
end

-- Animations par type d'action (le serveur ne contrôle que la position et la durée).
local ANIMS = {
  search = { scenario = 'PROP_HUMAN_BUM_BIN' }, grab = { scenario = 'PROP_HUMAN_BUM_BIN' },
  hack = { dict = 'anim@heists@prison_heiststation@cop_reactions', name = 'cop_b_idle' },
  drill = { scenario = 'WORLD_HUMAN_CONST_DRILL' }, plant = { dict = 'anim@heists@ornate_bank@thermal_charge', name = 'thermal_charge' },
  photo = { scenario = 'WORLD_HUMAN_PAPARAZZI' }, talk = { scenario = 'WORLD_HUMAN_STAND_MOBILE' },
}
local function playAnim(kind)
  local ped = PlayerPedId()
  local a = ANIMS[kind] or ANIMS.search
  if a.scenario then return TaskStartScenarioInPlace(ped, a.scenario, 0, true) end
  RequestAnimDict(a.dict)
  local deadline = GetGameTimer() + 2000
  while not HasAnimDictLoaded(a.dict) and GetGameTimer() < deadline do Wait(0) end
  if HasAnimDictLoaded(a.dict) then TaskPlayAnim(ped, a.dict, a.name, 4.0, -4.0, -1, 1, 0.0, false, false, false) end
end

local VERB = { search = 'Fouille', grab = 'Ramassage', hack = 'Piratage', drill = 'Perçage', plant = 'Pose', photo = 'Photo', talk = 'Discussion' }

local function interact(step)
  busy = true
  local kind = step.interactKind or 'search'
  -- Mini-jeu (piratage, perçage) avant l'action : un échec déclenche l'alarme (2 étoiles) et on recommence.
  if kind == 'hack' or kind == 'drill' then
    local ok = exports['fw-ui']:Minigame(kind, 1)
    if not ok then
      say(current, kind == 'hack' and 'Le pare-feu t’a repéré, l’alarme est partie ! Recommence.' or 'Le foret a cassé, ça a fait du bruit… Recommence.', 'rouge', 6)
      core:Rpc('mission.alarm', { runId = current.runId })
      busy = false
      return
    end
  end
  local res = call('mission.interactBegin', { runId = current.runId })
  if not res.ok then busy = false return end
  local seconds = (res.data and res.data.seconds) or step.interactSeconds
  local ped = PlayerPedId()
  playAnim(kind)
  local finishAt = GetGameTimer() + seconds * 1000 + 250
  local cancelled = false
  while GetGameTimer() < finishAt do
    help(('%s… %d s  ~INPUT_VEH_DUCK~ annuler'):format(VERB[kind] or step.label, math.ceil((finishAt - GetGameTimer()) / 1000)))
    if IsControlJustPressed(0, 73) or IsEntityDead(ped) or #(GetEntityCoords(ped) - vec(step.position)) > step.radius then cancelled = true break end
    Wait(0)
  end
  ClearPedTasks(ped)
  if not cancelled and current then call('mission.interactFinish', { runId = current.runId }) end
  busy = false
end

-- Butin : une prise par point, durée vérifiée par le serveur, sac limité par joueur.
local function loot(step, index)
  busy = true
  local res = call('mission.lootBegin', { runId = current.runId, point = index - 1 })
  if not res.ok then busy = false return end
  local seconds = (res.data and res.data.seconds) or 3
  local ped = PlayerPedId()
  local point = step.lootPoints[index]
  TaskTurnPedToFaceCoord(ped, point.x, point.y, point.z, 500)
  Wait(400)
  playAnim('grab')
  local finishAt = GetGameTimer() + seconds * 1000 + 250
  local cancelled = false
  while GetGameTimer() < finishAt do
    help(('Ramassage… %d s  ~INPUT_VEH_DUCK~ annuler'):format(math.ceil((finishAt - GetGameTimer()) / 1000)))
    if IsControlJustPressed(0, 73) or IsEntityDead(ped) or #(GetEntityCoords(ped) - vec(point)) > 2.4 then cancelled = true break end
    Wait(0)
  end
  ClearPedTasks(ped)
  if not cancelled and current then
    local r = call('mission.lootFinish', { runId = current.runId, point = index - 1 })
    if r.ok then PlaySoundFrontend(-1, 'PICK_UP', 'HUD_FRONTEND_DEFAULT_SOUNDSET', true) end
  end
  busy = false
end

local function isLooted(state, index)
  for _, i in ipairs(state.looted or {}) do if i == index - 1 then return true end end
  return false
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
            if m.description and m.description ~= '' then say({ contactName = m.contactName, portrait = m.portrait, label = m.label, board = 'contact' }, m.description, 'noir', 12) end
            CreateThread(function() call('mission.start', { missionId = m.id }); busy = false end)
          end
        end
      end
    else
      sleep = 0
      local step = current.step
      if step then
        local p = vec(step.position)
        local d = #(me - p)
        if step.type == 'goto' or step.type == 'interact' or (step.type == 'vehicle' and IsPedInAnyVehicle(ped, false)) then
          if d < 80.0 then DrawMarker(1, p.x, p.y, p.z - 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, step.radius * 2.0, step.radius * 2.0, 0.6, 255, 178, 61, 90, false, false, 2, false, nil, nil, false) end
        end
        if step.type == 'goto' and d <= step.radius and GetGameTimer() - lastArrive > 1500 and not busy then
          lastArrive = GetGameTimer()
          CreateThread(function() busy = true; call('mission.arrive', { runId = current.runId }); busy = false end)
        elseif step.type == 'interact' and d <= step.radius and not busy then
          help(('~INPUT_CONTEXT~ %s'):format(step.label))
          if IsControlJustPressed(0, 38) then CreateThread(function() interact(step) end) end
        elseif step.type == 'vehicle' and current.vehicle and NetworkDoesNetworkIdExist(current.vehicle) then
          -- Le point de livraison apparaît une fois au volant du véhicule de mission.
          local veh = NetToVeh(current.vehicle)
          local driving = GetVehiclePedIsIn(ped, false) == veh
          if driving and not blip then
            clearVehBlip()
            blip = AddBlipForCoord(p.x, p.y, p.z)
            SetBlipSprite(blip, 1); SetBlipColour(blip, 5); SetBlipRoute(blip, true); SetBlipRouteColour(blip, 5)
          elseif not driving and blip then
            clearBlip()
          end
          if not driving and #(me - GetEntityCoords(veh)) < 6.0 then help('Volez le véhicule et amenez-le au point de livraison') end
        elseif step.type == 'loot' then
          for i, lp in ipairs(step.lootPoints or {}) do
            if not isLooted(current, i) then
              local v = vec(lp)
              local dl = #(me - v)
              if dl < 40.0 then DrawMarker(29, v.x, v.y, v.z + 0.2, 0, 0, 0, 0, 0, 0, 0.45, 0.45, 0.45, 61, 255, 177, 170, true, true, 2, false, nil, nil, false) end
              if dl < 1.8 and not busy then
                help(('~INPUT_CONTEXT~ Ramasser le butin (%s $)'):format(math.floor(step.lootValue or 0)))
                if IsControlJustPressed(0, 38) then CreateThread(function() loot(step, i) end) end
              end
            end
          end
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
  clearVehBlip()
  exports['fw-ui']:MissionInfo(nil)
  for id in pairs(contacts) do deleteContact(id) end
end)
