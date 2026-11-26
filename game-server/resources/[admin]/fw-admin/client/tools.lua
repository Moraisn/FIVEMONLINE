-- Outils staff côté client : noclip, gamertags, spectate, soin (ordre serveur), coordonnées.
-- Les outils locaux (noclip, gamertags) ne donnent aucun pouvoir sur les autres joueurs ; leur usage hors staff
-- relève de l'anti-triche (K-012). STATUT : écrit, non testé en jeu.

Staff.tools = { noclip = false, gamertags = false, spectating = nil }

-- ── Noclip ──────────────────────────────────────────────────────────────────
local NOCLIP_SPEEDS = { 0.5, 1.5, 4.0, 10.0 }
local speedIndex = 2

function Staff.SetNoclip(on)
  if on and not Staff.Can('tools.noclip') then return end
  Staff.tools.noclip = on
  local ped = PlayerPedId()
  local ent = IsPedInAnyVehicle(ped, false) and GetVehiclePedIsIn(ped, false) or ped
  SetEntityCollision(ent, not on, not on)
  FreezeEntityPosition(ent, on)
  SetEntityInvincible(ent, on)
  SetEntityVisible(ped, not on, false)
  if not on then return end
  CreateThread(function()
    while Staff.tools.noclip do
      local e = IsPedInAnyVehicle(PlayerPedId(), false) and GetVehiclePedIsIn(PlayerPedId(), false) or PlayerPedId()
      local camRot = GetGameplayCamRot(2)
      SetEntityHeading(e, camRot.z)
      local speed = NOCLIP_SPEEDS[speedIndex] * (IsControlPressed(0, 21) and 3.0 or 1.0) -- Maj : rapide
      local pos = GetEntityCoords(e)
      local forward = GetEntityForwardVector(e)
      local pitch = math.rad(camRot.x)
      local dx, dy, dz = 0.0, 0.0, 0.0
      if IsControlPressed(0, 32) then dx, dy, dz = forward.x, forward.y, math.sin(pitch) end      -- Z
      if IsControlPressed(0, 33) then dx, dy, dz = -forward.x, -forward.y, -math.sin(pitch) end   -- S
      if IsControlPressed(0, 22) then dz = dz + 1.0 end                                           -- Espace
      if IsControlPressed(0, 36) then dz = dz - 1.0 end                                           -- Ctrl
      if IsControlJustPressed(0, 241) then speedIndex = math.min(#NOCLIP_SPEEDS, speedIndex + 1) end -- molette
      if IsControlJustPressed(0, 242) then speedIndex = math.max(1, speedIndex - 1) end
      SetEntityCoordsNoOffset(e, pos.x + dx * speed, pos.y + dy * speed, pos.z + dz * speed, true, true, true)
      Wait(0)
    end
  end)
end

-- ── Gamertags (id serveur + nom au-dessus des joueurs proches) ─────────────
local tags = {}
function Staff.SetGamertags(on)
  if on and not Staff.Can('tools.gamertags') then return end
  Staff.tools.gamertags = on
  for _, t in pairs(tags) do RemoveMpGamerTag(t) end
  tags = {}
  if not on then return end
  CreateThread(function()
    while Staff.tools.gamertags do
      for _, pid in ipairs(GetActivePlayers()) do
        local ped = GetPlayerPed(pid)
        if not tags[pid] or not IsMpGamerTagActive(tags[pid]) then
          local staff = Player(GetPlayerServerId(pid)).state['fw:staff']
          local label = ('[%d] %s%s'):format(GetPlayerServerId(pid), GetPlayerName(pid), staff and (' · ' .. staff.name) or '')
          tags[pid] = CreateFakeMpGamerTag(ped, label, false, false, '', 0)
        end
        SetMpGamerTagVisibility(tags[pid], 0, true)
        SetMpGamerTagVisibility(tags[pid], 2, true) -- barre de vie
      end
      Wait(500)
    end
  end)
end

-- ── Spectate ────────────────────────────────────────────────────────────────
function Staff.Spectate(targetSrc)
  if Staff.tools.spectating then
    local ped = PlayerPedId()
    NetworkSetInSpectatorMode(false, ped)
    local back = Staff.tools.spectating.back
    Staff.tools.spectating = nil
    Staff.Call('staff.stopSpectate')
    SetEntityCoords(ped, back.x, back.y, back.z, false, false, false, false)
    FreezeEntityPosition(ped, false)
    SetEntityVisible(ped, true, false)
    return
  end
  local data = Staff.Call('staff.spectate', { target = targetSrc })
  if not data then return end
  local ped = PlayerPedId()
  Staff.tools.spectating = { target = targetSrc, back = GetEntityCoords(ped) }
  SetEntityVisible(ped, false, false)
  FreezeEntityPosition(ped, true)
  -- Se placer sous la cible le temps que son ped soit streamé.
  SetEntityCoords(ped, data.coords.x, data.coords.y, data.coords.z - 10.0, false, false, false, false)
  local deadline = GetGameTimer() + 5000
  local player = GetPlayerFromServerId(targetSrc)
  while (player == -1 or not DoesEntityExist(GetPlayerPed(player))) and GetGameTimer() < deadline do
    Wait(100)
    player = GetPlayerFromServerId(targetSrc)
  end
  if player == -1 then
    Staff.Notify('ROUGE', 'Impossible de suivre ce joueur.')
    return Staff.Spectate(nil)
  end
  NetworkSetInSpectatorMode(true, GetPlayerPed(player))
end

-- ── Ordres serveur ──────────────────────────────────────────────────────────
-- Soin : l'événement ne vient QUE du serveur (RegisterNetEvent), émis après vérification de la permission.
RegisterNetEvent('fw:staff:heal', function()
  local ped = PlayerPedId()
  if IsEntityDead(ped) then
    local p = GetEntityCoords(ped)
    NetworkResurrectLocalPlayer(p.x, p.y, p.z, GetEntityHeading(ped), 0, false)
    ped = PlayerPedId()
  end
  SetEntityHealth(ped, GetEntityMaxHealth(ped))
  ClearPedBloodDamage(ped)
end)

function Staff.CopyCoords()
  local ped = PlayerPedId()
  local p = GetEntityCoords(ped)
  local text = ('vector4(%.2f, %.2f, %.2f, %.2f)'):format(p.x, p.y, p.z, GetEntityHeading(ped))
  print('[fw-admin] ' .. text)
  Staff.Notify('BLEU', 'Coordonnées affichées dans la console F8.')
end

function Staff.TeleportToMarker()
  if not Staff.Can('tools.noclip') then return end
  local blip = GetFirstBlipInfoId(8)
  if not DoesBlipExist(blip) then return Staff.Notify('ROUGE', 'Aucun point placé sur la carte.') end
  local c = GetBlipInfoIdCoord(blip)
  local ped = PlayerPedId()
  for z = 1000.0, 0.0, -25.0 do
    SetEntityCoordsNoOffset(ped, c.x, c.y, z, false, false, false)
    Wait(10)
    local found, groundZ = GetGroundZFor_3dCoord(c.x, c.y, z, false)
    if found then
      SetEntityCoordsNoOffset(ped, c.x, c.y, groundZ + 1.0, false, false, false)
      return
    end
  end
end

AddEventHandler('onResourceStop', function(name)
  if name ~= GetCurrentResourceName() then return end
  if Staff.tools.noclip then Staff.SetNoclip(false) end
  if Staff.tools.gamertags then Staff.SetGamertags(false) end
end)
