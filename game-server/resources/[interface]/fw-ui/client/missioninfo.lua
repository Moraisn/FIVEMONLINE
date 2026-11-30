-- Missions illégales (D-123) : notifications « personnage » de Vision (preset ILLEGAL : portrait, nom, étiquette,
-- message) et panneau d'information en bas à droite (étapes, objectif, temps restant), réduit / affiché avec I.
-- Exports : IllegalNotify(opts), MissionInfo(data | nil). Les données viennent des ressources de jeu (état serveur).
-- STATUT : écrit, non testé en jeu.

local COLORS = { rouge = true, noir = true, vert = true, jaune = true }
local loaded = {}

--- Portrait : texture du jeu (CHAR_*) affichée par le protocole nui-img, ou URL / chemin CDN tel quel.
local function portraitUrl(p)
  if type(p) ~= 'string' or p == '' then p = 'CHAR_MP_FM_CONTACT' end
  if p:match('^CHAR_[%w_]+$') then
    if not loaded[p] then
      RequestStreamedTextureDict(p, false)
      local deadline = GetGameTimer() + 1500
      while not HasStreamedTextureDictLoaded(p) and GetGameTimer() < deadline do Wait(0) end
      loaded[p] = true
    end
    return ('https://nui-img/%s/%s'):format(p, p)
  end
  return p
end

--- opts : { name, label, labelColor, portrait, message, color = 'noir'|'rouge'|'vert'|'jaune', duration }
local function illegalNotify(o)
  if type(o) ~= 'table' then return end
  CreateThread(function()
    SendNUIMessage({ action = 'nui:hud:create-notifications', data = {
      type = 'ILLEGAL', name = tostring(o.name or 'Contact'), label = tostring(o.label or 'Mission'), labelColor = o.labelColor or '#7a7a7a',
      logo = portraitUrl(o.portrait), mainMessage = tostring(o.message or ''), mainColor = COLORS[o.color] and o.color or 'noir',
      duration = tonumber(o.duration) or 8,
    } })
  end)
end
exports('IllegalNotify', illegalNotify)

local active = false
exports('MissionInfo', function(data)
  active = type(data) == 'table'
  SendNUIMessage({ action = 'fw:missioninfo:data', data = active and data or false })
end)

RegisterCommand('fw_missioninfo', function()
  if active then SendNUIMessage({ action = 'fw:missioninfo:collapse', data = nil }) end
end, false)
RegisterKeyMapping('fw_missioninfo', 'Mission : réduire / afficher les informations', 'keyboard', 'I')

-- Notifications serveur des activités illégales (fw:notify robbery.* / heist.*), relayées par main.lua.
local SERVER_TEXT = {
  ['robbery.aborted'] = function() return 'Complice', 'CHAR_LESTER', 'Braquage', '#c0392b', 'Vous avez quitté les lieux : braquage abandonné.', 'rouge' end,
  ['heist.prep'] = function(n) return 'Le cerveau', 'CHAR_LESTER', n.label or 'Braquage', '#c0392b',
    (tonumber(n.left) or 0) > 0 and ('Préparation terminée. Encore %d avant la finale.'):format(tonumber(n.left)) or 'Toutes les préparations sont faites : la finale est prête au tableau.', 'vert' end,
  ['heist.scoped'] = function(n) return 'Le cerveau', 'CHAR_LESTER', n.label or 'Braquage', '#c0392b',
    ('Repérage terminé. La cible principale : %s, environ %s $. Choisis ton approche au tableau.'):format(n.target or '?', math.floor(tonumber(n.value) or 0)), 'jaune' end,
  ['police.raid'] = function(n) return 'Indic', 'CHAR_BLOCKED', 'Descente', '#c0392b',
    ('Les flics ont fait une descente à « %s ». Saisi : %s.'):format(n.label or '?', n.seized or 'rien'), 'rouge' end,
  ['heist.done'] = function(n) return 'Le cerveau', 'CHAR_LESTER', n.label or 'Braquage', '#c0392b', 'Le coup est réussi. Faites-vous oublier quelque temps.', 'vert' end,
}
AddEventHandler('fw-ui:illegalNotify', function(n)
  local f = SERVER_TEXT[n.key]
  if not f then return end
  local name, portrait, label, labelColor, message, color = f(n)
  illegalNotify({ name = name, portrait = portrait, label = label, labelColor = labelColor, message = message, color = color, duration = 8 })
end)

-- Fin de gros braquage : écran de résultats (cible, butin, frais, élite, parts), envoyé par fw-core (services/heists.ts).
RegisterNetEvent('fw:heist:summary', function(s)
  if type(s) == 'table' then SendNUIMessage({ action = 'fw:heist:summary', data = s }) end
end)
