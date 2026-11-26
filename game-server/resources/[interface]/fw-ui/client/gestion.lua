-- Gestion (touche G, écran repris de Vision, D-116). Toutes les lectures / écritures passent par les RPC
-- `gestion.*` de fw-core (proxy NUI `rpc`), qui vérifient les permissions. Ici : ouverture, position, téléportation.
-- STATUT : écrit, non testé en jeu.

local open = false

local function staffCan(perm)
  local me = LocalPlayer.state['fw:staff']
  if type(me) ~= 'table' or type(me.permissions) ~= 'table' then return false end
  for _, p in ipairs(me.permissions) do
    if p == '*' or p == perm then return true end
    if p:sub(-2) == '.*' and perm:sub(1, #p - 1) == p:sub(1, -2) then return true end
  end
  return false
end

local function setOpen(state)
  if open == state then return end
  open = state
  if state then FWUI.Open('gestion', { cursor = true }) else FWUI.Close('gestion') end
  SendNUIMessage({ action = 'nui:server-gestion:visible', data = state })
end

RegisterCommand('+fw_gestion', function()
  if open or FWUI.HasFocus() or IsPauseMenuActive() then return end
  if not staffCan('gestion.view') then return end -- affichage seulement : le serveur revérifie chaque route
  setOpen(true)
end, false)
RegisterCommand('-fw_gestion', function() end, false)
RegisterKeyMapping('+fw_gestion', 'Gestion du serveur', 'keyboard', 'G')

AddEventHandler('fw-ui:closed', function(id)
  if id == 'gestion' and open then
    open = false
    SendNUIMessage({ action = 'nui:server-gestion:visible', data = false })
  end
end)

RegisterNUICallback('nui:closeServerGestion', function(_, cb)
  setOpen(false)
  cb({})
end)

-- Réduire la fenêtre (G dans l'interface) : on rend la main au jeu sans fermer (placer des points).
RegisterNUICallback('nui:server-gestion:minimize', function(data, cb)
  if open then
    local minimized = type(data) == 'table' and data.minimize == true
    SetNuiFocus(not minimized, not minimized)
    SetNuiFocusKeepInput(minimized)
  end
  cb({})
end)

RegisterNUICallback('nui:gestion:myPosition', function(_, cb)
  local ped = PlayerPedId()
  local p = GetEntityCoords(ped)
  cb({ x = p.x, y = p.y, z = p.z, w = GetEntityHeading(ped) })
end)

-- Se téléporter sur un point de la configuration (vérification visuelle). Réservé aux staffs avec le noclip.
RegisterNUICallback('nui:gestion:teleport', function(p, cb)
  cb({})
  if not staffCan('tools.noclip') or type(p) ~= 'table' or type(p.x) ~= 'number' then return end
  local ped = PlayerPedId()
  RequestCollisionAtCoord(p.x, p.y, p.z)
  SetEntityCoords(ped, p.x, p.y, p.z, false, false, false, false)
  if type(p.w) == 'number' then SetEntityHeading(ped, p.w) end
end)
