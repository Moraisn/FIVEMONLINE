-- Braquages côté client : PNJ caissier, menace (viser avec une arme), fouille des caisses / du coffre.
-- Le client ne fait que demander : fw-core vérifie distances (positions serveur), durées, recharges et paie le butin.
-- Lieux : GlobalState `fw:cfg:robberies` (Gestion → Braquages). État : GlobalState `fw:robbery:<lieu>`.
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']

local SPAWN_RADIUS = 60.0      -- PNJ créés localement à proximité seulement
local THREAT_DISTANCE = 9.0    -- marge sous la règle serveur (10 m)
local LOOT_DISTANCE = 1.5      -- marge sous la règle serveur (2 m)

local sites = {}
local clerks = {}              -- lieu → ped local
local active = {}              -- lieu → { points = {...}, lootSeconds }
local busy = false

local ERRORS = {
  SITE_DISABLED = 'Ce commerce ne peut pas être braqué.', ON_COOLDOWN = 'Ce commerce a été braqué récemment.',
  ALREADY_ACTIVE = 'Un braquage est déjà en cours ici.', TOO_FAR = 'Rapprochez-vous.', NOT_ENOUGH_PLAYERS = 'Pas assez de braqueurs sur place.',
  ALREADY_LOOTED = 'Déjà vidé.', BUSY = 'Quelqu’un fouille déjà.', TOO_SOON = 'Fouille interrompue trop tôt.', NOT_ACTIVE = 'Le braquage est terminé.',
  NOT_LOOTING = 'Fouille interrompue.', RATE_LIMITED = 'Doucement…',
}

-- Notifications « personnage » de Vision (preset ILLEGAL, D-123) : le complice qui guide le braquage.
local function money(n) return (tostring(math.floor(tonumber(n) or 0)):reverse():gsub('(%d%d%d)', '%1 '):reverse():gsub('^ ', '')) .. ' $' end
local MESSAGES = {
  ['robbery.started'] = function(d) return ('%s : le caissier panique. Videz les caisses et le coffre, vite.'):format(d.label or 'Braquage'), 'jaune' end,
  ['robbery.loot'] = function(d) return ('%s dans le sac. Continuez.'):format(money(d.amount)), 'vert' end,
  ['robbery.done'] = function() return 'Tout est vidé. Disparaissez avant l’arrivée des flics !', 'vert' end,
  ['robbery.error'] = function(d) return tostring(d.reason or ''), 'rouge' end,
  ['robbery.aborted'] = function() return 'Vous avez quitté les lieux : braquage abandonné.', 'rouge' end,
}
local function notify(key, data)
  local f = MESSAGES[key]
  if not f then return end
  local message, color = f(data or {})
  exports['fw-ui']:IllegalNotify({ name = 'Complice', portrait = 'CHAR_LESTER', label = 'Braquage', labelColor = '#c0392b', message = message, color = color, duration = 7 })
end

local function stateOf(id)
  return GlobalState['fw:robbery:' .. id] or {}
end

local function vec(p) return vector3(p.x, p.y, p.z) end

local function help(text)
  BeginTextCommandDisplayHelp('STRING')
  AddTextComponentSubstringPlayerName(text)
  EndTextCommandDisplayHelp(0, false, false, -1)
end

-- ── Lieux ───────────────────────────────────────────────────────────────────
local function deleteClerk(id)
  if clerks[id] and DoesEntityExist(clerks[id]) then DeleteEntity(clerks[id]) end
  clerks[id] = nil
end

local function loadSites(value)
  for id in pairs(clerks) do deleteClerk(id) end
  sites = {}
  for _, s in ipairs((type(value) == 'table' and value.sites) or {}) do
    if s.enabled and type(s.clerk) == 'table' then sites[#sites + 1] = s end
  end
end

loadSites(GlobalState['fw:cfg:robberies'])
AddStateBagChangeHandler('fw:cfg:robberies', 'global', function(_, _, value) loadSites(value) end)

local function spawnClerk(s)
  local model = joaat(s.clerkModel ~= '' and s.clerkModel or 'mp_m_shopkeep_01')
  if not IsModelInCdimage(model) then model = joaat('mp_m_shopkeep_01') end
  RequestModel(model)
  local deadline = GetGameTimer() + 5000
  while not HasModelLoaded(model) and GetGameTimer() < deadline do Wait(0) end
  if not HasModelLoaded(model) then return end
  local ped = CreatePed(4, model, s.clerk.x, s.clerk.y, s.clerk.z - 1.0, s.clerk.w or 0.0, false, true) -- local, non réseau
  SetModelAsNoLongerNeeded(model)
  SetEntityInvincible(ped, true)
  SetBlockingOfNonTemporaryEvents(ped, true)
  FreezeEntityPosition(ped, true)
  SetPedFleeAttributes(ped, 0, false)
  clerks[s.id] = ped
end

-- Boucle lente : création / suppression des PNJ selon la distance, posture selon l'état du braquage.
CreateThread(function()
  while true do
    local me = GetEntityCoords(PlayerPedId())
    for _, s in ipairs(sites) do
      local near = #(me - vec(s.clerk)) < SPAWN_RADIUS
      if near and not clerks[s.id] then spawnClerk(s)
      elseif not near and clerks[s.id] then deleteClerk(s.id) end
      local ped = clerks[s.id]
      if ped then
        local st = stateOf(s.id)
        if st.active and not IsEntityPlayingAnim(ped, 'missminuteman_1ig_2', 'handsup_base', 3) then
          RequestAnimDict('missminuteman_1ig_2')
          if HasAnimDictLoaded('missminuteman_1ig_2') then TaskPlayAnim(ped, 'missminuteman_1ig_2', 'handsup_base', 8.0, -8.0, -1, 49, 0, false, false, false) end
        elseif not st.active and IsEntityPlayingAnim(ped, 'missminuteman_1ig_2', 'handsup_base', 3) then
          ClearPedTasks(ped)
        end
      end
      if not stateOf(s.id).active then active[s.id] = nil end
    end
    Wait(1000)
  end
end)

-- ── Points à fouiller (caisses puis coffre, même ordre que le serveur) ───────
local function pointsOf(s)
  local pts = {}
  for _, r in ipairs(s.registers or {}) do pts[#pts + 1] = { kind = 'register', pos = r } end
  if s.safe then pts[#pts + 1] = { kind = 'safe', pos = s.safe } end
  return pts
end

local function loot(s, index, point, seconds)
  busy = true
  local res = core:Rpc('robbery.lootBegin', { siteId = s.id, point = index - 1 })
  if not res.ok then busy = false return notify('robbery.error', { reason = ERRORS[res.data] or tostring(res.data) }) end
  seconds = (res.data and res.data.lootSeconds) or seconds
  local ped = PlayerPedId()
  TaskStartScenarioInPlace(ped, point.kind == 'safe' and 'PROP_HUMAN_BUM_BIN' or 'PROP_HUMAN_PARKING_METER', 0, true)
  local finishAt = GetGameTimer() + seconds * 1000 + 250 -- petite marge : l'horloge serveur fait foi
  local cancelled = false
  while GetGameTimer() < finishAt do
    local left = math.ceil((finishAt - GetGameTimer()) / 1000)
    help(('Fouille en cours… %d s  ~INPUT_VEH_DUCK~ annuler'):format(left))
    if IsControlJustPressed(0, 73) or #(GetEntityCoords(ped) - vec(point.pos)) > LOOT_DISTANCE + 0.5 or IsEntityDead(ped) then cancelled = true break end
    Wait(0)
  end
  ClearPedTasks(ped)
  if cancelled then busy = false return notify('robbery.error', { reason = 'Fouille annulée.' }) end
  res = core:Rpc('robbery.lootFinish', { siteId = s.id, point = index - 1 })
  busy = false
  if not res.ok then return notify('robbery.error', { reason = ERRORS[res.data] or tostring(res.data) }) end
  notify('robbery.loot', { kind = 'money', amount = res.data.reward })
  if res.data.done then notify('robbery.done', { kind = 'money' }) end
end

-- ── Boucle rapide : menace et fouille, uniquement près d'un lieu ─────────────
CreateThread(function()
  while true do
    local sleep = 500
    local pid, ped = PlayerId(), PlayerPedId()
    local me = GetEntityCoords(ped)
    for _, s in ipairs(sites) do
      local clerk = clerks[s.id]
      if clerk and #(me - vec(s.clerk)) < 25.0 then
        sleep = 0
        local st = stateOf(s.id)
        -- Menace : viser le caissier avec une arme, de près.
        -- (recharge : indication locale seulement, l'horloge serveur fait foi)
        if not st.active and not busy and GetCloudTimeAsInt() * 1000 >= (st.cooldownUntil or 0) then
          if IsPedArmed(ped, 4) and IsPlayerFreeAimingAtEntity(pid, clerk) and #(me - vec(s.clerk)) < THREAT_DISTANCE then
            busy = true
            local res = core:Rpc('robbery.start', { siteId = s.id })
            busy = false
            if res.ok then
              active[s.id] = { lootSeconds = res.data.lootSeconds }
              notify('robbery.started', { label = s.label })
            else
              notify('robbery.error', { reason = ERRORS[res.data] or tostring(res.data) })
              Wait(3000)
            end
          end
        end
        -- Fouille : marqueurs sur les points restants, E pour fouiller.
        if st.active then
          local looted = st.looted or {}
          for i, pt in ipairs(pointsOf(s)) do
            if not looted[i] then
              local p = vec(pt.pos)
              DrawMarker(2, p.x, p.y, p.z + 0.3, 0.0, 0.0, 0.0, 180.0, 0.0, 0.0, 0.25, 0.25, 0.2, 255, 61, 110, 180, true, true, 2, false, nil, nil, false)
              if not busy and #(me - p) < LOOT_DISTANCE then
                help(pt.kind == 'safe' and '~INPUT_CONTEXT~ Forcer le coffre' or '~INPUT_CONTEXT~ Vider la caisse')
                if IsControlJustPressed(0, 38) then
                  CreateThread(function() loot(s, i, pt, (active[s.id] or {}).lootSeconds or s.durationSeconds) end)
                end
              end
            end
          end
        end
      end
    end
    Wait(sleep)
  end
end)

AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() then for id in pairs(clerks) do deleteClerk(id) end end
end)
