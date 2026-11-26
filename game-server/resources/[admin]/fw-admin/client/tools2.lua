-- Outils staff supplémentaires (repris de Vision) : godmode, invisible, blips des joueurs, ordres serveur
-- (réparer, tuer, spectate par commande), réponses des commandes « / ». STATUT : écrit, non testé en jeu.

Staff.tools.godmode = false
Staff.tools.invisible = false
Staff.tools.blips = false

function Staff.SetGodmode(on)
  if on and not Staff.Can('tools.godmode') then return end
  Staff.tools.godmode = on
  SetEntityInvincible(PlayerPedId(), on)
  SetPlayerInvincible(PlayerId(), on)
end

function Staff.SetInvisible(on)
  if on and not Staff.Can('tools.invisible') then return end
  Staff.tools.invisible = on
  SetEntityVisible(PlayerPedId(), not on, false)
end

-- Blips : positions envoyées par le serveur (OneSync : les joueurs lointains ne sont pas streamés).
local blips = {}
local function clearBlips()
  for _, b in pairs(blips) do RemoveBlip(b) end
  blips = {}
end

function Staff.SetBlips(on)
  if on and not Staff.Can('tools.blips') then return end
  Staff.tools.blips = on
  clearBlips()
  if not on then return end
  CreateThread(function()
    while Staff.tools.blips do
      local list = Staff.core:Rpc('staff.positions', {})
      if list.ok then
        local seen = {}
        for _, p in ipairs(list.data) do
          seen[p.src] = true
          local b = blips[p.src]
          if not b then
            b = AddBlipForCoord(p.x, p.y, p.z)
            SetBlipSprite(b, 1)
            SetBlipColour(b, 0)
            SetBlipScale(b, 0.7)
            BeginTextCommandSetBlipName('STRING')
            AddTextComponentSubstringPlayerName(('[%d] %s'):format(p.src, p.name))
            EndTextCommandSetBlipName(b)
            blips[p.src] = b
          else
            SetBlipCoords(b, p.x, p.y, p.z)
          end
        end
        for src, b in pairs(blips) do
          if not seen[src] then RemoveBlip(b); blips[src] = nil end
        end
      end
      Wait(2000)
    end
    clearBlips()
  end)
end

-- Garder godmode / invisibilité après une mort ou un changement de ped.
CreateThread(function()
  while true do
    if Staff.tools.godmode then SetEntityInvincible(PlayerPedId(), true) end
    if Staff.tools.invisible then SetEntityVisible(PlayerPedId(), false, false) end
    Wait(1000)
  end
end)

-- ── Ordres serveur (émis après vérification de la permission) ───────────────
RegisterNetEvent('fw:staff:repair', function()
  local veh = GetVehiclePedIsIn(PlayerPedId(), false)
  if veh == 0 then return Staff.Notify('ROUGE', "Vous n'êtes pas dans un véhicule.") end
  SetVehicleFixed(veh)
  SetVehicleDeformationFixed(veh)
  SetVehicleEngineHealth(veh, 1000.0)
  SetVehicleDirtLevel(veh, 0.0)
end)

RegisterNetEvent('fw:staff:slay', function() SetEntityHealth(PlayerPedId(), 0) end)

RegisterNetEvent('fw:staff:spectate', function(d)
  if type(d) == 'table' and d.target then CreateThread(function() Staff.Spectate(d.target) end) end
end)

RegisterNetEvent('fw:staff:reply', function(r)
  if type(r) ~= 'table' then return end
  Staff.Notify(r.ok and 'VERT' or 'ROUGE', tostring(r.text or ''))
end)

-- ── Commandes locales (permission revérifiée ; aucune ne touche un autre joueur) ──
RegisterCommand('noclip', function()
  if not Staff.Can('tools.noclip') then return Staff.Notify('ROUGE', 'Permission insuffisante.') end
  Staff.SetNoclip(not Staff.tools.noclip)
end, false)
RegisterCommand('+fw_noclip', function()
  if Staff.Can('tools.noclip') then Staff.SetNoclip(not Staff.tools.noclip) end
end, false)
RegisterCommand('-fw_noclip', function() end, false)
RegisterKeyMapping('+fw_noclip', 'Staff : noclip', 'keyboard', 'F3')

RegisterCommand('tpm', function()
  if not Staff.Can('players.teleport') then return Staff.Notify('ROUGE', 'Permission insuffisante.') end
  CreateThread(Staff.TeleportToMarker)
end, false)

RegisterCommand('coords', function() if Staff.Can('menu') then Staff.CopyCoords() end end, false)
RegisterCommand('god', function()
  if not Staff.Can('tools.godmode') then return end
  Staff.SetGodmode(not Staff.tools.godmode)
  Staff.Notify('BLEU', Staff.tools.godmode and 'Godmode activé.' or 'Godmode désactivé.')
end, false)
RegisterCommand('invisible', function()
  if not Staff.Can('tools.invisible') then return end
  Staff.SetInvisible(not Staff.tools.invisible)
  Staff.Notify('BLEU', Staff.tools.invisible and 'Invisible.' or 'Visible.')
end, false)
RegisterCommand('id', function() Staff.Notify('BLEU', ('Votre identifiant : %d'):format(GetPlayerServerId(PlayerId()))) end, false)

RegisterCommand('staffhelp', function()
  CreateThread(function()
    local list = Staff.Call('staff.commands') or {}
    local lines = {}
    for _, c in ipairs(list) do lines[#lines + 1] = ('%s — %s'):format(c.usage, c.help) end
    lines[#lines + 1] = '/noclip (F3), /tpm, /god, /invisible, /coords, /id'
    print('[fw-admin] commandes staff :\n' .. table.concat(lines, '\n'))
    Staff.Notify('BLEU', ('%d commandes disponibles : liste dans la console F8.'):format(#list + 6))
  end)
end, false)

-- Suggestions du chat (si une ressource de chat est présente).
AddEventHandler('fw:client:spawned', function()
  CreateThread(function()
    if not Staff.Can('menu') then return end
    local list = Staff.Call('staff.commands') or {}
    for _, c in ipairs(list) do TriggerEvent('chat:addSuggestion', '/' .. c.name, c.help) end
  end)
end)

AddEventHandler('onResourceStop', function(name)
  if name ~= GetCurrentResourceName() then return end
  clearBlips()
  if Staff.tools.godmode then Staff.SetGodmode(false) end
  if Staff.tools.invisible then Staff.SetInvisible(false) end
end)
