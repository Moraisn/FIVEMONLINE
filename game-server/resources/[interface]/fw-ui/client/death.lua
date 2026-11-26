-- Mort (écran repris de Vision) : affichage et demande de réapparition. La mort est constatée par le serveur
-- (fw-core services/death.ts) ; la réapparition (délai, frais, hôpital) aussi. Ici : écran, réanimation locale
-- à la position imposée par le serveur, protection temporaire. STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local showing = false

local function setScreen(state, timer)
  if state then
    SendNUIMessage({ action = 'nui:deathscreen:data', data = { timer = timer or 0, id = GetPlayerServerId(PlayerId()), type = 1 } })
    if not showing then
      showing = true
      FWUI.Open('death', { cursor = true, locked = true })
      SendNUIMessage({ action = 'nui:deathscreen:visible', data = true })
    end
  elseif showing then
    showing = false
    SendNUIMessage({ action = 'nui:deathscreen:visible', data = false })
    FWUI.Close('death')
  end
end

RegisterNetEvent('fw:death:state', function(s)
  if type(s) ~= 'table' then return end
  setScreen(s.dead == true, tonumber(s.timer) or 0)
end)

RegisterNUICallback('nui:deathscreen:respawn', function(_, cb)
  cb({ ok = true })
  CreateThread(function()
    local r = core:Rpc('death.respawn', {})
    if not r.ok then
      local msg = r.data == 'TOO_EARLY' and 'Patientez avant de réapparaître.' or ('Réapparition impossible (%s)'):format(tostring(r.data))
      exports['fw-ui']:Notify({ type = 'ROUGE', content = msg, duration = 5 })
    end
  end)
end)

RegisterNUICallback('nui:deathscreen:send-report', function(data, cb)
  cb({ ok = true })
  if type(data) == 'table' and type(data.report) == 'string' and #data.report >= 5 then ExecuteCommand('report ' .. data.report:sub(1, 400)) end
end)

RegisterNUICallback('nui:deathscreen:callemergency', function(_, cb) cb({ ok = false }) end)

-- Réapparition ordonnée par le serveur (position déjà imposée côté serveur).
RegisterNetEvent('fw:death:respawn', function(p)
  if type(p) ~= 'table' then return end
  setScreen(false)
  DoScreenFadeOut(400)
  while not IsScreenFadedOut() do Wait(0) end
  NetworkResurrectLocalPlayer(p.x, p.y, p.z, p.w or 0.0, 0, false)
  local ped = PlayerPedId()
  SetEntityHealth(ped, GetEntityMaxHealth(ped))
  ClearPedBloodDamage(ped)
  ClearPedTasksImmediately(ped)
  DoScreenFadeIn(800)
  exports['fw-ui']:Notify({ type = 'BLEU', content = ('Soigné à %s. Frais médicaux : %d $.'):format(tostring(p.hospital), tonumber(p.fee) or 0), duration = 7 })
  -- Protection anti-spawn-kill : invulnérable et sans arme pendant quelques secondes (GAME_DESIGN §7).
  local untilAt = GetGameTimer() + (tonumber(p.protection) or 0) * 1000
  CreateThread(function()
    SetEntityAlpha(ped, 180, false)
    while GetGameTimer() < untilAt do
      SetEntityInvincible(PlayerPedId(), true)
      DisablePlayerFiring(PlayerId(), true)
      DisableControlAction(0, 24, true); DisableControlAction(0, 25, true); DisableControlAction(0, 140, true)
      Wait(0)
    end
    SetEntityInvincible(PlayerPedId(), false)
    ResetEntityAlpha(PlayerPedId())
  end)
end)

-- Après un rechargement de l'interface : redemander l'état au serveur.
AddEventHandler('fw:client:spawned', function()
  CreateThread(function()
    local r = core:Rpc('death.state', {})
    if r.ok and r.data.dead then setScreen(true, r.data.timer) end
  end)
end)
