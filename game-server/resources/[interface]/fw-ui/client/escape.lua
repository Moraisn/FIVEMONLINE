-- Menu Échap (écran repris de Vision, D-114/D-117) : remplace le menu pause natif une fois le personnage chargé.
-- Carte et paramètres ouvrent les menus natifs correspondants. Report → RPC report.create (fw-core).
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local open = false
local grace = 0

local function setOpen(state)
  if open == state then return end
  open = state
  FWUI.escapeOpen = state -- lu par la boucle du HUD (main.lua)
  if state then
    TriggerScreenblurFadeIn(400)
    FWUI.Open('escape', { cursor = true })
  else
    TriggerScreenblurFadeOut(300)
    FWUI.Close('escape')
    grace = GetGameTimer() + 350 -- la même pression d'Échap ne doit pas rouvrir le menu
  end
  SendNUIMessage({ action = 'nui:escape-menu:visible', data = state })
end

-- Le menu pause natif est remplacé : on bloque ses touches tant qu'un personnage est chargé.
CreateThread(function()
  while true do
    if LocalPlayer.state['fw:char'] ~= nil and not IsPauseMenuActive() then
      DisableControlAction(0, 199, true) -- P
      DisableControlAction(0, 200, true) -- Échap
      Wait(0)
    else
      Wait(250)
    end
  end
end)

RegisterCommand('+fw_escape_menu', function()
  if open or GetGameTimer() < grace then return end
  if LocalPlayer.state['fw:char'] == nil or IsPauseMenuActive() or FWUI.HasFocus() then return end
  setOpen(true)
end, false)
RegisterCommand('-fw_escape_menu', function() end, false)
RegisterKeyMapping('+fw_escape_menu', 'Menu Échap', 'keyboard', 'ESCAPE')

-- Fermeture par la pile de focus (Échap géré par l'interface).
AddEventHandler('fw-ui:closed', function(id)
  if id == 'escape' and open then setOpen(false) end
end)

local handlers = {
  ['nui:escape-menu:close'] = function() setOpen(false) return {} end,
  ['nui:escape-menu:open-map'] = function()
    setOpen(false)
    ActivateFrontendMenu(`FE_MENU_VERSION_MP_PAUSE`, false, -1)
    return {}
  end,
  ['nui:escape-menu:open-options'] = function()
    setOpen(false)
    ActivateFrontendMenu(`FE_MENU_VERSION_LANDING_MENU`, false, -1)
    return {}
  end,
  ['nui:escape-menu:send-report'] = function(d)
    local message = type(d) == 'table' and type(d.report) == 'string' and d.report or ''
    local res = core:Rpc('report.create', { message = message:sub(1, 500) })
    if res.ok then
      SendNUIMessage({ action = 'nui:hud:create-notifications', data = { type = 'VERT', content = 'Report envoyé au staff.', duration = 5 } })
    else
      local msg = res.data == 'REPORT_ALREADY_OPEN' and 'Vous avez déjà un report en cours.' or "Le report n'a pas pu être envoyé."
      SendNUIMessage({ action = 'nui:hud:create-notifications', data = { type = 'ROUGE', content = msg, duration = 5 } })
    end
    return { ok = res.ok }
  end,
  ['nui:escape-menu:background'] = function() return {} end,
}

AddEventHandler('fw-ui:vision', function(name, data, reply)
  local h = handlers[name]
  if not h then return end
  CreateThread(function() reply(h(data)) end)
end)

AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() and open then TriggerScreenblurFadeOut(0) end
end)
