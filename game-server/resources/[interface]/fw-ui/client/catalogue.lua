-- Catalogue boutique (écran NewGrandMenu repris de Vision) partagé par les ressources de magasin (fw-clothing…).
-- Une ressource ouvre le catalogue avec exports['fw-ui']:Catalogue(true, data) en choisissant un `eventName` fw*.
-- Les callbacks de l'écran (nui:newgrandcatalogue:<eventName>:<action>) sont relayés en événement LOCAL
-- `fw-ui:catalogue` (eventName, action, données). fw-ui ne décide de rien. STATUT : écrit, non testé en jeu.

local EVENT_NAMES = { 'fwClotheShop', 'fwClotheItems', 'fwClotheVars', 'cardealer' }
local ACTIONS = { 'enter', 'selectBuy', 'backspace', 'close', 'selectGridType', 'selectGridType2', 'selectCategory', 'selectHeadCategory',
  'mouseEvents', 'mouseWheel', 'focus', 'unfocus', 'search', 'selectFavorite', 'selectCamera', 'tryVehicle' }
local openOwner = nil

local function setCatalogue(visible, data)
  SendNUIMessage({ action = 'nui:newgrandmenu:visible', data = visible })
  if data then SendNUIMessage({ action = 'nui:newgrandmenu:setData', data = data }) end
  if visible then
    openOwner = GetInvokingResource() or 'fw-ui'
    FWUI.Open('catalogue', { cursor = true })
  elseif openOwner then
    openOwner = nil
    FWUI.Close('catalogue')
  end
end

exports('Catalogue', setCatalogue)
exports('CatalogueUpdate', function(data) SendNUIMessage({ action = 'nui:newgrandmenu:setData', data = data }) end)
--- Notification dans le catalogue (type : 'vert' | 'rouge', message, texte secondaire).
exports('CatalogueNotify', function(kind, message, second)
  SendNUIMessage({ action = 'nui:newgrandmenu:notify', data = { type = kind, message = message, secondText = second or '' } })
end)

for _, ev in ipairs(EVENT_NAMES) do
  for _, action in ipairs(ACTIONS) do
    RegisterNUICallback(('nui:newgrandcatalogue:%s:%s'):format(ev, action), function(data, cb)
      cb({ ok = true })
      TriggerEvent('fw-ui:catalogue', ev, action, data)
    end)
  end
end

-- Échap (pile de focus) : prévenir la ressource propriétaire.
AddEventHandler('fw-ui:closed', function(id)
  if id ~= 'catalogue' or not openOwner then return end
  openOwner = nil
  SendNUIMessage({ action = 'nui:newgrandmenu:visible', data = false })
  TriggerEvent('fw-ui:catalogue', '*', 'close', nil)
end)
