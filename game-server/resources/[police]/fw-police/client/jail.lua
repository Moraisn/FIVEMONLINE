-- Arrestation et prison côté client (D-013). Le serveur constate l'arrestation, tient la peine et décide de
-- l'évasion ; ici : mains levées (X), affichages, tâches (travail, brèche) qui ne font que demander au serveur.
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local jail = nil            -- état poussé par le serveur (fw:jail:state)
local deadline = 0          -- fin de peine estimée (GetGameTimer) pour l'affichage
local breachEnd = 0
local busy = false
local handsUp = false

local function notify(color, text) exports['fw-ui']:Notify({ type = color, content = text, duration = 7 }) end
local function help(text)
  BeginTextCommandDisplayHelp('STRING')
  AddTextComponentSubstringPlayerName(text)
  EndTextCommandDisplayHelp(0, false, false, -1)
end
local function text2d(text, y, scale)
  SetTextFont(4); SetTextScale(0.0, scale or 0.55); SetTextColour(255, 255, 255, 230); SetTextCentre(true); SetTextOutline()
  BeginTextCommandDisplayText('STRING'); AddTextComponentSubstringPlayerName(text); EndTextCommandDisplayText(0.5, y)
end
local function fmt(ms)
  local s = math.max(0, math.floor(ms / 1000))
  return ('%02d:%02d'):format(s // 60, s % 60)
end
local function loadDict(d)
  RequestAnimDict(d)
  local t = GetGameTimer()
  while not HasAnimDictLoaded(d) and GetGameTimer() - t < 2000 do Wait(10) end
end

-- ── Mains levées (reddition) ─────────────────────────────────────────────────
RegisterCommand('+fw_handsup', function()
  local ped = PlayerPedId()
  if IsPedInAnyVehicle(ped, false) or IsEntityDead(ped) or jail then return end
  handsUp = not handsUp
  if handsUp then
    loadDict('missminuteman_1ig_2')
    TaskPlayAnim(ped, 'missminuteman_1ig_2', 'handsup_enter', 8.0, 8.0, -1, 50, 0, false, false, false)
  else
    ClearPedTasks(ped)
  end
  if (tonumber(LocalPlayer.state['fw:wanted']) or 0) > 0 then
    CreateThread(function() core:Rpc('jail.surrender', { up = handsUp }) end)
  end
end, false)
RegisterCommand('-fw_handsup', function() end, false)
RegisterKeyMapping('+fw_handsup', 'Lever les mains (se rendre)', 'keyboard', 'X')

-- Tant que les mains sont levées : pas d'arme, reddition renouvelée auprès du serveur.
CreateThread(function()
  while true do
    if handsUp then
      DisablePlayerFiring(PlayerId(), true)
      DisableControlAction(0, 24, true); DisableControlAction(0, 25, true)
      if (tonumber(LocalPlayer.state['fw:wanted']) or 0) > 0 and GetGameTimer() % 5000 < 20 then
        CreateThread(function() core:Rpc('jail.surrender', { up = true }) end)
      end
      Wait(0)
    else
      Wait(500)
    end
  end
end)

RegisterNetEvent('fw:jail:arresting', function(seconds)
  CreateThread(function()
    local untilAt = GetGameTimer() + 1100
    while GetGameTimer() < untilAt do help(('~r~Arrestation en cours~s~ (%d s) — fuyez ou levez les mains (~INPUT_VEH_DUCK~)'):format(math.floor(tonumber(seconds) or 0))); Wait(0) end
  end)
end)

-- Tué par la police pendant une recherche (D-128) : la réapparition se fera en prison.
RegisterNetEvent('fw:police:downed', function()
  notify('ROUGE', 'Neutralisé par la police : à la réapparition, direction la prison (amende et peine selon vos étoiles).')
end)

RegisterNetEvent('fw:jail:arrested', function(a)
  handsUp = false
  ClearPedTasksImmediately(PlayerPedId())
  DoScreenFadeOut(500)
  Wait(700)
  DoScreenFadeIn(1000)
  if type(a) == 'table' and a.staff then
    notify('ROUGE', ('Mis en prison par le staff : %d min (%s).'):format(tonumber(a.minutes) or 0, tostring(a.reason or '')))
  elseif type(a) == 'table' then
    notify('ROUGE', ('Arrêté (%d ★) : %d min de prison, amende de %d $.'):format(tonumber(a.level) or 0, tonumber(a.minutes) or 0, tonumber(a.fine) or 0))
  end
end)

RegisterNetEvent('fw:jail:released', function(r)
  jail = nil
  if type(r) == 'table' and r.escaped then notify('JAUNE', 'Évadé ! La police vous recherche (3 ★).')
  else notify('VERT', 'Peine purgée : vous êtes libre.') end
end)

RegisterNetEvent('fw:jail:escapeFailed', function(r)
  notify('ROUGE', ('Évasion ratée : peine allongée de 50 %% (%s restantes).'):format(fmt(tonumber(r and r.remainingMs) or 0)))
end)

RegisterNetEvent('fw:jail:state', function(s)
  if type(s) ~= 'table' or not s.jailed then jail = nil; return end
  jail = s
  deadline = GetGameTimer() + (tonumber(s.remainingMs) or 0)
  breachEnd = (s.escape and s.escape.phase == 'breached') and (GetGameTimer() + (tonumber(s.escape.secondsLeft) or 0) * 1000) or 0
end)

AddEventHandler('fw:client:spawned', function()
  CreateThread(function() core:Rpc('jail.state', {}) end)
end)

-- ── Tâches (travail, brèche) : scénario pendant la durée, annulé si on s'éloigne ──
local function runTask(scenario, seconds, anchor, beginName, beginPayload, finishName, cancelName)
  busy = true
  CreateThread(function()
    local r = core:Rpc(beginName, beginPayload or {})
    if not r.ok then busy = false; return notify('ROUGE', ('Impossible (%s)'):format(tostring(r.data))) end
    local ped = PlayerPedId()
    TaskStartScenarioInPlace(ped, scenario, 0, true)
    local endAt = GetGameTimer() + (tonumber(r.data.seconds) or seconds) * 1000
    local ok = true
    while GetGameTimer() < endAt do
      if #(GetEntityCoords(PlayerPedId()) - anchor) > 2.5 or IsEntityDead(PlayerPedId()) then ok = false break end
      text2d(('%d s'):format(math.ceil((endAt - GetGameTimer()) / 1000)), 0.86, 0.5)
      Wait(0)
    end
    ClearPedTasks(PlayerPedId())
    if not ok then
      if cancelName then core:Rpc(cancelName, {}) end
      busy = false
      return notify('ROUGE', 'Tâche interrompue.')
    end
    local f = core:Rpc(finishName, {})
    if f.ok and f.data.pay then notify('VERT', ('Travail terminé : +%d $, peine réduite.'):format(f.data.pay))
    elseif f.ok and f.data.minutes then notify('JAUNE', ('Brèche ouverte ! Sortez du périmètre en moins de %d min.'):format(f.data.minutes))
    elseif not f.ok then notify('ROUGE', ('Échec (%s)'):format(tostring(f.data))) end
    busy = false
  end)
end

-- ── Boucle d'affichage en prison ─────────────────────────────────────────────
CreateThread(function()
  while true do
    if not jail then Wait(1000) else
      local now = GetGameTimer()
      text2d(('PRISON — %s'):format(fmt(deadline - now)), 0.03, 0.6)
      if breachEnd > now then text2d(('~y~Évasion en cours : sortez du périmètre (%s)'):format(fmt(breachEnd - now)), 0.075, 0.45) end
      DisablePlayerFiring(PlayerId(), true)
      local me = GetEntityCoords(PlayerPedId())
      if not busy then
        for i, p in ipairs(jail.workPoints or {}) do
          local v = vector3(p.x, p.y, p.z)
          local d = #(me - v)
          if d < 15.0 then DrawMarker(1, p.x, p.y, p.z - 1.0, 0, 0, 0, 0, 0, 0, 1.0, 1.0, 0.3, 120, 200, 255, 120, false, false, 2, false, nil, nil, false) end
          if d < 1.5 then
            help('~INPUT_CONTEXT~ Travailler (paie + réduction de peine)')
            if IsControlJustReleased(0, 38) then runTask('WORLD_HUMAN_HAMMERING', jail.workSeconds or 8, v, 'jail.workBegin', { point = i - 1 }, 'jail.workFinish') end
          end
        end
        local e = jail.escapePoint
        if e and breachEnd <= now then
          local v = vector3(e.x, e.y, e.z)
          if #(me - v) < 1.5 then
            help('~INPUT_CONTEXT~ Forcer la brèche (évasion : risque +50 % de peine)')
            if IsControlJustReleased(0, 38) then runTask('WORLD_HUMAN_WELDING', jail.escapeHoldSeconds or 45, v, 'jail.escapeBegin', nil, 'jail.escapeFinish', 'jail.escapeCancel') end
          end
        end
      end
      Wait(0)
    end
  end
end)
