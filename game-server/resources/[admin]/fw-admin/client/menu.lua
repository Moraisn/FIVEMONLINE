-- Menu staff (F10) au format VUI de Vision, structure reprise de Vision (staff/menu/_manager.lua, player.lua,
-- outils.lua, offlinePlayer.lua) et adaptée à notre base (pas de jobs, propriétés, jail tant que la prison n'existe pas).
-- Les données sont chargées AVANT l'ouverture d'un sous-menu (OnOpen ne doit pas attendre le réseau).
-- STATUT : écrit, non testé en jeu.

local vui = Staff.vui
local BANNER = 'administration'

local data = { players = {}, player = nil, details = nil, reports = {}, sanctions = {}, staff = {}, offline = {}, offlineChar = nil,
  inventory = {}, invOwner = nil, vehicles = {}, catalogue = {}, catalogueFilter = '' }

local main = vui:CreateMenu('Administration', BANNER, true)
local playersMenu = vui:CreateSubMenu(main, 'Joueurs', BANNER, true)
local playerMenu = vui:CreateSubMenu(playersMenu, 'Joueur', BANNER, true)
local sanctionsMenu = vui:CreateSubMenu(playerMenu, 'Sanctions', BANNER, true)
local inventoryMenu = vui:CreateSubMenu(playerMenu, 'Inventaire', BANNER, true)
local giveItemMenu = vui:CreateSubMenu(playerMenu, 'Donner un item', BANNER, true)
local vehiclesMenu = vui:CreateSubMenu(playerMenu, 'Véhicules', BANNER, true)
local propertiesMenu = vui:CreateSubMenu(playerMenu, 'Propriétés', BANNER, true)
local reportsMenu = vui:CreateSubMenu(main, 'Reports', BANNER, true)
local staffMenu = vui:CreateSubMenu(main, 'Staff en ligne', BANNER, true)
local offlineMenu = vui:CreateSubMenu(main, 'Joueurs hors ligne', BANNER, true)
local offlinePlayerMenu = vui:CreateSubMenu(offlineMenu, 'Personnage', BANNER, true)
local toolsMenu = vui:CreateSubMenu(main, 'Outils de modération', BANNER, true)
local worldMenu = vui:CreateSubMenu(main, 'Météo et heure', BANNER, true)

local staffMode = false

--- Exécute une action réseau hors du contexte d'appel de fw-vui (qui ne peut pas attendre).
local function async(fn)
  return function(...)
    local args = { ... }
    CreateThread(function() fn(table.unpack(args)) end)
  end
end

local function refreshPlayers() data.players = Staff.Call('staff.players') or {} end

local function openInventory(characterId, label)
  data.invOwner = { characterId = characterId, label = label }
  data.inventory = Staff.Call('staff.inventory', { characterId = characterId }) or {}
  inventoryMenu.open()
end

local function openGiveItem()
  if #data.catalogue == 0 then data.catalogue = Staff.Call('staff.itemCatalogue') or {} end
  data.catalogueFilter = ''
  giveItemMenu.open()
end

-- ── Accueil ─────────────────────────────────────────────────────────────────
main.OnOpen(function()
  local me = LocalPlayer.state['fw:staff']
  main.Title('Grade', me and me.name or '—', 'Joueurs', tostring(#GetActivePlayers()))
  main.Checkbox('Mode staff', 'Godmode + gamertags pendant la modération', false, staffMode, function(on)
    staffMode = on
    if Staff.Can('tools.godmode') then Staff.SetGodmode(on) end
    if Staff.Can('tools.gamertags') then Staff.SetGamertags(on) end
  end)
  if Staff.Can('reports.handle') then
    main.Button('Reports', "Demandes d'aide des joueurs", nil, 'chevron', false, async(function()
      data.reports = Staff.Call('staff.reports') or {}
      reportsMenu.open()
    end))
  end
  if Staff.Can('players.view') then
    main.Button('Joueurs', 'Liste des joueurs connectés', nil, 'chevron', false, async(function()
      refreshPlayers()
      playersMenu.open()
    end))
  end
  main.Button('Staff en ligne', nil, nil, 'chevron', false, async(function()
    data.staff = Staff.Call('staff.list') or {}
    staffMenu.open()
  end))
  if Staff.Can('players.offline') then
    main.Button('Joueurs hors ligne', 'Recherche par nom ou identifiant de personnage', nil, 'chevron', false, async(function()
      local q = Staff.Input('Nom, prénom ou identifiant', '', 40)
      if not q then return end
      data.offline = Staff.Call('staff.offline', { query = q }) or {}
      offlineMenu.open()
    end))
  end
  main.Button('Outils de modération', 'Noclip, godmode, blips, véhicules, annonces', nil, 'chevron', false, nil, toolsMenu)
  if Staff.Can('world.control') then main.Button('Météo et heure', nil, nil, 'chevron', false, nil, worldMenu) end
  if Staff.Can('gestion.view') then
    main.Button('Gestion du serveur', 'Ouvre la Gestion (touche G)', nil, nil, false, function()
      main.close()
      SetTimeout(200, function() ExecuteCommand('+fw_gestion') end)
    end)
  end
end)

-- ── Joueurs ─────────────────────────────────────────────────────────────────
playersMenu.OnOpen(function()
  playersMenu.SearchInput('Rechercher un joueur', false)
  playersMenu.Separator(nil)
  for _, p in ipairs(data.players) do
    local subtitle = p.character or 'Sans personnage'
    local right = p.staff and p.staff.name or nil
    playersMenu.Button(('[%d] %s'):format(p.src, p.name), subtitle, right, nil, false, async(function()
      data.player = p
      data.details = Staff.Call('staff.details', { target = p.src })
      playerMenu.open()
    end))
  end
end)

-- ── Fiche joueur ────────────────────────────────────────────────────────────
local BAN_DURATIONS = { '1 h', '24 h', '3 jours', '7 jours', '30 jours', 'Définitif' }
local BAN_HOURS = { 1, 24, 72, 168, 720, nil }
local frozen = {}

playerMenu.OnOpen(function()
  local p, d = data.player, data.details or {}
  if not p then return end
  playerMenu.Title(('[%d] %s'):format(p.src, p.name), p.character or '—', 'Ping', tostring(p.ping))
  playerMenu.Textbox(('Discord : %s · Compte #%s · Personnage #%s'):format(d.discord or '—', tostring(p.accountId), tostring(p.characterId or '—')), 'Identité')
  local t = { target = p.src }

  playerMenu.Separator('Inventaire et biens')
  if Staff.Can('items.give') and p.characterId then
    playerMenu.Button('Donner un item', 'Catalogue des items (Gestion → Items)', nil, 'chevron', false, async(openGiveItem))
  end
  if Staff.Can('players.inventory') and p.characterId then
    playerMenu.Button("Inventaire du joueur", 'Voir et retirer des objets', nil, 'chevron', false, async(function() openInventory(p.characterId, p.character) end))
    playerMenu.Button("Vider l'inventaire", 'Le contenu est conservé dans les logs', nil, nil, false, async(function()
      local ok = Staff.Input('Tapez OUI pour confirmer', '', 3)
      if ok and ok:upper() == 'OUI' and Staff.Call('staff.clearInventory', { characterId = p.characterId }) then Staff.Notify('VERT', 'Inventaire vidé.') end
    end))
  end
  if p.characterId then
    playerMenu.Button('Propriétés du joueur', 'Numéro de chaque propriété (utilisé par /descente)', nil, 'chevron', false, async(function()
      data.properties = Staff.Call('staff.propertiesOf', { characterId = p.characterId }) or {}
      data.propertiesOf = p.character or p.name
      propertiesMenu.open()
    end))
    playerMenu.Button('Véhicules du joueur', nil, nil, 'chevron', false, async(function()
      data.vehicles = Staff.Call('staff.vehiclesOf', { characterId = p.characterId }) or {}
      vehiclesMenu.open()
    end))
  end
  if Staff.Can('vehicles.give') and p.characterId then
    playerMenu.Button('Donner un véhicule', 'Véhicule possédé, rangé au garage', nil, nil, false, async(function()
      local model = Staff.Input('Modèle (ex. sultan)', '', 30)
      if model and Staff.Call('staff.giveVehicle', { characterId = p.characterId, model = model:lower() }) then Staff.Notify('VERT', 'Véhicule ajouté au garage du joueur.') end
    end))
  end
  if Staff.Can('money.give') and p.characterId then
    playerMenu.List('Argent', 'Créditer (positif) ou retirer (négatif)', false, { 'Banque', 'Liquide' }, 0, async(function(index)
      local raw = Staff.Input('Montant (ex. 5000 ou -5000)', '', 9)
      local amount = raw and math.tointeger(tonumber(raw))
      if not amount or amount == 0 then return end
      local account = index == 2 and 'cash' or 'bank'
      if Staff.Call('staff.money', { target = p.src, account = account, amount = amount, requestId = Staff.RequestId() }) then
        Staff.Notify('VERT', ('Ajustement de %d $ effectué.'):format(amount))
      end
    end))
  end

  playerMenu.Separator('Actions')
  if Staff.Can('players.message') then
    playerMenu.Button('Envoyer un message', nil, nil, nil, false, async(function()
      local text = Staff.Input('Message au joueur', '', 300)
      if text and Staff.Call('staff.message', { target = p.src, text = text }) then Staff.Notify('VERT', 'Message envoyé.') end
    end))
  end
  if Staff.Can('players.heal') then
    playerMenu.Button('Réanimer / soigner', nil, nil, nil, false, async(function()
      if Staff.Call('staff.heal', t) then Staff.Notify('VERT', 'Joueur soigné.') end
    end))
  end
  if Staff.Can('players.spectate') then
    playerMenu.Button(Staff.tools.spectating and 'Arrêter de regarder' or 'Regarder (spectate)', nil, nil, nil, false, async(function()
      Staff.Spectate(Staff.tools.spectating and nil or p.src)
    end))
  end
  if d.position then
    playerMenu.Button('Mettre un point GPS sur le joueur', nil, nil, nil, false, function()
      SetNewWaypoint(d.position.x, d.position.y)
      Staff.Notify('BLEU', 'Point GPS placé.')
    end)
  end
  if Staff.Can('players.teleport') then
    playerMenu.Button('Aller au joueur', nil, nil, nil, false, async(function() Staff.Call('staff.goto', t) end))
    playerMenu.Button('Ramener le joueur', nil, nil, nil, false, async(function() Staff.Call('staff.bring', t) end))
    playerMenu.Button('Renvoyer à sa position', 'Position avant le dernier « ramener »', nil, nil, false, async(function()
      if Staff.Call('staff.return', t) then Staff.Notify('VERT', 'Joueur renvoyé.') end
    end))
  end
  if Staff.Can('players.freeze') then
    playerMenu.Checkbox('Geler', nil, false, frozen[p.src] == true, async(function(checked)
      if Staff.Call('staff.freeze', { target = p.src, frozen = checked }) then frozen[p.src] = checked end
    end))
  end
  if Staff.Can('players.slay') then
    playerMenu.Button('Tuer', nil, nil, nil, false, async(function() Staff.Call('staff.slay', t) end))
  end
  if Staff.Can('players.jail') then
    playerMenu.Button('Mettre en prison', 'Durée en minutes, puis raison', nil, nil, false, async(function()
      local raw = Staff.Input('Durée (minutes)', '10', 3)
      local minutes = raw and math.tointeger(tonumber(raw))
      if not minutes or minutes < 1 then return end
      local reason = Staff.Input('Raison', '', 200)
      if reason and Staff.Call('staff.jail', { target = p.src, minutes = minutes, reason = reason }) then Staff.Notify('VERT', ('En prison pour %d min.'):format(minutes)) end
    end))
    playerMenu.Button('Libérer de prison', nil, nil, nil, false, async(function()
      if Staff.Call('staff.unjail', t) then Staff.Notify('VERT', 'Joueur libéré.') end
    end))
  end

  playerMenu.Separator('Sanctions')
  if Staff.Can('sanctions.warn') then
    playerMenu.Button('Avertir', nil, nil, nil, false, async(function()
      local reason = Staff.Input("Raison de l'avertissement", '', 200)
      if reason and Staff.Call('staff.warn', { target = p.src, reason = reason }) then Staff.Notify('VERT', 'Avertissement enregistré.') end
    end))
  end
  if Staff.Can('players.kick') then
    playerMenu.Button('Expulser', nil, nil, nil, false, async(function()
      local reason = Staff.Input("Raison de l'expulsion", '', 200)
      if reason then Staff.Call('staff.kick', { target = p.src, reason = reason }) end
    end))
  end
  if Staff.Can('sanctions.ban') then
    playerMenu.List('Bannir', 'Choisir la durée puis valider', false, BAN_DURATIONS, 1, async(function(index)
      local reason = Staff.Input('Raison du bannissement', '', 200)
      if not reason then return end
      if Staff.Call('staff.ban', { accountId = p.accountId, reason = reason, hours = BAN_HOURS[index] }) then Staff.Notify('VERT', 'Joueur banni.') end
    end))
  end
  playerMenu.Button('Historique des sanctions', nil, nil, 'chevron', false, async(function()
    data.sanctions = Staff.Call('staff.sanctions', { accountId = p.accountId }) or {}
    sanctionsMenu.open()
  end))
end)

local KIND = { warn = 'Avertissement', kick = 'Expulsion', ban = 'Bannissement', mute = 'Mute', economy_freeze = 'Gel économique' }
sanctionsMenu.OnOpen(function()
  if #data.sanctions == 0 then sanctionsMenu.Textbox('Aucune sanction.', 'Historique') return end
  for _, s in ipairs(data.sanctions) do
    local status = s.revoked_at and 'levée' or (s.expires_at and ("jusqu'au " .. tostring(s.expires_at)) or (s.kind == 'ban' and 'définitif' or ''))
    local canRevoke = s.kind == 'ban' and not s.revoked_at and Staff.Can('sanctions.unban')
    sanctionsMenu.Button(('%s #%d'):format(KIND[s.kind] or s.kind, s.id), s.reason, status, nil, not canRevoke, canRevoke and async(function()
      if Staff.Call('staff.unban', { sanctionId = s.id }) then Staff.Notify('VERT', 'Bannissement levé.') end
    end) or nil)
  end
end)

-- ── Inventaire d'un joueur (en ligne ou hors ligne) ─────────────────────────
inventoryMenu.OnOpen(function()
  local o = data.invOwner or {}
  inventoryMenu.Title('Inventaire', o.label or '—', 'Cases', tostring(#data.inventory))
  if #data.inventory == 0 then inventoryMenu.Textbox('Inventaire vide.', 'Inventaire') return end
  inventoryMenu.SearchInput('Rechercher un objet', false)
  for _, it in ipairs(data.inventory) do
    inventoryMenu.Button(('%s × %d'):format(it.label or it.name, it.count or 1), ('%s · case %d,%d'):format(it.type, it.position.x, it.position.y), nil, nil,
      not Staff.Can('players.inventory'), async(function()
        local raw = Staff.Input(('Quantité à retirer (max %d)'):format(it.count or 1), tostring(it.count or 1), 6)
        local n = raw and math.tointeger(tonumber(raw))
        if not n or n <= 0 then return end
        if Staff.Call('staff.removeItem', { characterId = o.characterId, category = it.type, at = { x = it.position.x, y = it.position.y }, count = n }) then
          Staff.Notify('VERT', 'Objet retiré.')
          data.inventory = Staff.Call('staff.inventory', { characterId = o.characterId }) or {}
          inventoryMenu.refresh()
        end
      end))
  end
end)

-- ── Donner un item ──────────────────────────────────────────────────────────
giveItemMenu.OnOpen(function()
  local p = data.player
  giveItemMenu.Button('Filtrer…', data.catalogueFilter ~= '' and ('Filtre : ' .. data.catalogueFilter) or 'Nom ou identifiant', nil, nil, false, async(function()
    data.catalogueFilter = (Staff.Input('Filtre', data.catalogueFilter, 30) or ''):lower()
    giveItemMenu.refresh()
  end))
  local shown = 0
  for _, it in ipairs(data.catalogue) do
    local f = data.catalogueFilter
    if f == '' or it.name:lower():find(f, 1, true) or it.label:lower():find(f, 1, true) then
      shown = shown + 1
      if shown > 150 then giveItemMenu.Textbox('Affinez le filtre (150 résultats max.).', 'Items') break end
      giveItemMenu.Button(it.label, it.name, it.type, nil, false, async(function()
        local raw = Staff.Input('Quantité', '1', 4)
        local n = raw and math.tointeger(tonumber(raw))
        if not n or n <= 0 or not p or not p.characterId then return end
        if Staff.Call('staff.giveItemTo', { characterId = p.characterId, item = it.name, count = n }) then Staff.Notify('VERT', ('%d × %s donné(s).'):format(n, it.label)) end
      end))
    end
  end
end)

-- ── Propriétés d'un joueur (numéro = identifiant de /descente) ─────────────────
propertiesMenu.OnOpen(function()
  if #data.properties == 0 then propertiesMenu.Textbox('Aucune propriété.', 'Propriétés') return end
  local canRaid = Staff.Can('tools.heistbypass')
  for _, pr in ipairs(data.properties) do
    local sub = ('%s · %s · surveillance %d/1000 (%s)'):format(pr.type, pr.owner == 'CREW' and 'du crew' or 'personnelle', pr.heat or 0, pr.heatLabel or '-')
    propertiesMenu.Button(('n° %d · %s'):format(pr.id, pr.label), sub, canRaid and 'Descente' or nil, nil, false, async(function()
      if pr.entrance and not canRaid then SetNewWaypoint(pr.entrance.x + 0.0, pr.entrance.y + 0.0) Staff.Notify('BLEU', 'GPS placé sur la propriété.') return end
      if not canRaid then return end
      local ok = Staff.Input(('Descente sur « %s » (n° %d) ? Tapez OUI'):format(pr.label, pr.id), '', 3)
      if not ok or ok:upper() ~= 'OUI' then return end
      local r = Staff.Call('staff.raid', { ownedId = pr.id })
      if r then
        local msg = r.status == 'started' and 'Descente lancée sur « %s » : les policiers arrivent.'
          or r.status == 'active' and 'Une descente est déjà en cours sur « %s ».'
          or 'Descente sur « %s » reportée : ni le propriétaire ni son crew ne sont connectés.'
        Staff.Notify('VERT', msg:format(r.label))
      end
    end))
  end
  if data.properties[1] and data.properties[1].entrance then
    propertiesMenu.Button('GPS vers la première propriété', nil, nil, nil, false, function()
      local e = data.properties[1].entrance
      SetNewWaypoint(e.x + 0.0, e.y + 0.0)
    end)
  end
end)

-- ── Véhicules d'un joueur ───────────────────────────────────────────────────
local STATUS = { stored = 'Au garage', out = 'Sorti', impounded = 'Fourrière', destroyed = 'Détruit' }
vehiclesMenu.OnOpen(function()
  if #data.vehicles == 0 then vehiclesMenu.Textbox('Aucun véhicule.', 'Véhicules') return end
  for _, v in ipairs(data.vehicles) do
    vehiclesMenu.Button(('%s · %s'):format(v.label or v.model, v.plate), v.owner == 'CREW' and 'Véhicule du crew' or 'Personnel', STATUS[v.status] or v.status, nil, true, nil)
  end
end)

-- ── Reports ─────────────────────────────────────────────────────────────────
reportsMenu.OnOpen(function()
  if #data.reports == 0 then reportsMenu.Textbox('Aucun report en attente.', 'Reports') return end
  for _, r in ipairs(data.reports) do
    local state = r.status == 'claimed' and 'Pris en charge' or 'Nouveau'
    reportsMenu.List(('#%d · %s'):format(r.id, state), r.message, false, { 'Prendre', 'Aller au joueur', 'Clôturer' }, 0, async(function(index)
      if index == 1 then
        if Staff.Call('staff.reportClaim', { id = r.id }) then Staff.Notify('VERT', ('Report #%d pris en charge.'):format(r.id)) end
      elseif index == 2 then
        if r.src then Staff.Call('staff.goto', { target = r.src }) end
      elseif Staff.Call('staff.reportClose', { id = r.id }) then
        Staff.Notify('VERT', ('Report #%d clôturé.'):format(r.id))
      end
      data.reports = Staff.Call('staff.reports') or {}
      reportsMenu.refresh()
    end))
  end
end)

-- ── Staff en ligne ──────────────────────────────────────────────────────────
staffMenu.OnOpen(function()
  if #data.staff == 0 then staffMenu.Textbox('Aucun staff connecté.', 'Staff') return end
  for _, s in ipairs(data.staff) do
    staffMenu.Button(('[%d] %s'):format(s.src, s.name), s.role, ('rang %d'):format(s.rank), nil, not Staff.Can('players.teleport'), async(function()
      Staff.Call('staff.goto', { target = s.src })
    end))
  end
end)

-- ── Hors ligne ──────────────────────────────────────────────────────────────
offlineMenu.OnOpen(function()
  if #data.offline == 0 then offlineMenu.Textbox('Aucun personnage trouvé.', 'Recherche') return end
  for _, c in ipairs(data.offline) do
    offlineMenu.Button(('#%d %s %s'):format(c.id, c.first_name, c.last_name), ('Compte #%d'):format(c.account_id), c.last_seen and tostring(c.last_seen):sub(1, 16) or nil, 'chevron', false, async(function()
      data.offlineChar = c
      offlinePlayerMenu.open()
    end))
  end
end)

offlinePlayerMenu.OnOpen(function()
  local c = data.offlineChar
  if not c then return end
  local label = ('%s %s'):format(c.first_name, c.last_name)
  offlinePlayerMenu.Title(label, ('Personnage #%d'):format(c.id), 'Compte', tostring(c.account_id))
  if Staff.Can('players.inventory') then
    offlinePlayerMenu.Button('Inventaire du personnage', nil, nil, 'chevron', false, async(function() openInventory(c.id, label) end))
  end
  offlinePlayerMenu.Button('Propriétés du personnage', 'Numéro de chaque propriété (utilisé par /descente)', nil, 'chevron', false, async(function()
    data.properties = Staff.Call('staff.propertiesOf', { characterId = c.id }) or {}
    data.propertiesOf = label
    propertiesMenu.open()
  end))
  offlinePlayerMenu.Button('Véhicules du personnage', nil, nil, 'chevron', false, async(function()
    data.vehicles = Staff.Call('staff.vehiclesOf', { characterId = c.id }) or {}
    vehiclesMenu.open()
  end))
  if Staff.Can('sanctions.ban') then
    offlinePlayerMenu.List('Bannir le compte', nil, false, BAN_DURATIONS, 1, async(function(index)
      local reason = Staff.Input('Raison du bannissement', '', 200)
      if reason and Staff.Call('staff.ban', { accountId = c.account_id, reason = reason, hours = BAN_HOURS[index] }) then Staff.Notify('VERT', 'Compte banni.') end
    end))
  end
  offlinePlayerMenu.Button('Historique des sanctions', nil, nil, 'chevron', false, async(function()
    data.sanctions = Staff.Call('staff.sanctions', { accountId = c.account_id }) or {}
    sanctionsMenu.open()
  end))
end)

-- ── Outils de modération ────────────────────────────────────────────────────
toolsMenu.OnOpen(function()
  if Staff.Can('announce') then
    toolsMenu.Button('Annonce serveur', 'Message à tout le serveur', nil, nil, false, async(function()
      local msg = Staff.Input('Annonce (3 à 300 caractères)', '', 300)
      if msg and Staff.Call('staff.announce', { message = msg }) then Staff.Notify('VERT', 'Annonce envoyée.') end
    end))
  end
  toolsMenu.Separator('Personnage')
  toolsMenu.Checkbox('Noclip', 'F3 · Z/S, Espace/Ctrl, Maj : rapide, molette : vitesse', not Staff.Can('tools.noclip'), Staff.tools.noclip, function(on) Staff.SetNoclip(on) end)
  toolsMenu.Checkbox('Godmode', nil, not Staff.Can('tools.godmode'), Staff.tools.godmode, function(on) Staff.SetGodmode(on) end)
  toolsMenu.Checkbox('Invisible', nil, not Staff.Can('tools.invisible'), Staff.tools.invisible, function(on) Staff.SetInvisible(on) end)
  toolsMenu.Checkbox('Gamertags', 'Identifiant et nom au-dessus des joueurs', not Staff.Can('tools.gamertags'), Staff.tools.gamertags, function(on) Staff.SetGamertags(on) end)
  toolsMenu.Checkbox('Blips des joueurs', 'Tous les joueurs sur la carte', not Staff.Can('tools.blips'), Staff.tools.blips, function(on) Staff.SetBlips(on) end)
  toolsMenu.Button('Téléporter au point de la carte', nil, nil, nil, not Staff.Can('players.teleport'), async(Staff.TeleportToMarker))
  toolsMenu.Button('Copier mes coordonnées', 'Affichées dans la console F8', nil, nil, false, Staff.CopyCoords)
  toolsMenu.Button('Regarder un joueur au hasard', nil, nil, nil, not Staff.Can('players.spectate'), async(function()
    refreshPlayers()
    local me = GetPlayerServerId(PlayerId())
    local pool = {}
    for _, p in ipairs(data.players) do if p.src ~= me then pool[#pool + 1] = p.src end end
    if #pool == 0 then return Staff.Notify('ROUGE', 'Aucun autre joueur.') end
    Staff.Spectate(pool[math.random(1, #pool)])
  end))
  toolsMenu.Separator('Véhicules')
  toolsMenu.Button('Faire apparaître un véhicule', '/car <modèle>', nil, nil, not Staff.Can('vehicles.spawn'), async(function()
    local model = Staff.Input('Modèle (ex. sultan)', '', 30)
    if model then Staff.Call('staff.car', { model = model:lower() }) end
  end))
  toolsMenu.Button('Réparer mon véhicule', '/repair', nil, nil, not Staff.Can('vehicles.spawn'), async(function() Staff.Call('staff.repair') end))
  toolsMenu.Button('Supprimer le véhicule / autour (5 m)', '/dv [rayon]', nil, nil, not Staff.Can('vehicles.delete'), async(function()
    local r = Staff.Call('staff.dv', { radius = 5 })
    if r then Staff.Notify('VERT', ('%d véhicule(s) supprimé(s).'):format(r.deleted or 0)) end
  end))
  toolsMenu.Separator('Aide')
  toolsMenu.Button('Liste des commandes staff', '/staffhelp', nil, nil, false, function() ExecuteCommand('staffhelp') end)
end)

-- ── Monde ───────────────────────────────────────────────────────────────────
local WEATHERS = { 'EXTRASUNNY', 'CLEAR', 'CLOUDS', 'OVERCAST', 'SMOG', 'FOGGY', 'RAIN', 'THUNDER', 'CLEARING', 'SNOW', 'BLIZZARD', 'SNOWLIGHT', 'XMAS', 'HALLOWEEN' }
worldMenu.OnOpen(function()
  local w = GlobalState['fw:cfg:world'] or {}
  local current = 0
  for i, name in ipairs(WEATHERS) do if name == w.weather then current = i - 1 end end
  worldMenu.List('Météo', 'Valider pour appliquer à tous', false, WEATHERS, current, async(function(index)
    Staff.Call('staff.weather', { weather = WEATHERS[index] })
  end))
  worldMenu.Button("Régler l'heure", ('Actuelle : %02d:%02d'):format(GetClockHours(), GetClockMinutes()), nil, nil, false, async(function()
    local raw = Staff.Input('Heure (HH:MM)', ('%02d:%02d'):format(GetClockHours(), GetClockMinutes()), 5)
    local h, m = (raw or ''):match('^(%d+):?(%d*)$')
    h, m = tonumber(h), tonumber(m ~= '' and m or 0)
    if h and m and h <= 23 and m <= 59 then Staff.Call('staff.time', { hour = h, minute = m }) end
  end))
  worldMenu.Checkbox('Figer l’heure', nil, false, w.freezeTime == true, async(function() Staff.Call('staff.worldToggle', { field = 'freezeTime' }) end))
  worldMenu.Checkbox('Black-out', nil, false, w.blackout == true, async(function() Staff.Call('staff.worldToggle', { field = 'blackout' }) end))
end)

-- ── Ouverture et notifications staff ────────────────────────────────────────
RegisterCommand('+fw_staff_menu', function()
  if not Staff.Can('menu') then return end
  if vui:getCurrentMenu() then return end
  main.open()
end, false)
RegisterCommand('-fw_staff_menu', function() end, false)
RegisterKeyMapping('+fw_staff_menu', 'Menu staff', 'keyboard', 'F10')

-- Nouveau report (émis uniquement vers les joueurs ayant reports.handle, côté serveur).
RegisterNetEvent('fw:staff:report', function(r)
  if type(r) ~= 'table' then return end
  Staff.ui:Notify({ type = 'ADMIN_NEW_REPORT', id = r.id, name = ('[%d] %s'):format(tonumber(r.src) or 0, tostring(r.name)), subject = tostring(r.message), duration = 12 })
end)

-- Report joueur : /report <message> (ouvert à tous ; un seul report ouvert à la fois, vérifié serveur).
RegisterCommand('report', function(_, args)
  local message = table.concat(args, ' ')
  if #message < 5 then return Staff.Notify('ROUGE', 'Utilisation : /report <message (5 caractères min.)>') end
  CreateThread(function()
    if Staff.Call('report.create', { message = message }) then Staff.Notify('VERT', 'Report envoyé au staff.') end
  end)
end, false)
