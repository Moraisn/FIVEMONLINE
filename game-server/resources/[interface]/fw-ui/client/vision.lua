-- Relais des écrans importés de Vision (D-114) : créateur de personnage et sélection de personnage.
-- Ces écrans appellent des callbacks NUI aux noms d'origine (nui:char-creator:*, CreationPersonnage*…).
-- fw-ui ne contient aucune logique : chaque appel est relayé en événement LOCAL `fw-ui:vision`
-- (nom, données, réponse) et traité par la ressource concernée (fw-character). Sans réponse sous 3 s,
-- l'interface reçoit { ok = false } (une requête NUI ne doit jamais rester ouverte : le CEF limite
-- le nombre de requêtes simultanées). STATUT : écrit, non testé en jeu.

local CALLBACKS = {
  -- Créateur
  'nui:char-creator:ready', 'nui:char-creator:close', 'nui:char-creator:identity', 'nui:char-creator:character',
  'nui:char-creator:visage', 'nui:char-creator:apparence', 'nui:char-creator:vetements', 'nui:char-creator:ped',
  'nui:char-creator:spawnpoint', 'nui:char-creator:back-to-outfit', 'nui:char-creator:select-ped',
  'nui:char-creator:confirm-ped', 'nui:char-creator:cancel-ped', 'nui:char-creator:tattoo:confirm',
  'nui:char-creator:tattoo:cancel', 'nui:char-creator:update-all', 'nui:char-creator:reset-skin',
  'nui:char-creator:apply-imported-skin',
  'vision:v3:creator-stage', 'vision:v3:recover-characters', 'vision:v3:random-player-appearance',
  'CreationPersonnage', 'CreationPersonnageSetCamera', 'CreationPersonnageMouseMove',
  'CreationPersonnageClickBouton', 'CreationPersonnageBackToMain', 'CreationPersonnageClickHabit',
  -- Menu Échap (client/escape.lua)
  'nui:escape-menu:close', 'nui:escape-menu:open-map', 'nui:escape-menu:open-options', 'nui:escape-menu:send-report',
  'nui:escape-menu:background',
  -- Sélection de personnage
  'multicharacter:PlayerHovered', 'multicharacter:PlayerSelected', 'multicharacter:createNewPersonnage',
  'nui:store:multicharEscape', 'nui:mugshot:resolve',
  -- Composants partagés (menuBuilder) : sans usage ici, réponse neutre
  'buyItem', 'spawnItemDecoration',
}

local REPLY_TIMEOUT_MS = 3000

for _, name in ipairs(CALLBACKS) do
  RegisterNUICallback(name, function(data, cb)
    local answered = false
    local function reply(value)
      if answered then return end
      answered = true
      cb(type(value) == 'table' and value or {})
    end
    TriggerEvent('fw-ui:vision', name, data, reply)
    SetTimeout(REPLY_TIMEOUT_MS, function() reply({ ok = false, error = 'Aucune réponse du jeu.' }) end)
  end)
end
