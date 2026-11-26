-- Magasins de vêtements (repris de Vision : catalogue NewGrandMenu, images greenscreener du CDN).
-- Essayage local sur le ped ; l'achat est décidé par fw-core (clothes.buy : position, prix, paiement, item créé).
-- À la fermeture, l'apparence SERVEUR est réappliquée : un vêtement acheté se porte depuis l'inventaire.
-- Lieux et prix : GlobalState `fw:cfg:clothes` (Gestion → Vêtements). STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local ui = exports['fw-ui']

local cfg = { shops = {} }
local blips = {}
local state = nil -- { base = apparence serveur, category, drawable, sex, cam }

-- Catégories (mêmes identifiants que packages/domain/src/inventory/clothing.ts).
local CATS = {
  { id = 'torso2', label = 'Hauts', kind = 'component', slot = 11, image = 'torso2', price = 'priceTorso2', cam = 'torso' },
  { id = 'undershirt', label = 'Sous-hauts', kind = 'component', slot = 8, image = 'undershirt', price = 'priceUndershirt', cam = 'torso' },
  { id = 'torso', label = 'Bras', kind = 'component', slot = 3, image = 'torso', price = 'priceTorso', cam = 'torso' },
  { id = 'pants', label = 'Bas', kind = 'component', slot = 4, image = 'leg', price = 'pricePants', cam = 'legs' },
  { id = 'shoes', label = 'Chaussures', kind = 'component', slot = 6, image = 'shoes', price = 'priceShoes', cam = 'feet' },
  { id = 'bag', label = 'Sacs', kind = 'component', slot = 5, image = 'bag', price = 'priceBag', cam = 'torso' },
  { id = 'accessory', label = 'Cou', kind = 'component', slot = 7, image = 'accessory', price = 'priceAccessory', cam = 'torso' },
  { id = 'mask', label = 'Masques', kind = 'component', slot = 1, image = 'mask', price = 'priceMask', cam = 'head' },
  { id = 'hat', label = 'Chapeaux', kind = 'prop', slot = 0, image = 'hat', price = 'priceHat', cam = 'head' },
  { id = 'glasses', label = 'Lunettes', kind = 'prop', slot = 1, image = 'glasses', price = 'priceGlasses', cam = 'head' },
}
local BY_ID = {}
for i, c in ipairs(CATS) do c.index = i - 1; BY_ID[c.id] = c end

local ERRORS = {
  NOT_AT_SHOP = 'Vous devez être dans un magasin.', INSUFFICIENT_FUNDS = 'Pas assez d’argent liquide.', TOO_HEAVY = 'Inventaire trop lourd.',
  RATE_LIMITED = 'Doucement…', CONFLICT_RETRY = 'Réessayez.', INVALID_CATEGORY = 'Catégorie inconnue.',
}

local function requestId()
  return ('%x%x%x'):format(GetGameTimer(), math.random(0, 0xFFFFFF), GetPlayerServerId(PlayerId()))
end

local function price(c) return tonumber(cfg[c.price]) or 0 end

-- ── Caméra ───────────────────────────────────────────────────────────────────
local CAM = { head = { 0.75, 0.65 }, torso = { 1.6, 0.25 }, legs = { 1.7, -0.45 }, feet = { 1.3, -0.85 }, full = { 2.6, 0.0 } }

local function setCam(kind)
  if not state then return end
  local ped = PlayerPedId()
  local d = CAM[kind] or CAM.full
  local pos = GetOffsetFromEntityInWorldCoords(ped, 0.0, d[1], d[2])
  local target = GetOffsetFromEntityInWorldCoords(ped, 0.0, 0.0, d[2])
  if not state.cam then
    state.cam = CreateCam('DEFAULT_SCRIPTED_CAMERA', true)
    RenderScriptCams(true, true, 400, true, true)
  end
  SetCamCoord(state.cam, pos.x, pos.y, pos.z)
  PointCamAtCoord(state.cam, target.x, target.y, target.z)
end

-- ── Données du catalogue ─────────────────────────────────────────────────────
local function style(gridType, title)
  return { menuStyle = 'custom', backgroundType = 1, bannerType = 1, gridType = gridType, buyType = gridType == 2 and 0 or 2,
    buyTextType = false, buyText = 'Acheter', title = title,
    lineColor = 'linear-gradient(to right, rgba(139, 106, 34, .6) 0%, rgba(234, 215, 148, .6) 56%, rgba(219, 200, 147, 0) 100%)' }
end

local function base(eventName, gridType, title, items)
  return { style = style(gridType, title), eventName = eventName, showStats = { show = false, default = false }, showFavorites = false, mouseEvents = false,
    nameContainer = { show = false }, headCategory = { show = false, items = {} }, category = { show = false, items = {} },
    cameras = { show = false, items = {} }, color = { show = false }, bincoSex = state.sex, items = items }
end

-- Vignettes de l'accueil du magasin (images Binco de Vision disponibles : torso2, leg, shoes, hat, glasses, bag, cou).
local ROOT_IMAGE = { torso2 = 'torso2', undershirt = 'torso2', torso = 'torso2', pants = 'leg', shoes = 'shoes', bag = 'bag', accessory = 'cou', mask = 'hat', hat = 'hat', glasses = 'glasses' }

local function rootData()
  local sex = state.sex
  local items = {}
  for _, c in ipairs(CATS) do
    items[#items + 1] = { label = c.label:upper(), model = c.id, image = ('assets/catalogues/binco/%s/%s.webp'):format(sex == 'male' and 'Homme' or 'Femme', ROOT_IMAGE[c.id] or 'torso2'),
      style = c.id == 'torso2' and 'big' or 'normal', price = price(c) }
  end
  items[#items + 1] = { label = 'ENREGISTRER MA TENUE', model = 'outfit', image = 'assets/catalogues/binco/catalogue.png', style = 'normal', price = tonumber(cfg.priceOutfit) or 0 }
  return base('fwClotheShop', 2, 'Vêtements', items)
end

local function imagePath(c, drawable, texture)
  local folder = c.kind == 'component' and 'clothing' or 'props'
  local suffix = (texture and texture > 0) and ('_%d'):format(texture) or ''
  return ('outfits_greenscreener/%s/%s/%s/%d%s.webp'):format(state.sex, folder, c.image, drawable, suffix)
end

local function count(c)
  local ped = PlayerPedId()
  if c.kind == 'component' then return GetNumberOfPedDrawableVariations(ped, c.slot) end
  return GetNumberOfPedPropDrawableVariations(ped, c.slot)
end

local function textures(c, drawable)
  local ped = PlayerPedId()
  if c.kind == 'component' then return GetNumberOfPedTextureVariations(ped, c.slot, drawable) end
  return GetNumberOfPedPropTextureVariations(ped, c.slot, drawable)
end

local function categoryTabs(c)
  local tabs = {}
  for _, x in ipairs(CATS) do tabs[#tabs + 1] = { id = x.id, label = x.label, image = '' } end
  return { show = true, defaultIndex = c.index, items = tabs }
end

local function itemsData(c)
  local items = {}
  local p = price(c)
  if c.kind == 'prop' then
    items[#items + 1] = { label = 'Aucun', model = -1, image = 'aucun.png', price = 0, catalogueFallback = { number = '—' } }
  end
  for i = 0, math.min(count(c), 1024) - 1 do
    items[#items + 1] = { label = ('%s n°%d'):format(c.label, i), model = i, image = imagePath(c, i, 0), price = p, catalogueFallback = { number = i } }
  end
  local d = base('fwClotheItems', 1, c.label, items)
  d.category = categoryTabs(c)
  return d
end

local function varsData(c, drawable)
  local items = {}
  for z = 0, math.max(textures(c, drawable), 1) - 1 do
    items[#items + 1] = { label = ('Variation %d'):format(z + 1), model = z, image = imagePath(c, drawable, z), price = price(c), catalogueFallback = { number = z + 1 } }
  end
  return base('fwClotheVars', 1, ('%s n°%d'):format(c.label, drawable), items)
end

-- ── Essayage local ───────────────────────────────────────────────────────────
local function preview(c, drawable, texture)
  local ped = PlayerPedId()
  if c.kind == 'component' then SetPedComponentVariation(ped, c.slot, drawable, texture, 0)
  elseif drawable < 0 then ClearPedProp(ped, c.slot)
  else SetPedPropIndex(ped, c.slot, drawable, texture, true) end
end

local function restore()
  if state and state.base then core:ApplyAppearanceToPed(PlayerPedId(), state.base) end
end

-- ── Ouverture / fermeture ────────────────────────────────────────────────────
local function close()
  if not state then return end
  local s = state
  state = nil
  ui:Catalogue(false)
  if s.cam then RenderScriptCams(false, true, 400, true, true); DestroyCam(s.cam, false) end
  FreezeEntityPosition(PlayerPedId(), false)
  -- Réapplique l'apparence serveur (achats non portés, essais annulés).
  CreateThread(function()
    local r = core:Rpc('clothes.current', {})
    if r.ok then core:ApplyAppearanceToPed(PlayerPedId(), r.data) elseif s.base then core:ApplyAppearanceToPed(PlayerPedId(), s.base) end
  end)
end

local function open()
  if state then return end
  local r = core:Rpc('clothes.current', {})
  if not r.ok then return end
  state = { base = r.data, sex = r.data.model == 'f' and 'female' or 'male' }
  FreezeEntityPosition(PlayerPedId(), true)
  setCam('full')
  ui:Catalogue(true, rootData())
end

local function buy(c, drawable, texture)
  CreateThread(function()
    local r = core:Rpc('clothes.buy', { category = c.id, drawable = drawable, texture = texture, requestId = requestId() })
    if r.ok then
      ui:CatalogueNotify('vert', 'Article ajouté à l’inventaire (Vêtements)', ('-%d $'):format(tonumber(r.data.price) or 0))
    else
      ui:CatalogueNotify('rouge', ERRORS[r.data] or ('Achat impossible (%s)'):format(tostring(r.data)), '')
    end
  end)
end

local function buyOutfit()
  CreateThread(function()
    AddTextEntry('FW_OUTFIT_NAME', 'Nom de la tenue')
    DisplayOnscreenKeyboard(1, 'FW_OUTFIT_NAME', '', 'Ma tenue', '', '', '', 40)
    while UpdateOnscreenKeyboard() == 0 do Wait(0) end
    if UpdateOnscreenKeyboard() ~= 1 then return end
    -- La tenue enregistrée est celle portée (serveur) : on retire d'abord les essais.
    restore()
    local r = core:Rpc('clothes.outfit', { name = (GetOnscreenKeyboardResult() or ''):sub(1, 40), requestId = requestId() })
    if r.ok then ui:CatalogueNotify('vert', 'Tenue ajoutée à l’inventaire', ('-%d $'):format(tonumber(r.data.price) or 0))
    else ui:CatalogueNotify('rouge', ERRORS[r.data] or ('Impossible (%s)'):format(tostring(r.data)), '') end
  end)
end

AddEventHandler('fw-ui:catalogue', function(ev, action, data)
  if not state then return end
  if action == 'close' then return close() end

  if ev == 'fwClotheShop' then
    if action == 'backspace' then return close() end
    if action == 'selectGridType2' or action == 'enter' or action == 'selectBuy' then
      if data == 'outfit' then return buyOutfit() end
      local c = BY_ID[tostring(data)]
      if not c then return end
      state.category, state.drawable = c, nil
      setCam(c.cam)
      ui:CatalogueUpdate(itemsData(c))
    end
  elseif ev == 'fwClotheItems' then
    local c = state.category
    if not c then return end
    if action == 'backspace' then restore(); setCam('full'); return ui:CatalogueUpdate(rootData()) end
    if action == 'selectCategory' then
      local nc = BY_ID[tostring(data)]
      if not nc then return end
      restore()
      state.category = nc
      setCam(nc.cam)
      return ui:CatalogueUpdate(itemsData(nc))
    end
    local drawable = math.floor(tonumber(data) or -2)
    if drawable < -1 then return end
    if action == 'selectGridType' then return preview(c, drawable, 0) end
    if action == 'enter' or action == 'selectBuy' then
      if drawable >= 0 and textures(c, drawable) > 1 then
        state.drawable = drawable
        return ui:CatalogueUpdate(varsData(c, drawable))
      end
      return buy(c, drawable, 0)
    end
  elseif ev == 'fwClotheVars' then
    local c, drawable = state.category, state.drawable
    if not c or not drawable then return end
    if action == 'backspace' then return ui:CatalogueUpdate(itemsData(c)) end
    local texture = math.floor(tonumber(data) or -1)
    if texture < 0 then return end
    if action == 'selectGridType' then return preview(c, drawable, texture) end
    if action == 'enter' or action == 'selectBuy' then return buy(c, drawable, texture) end
  end
end)

-- ── Lieux (Gestion → Vêtements) ──────────────────────────────────────────────
local function applyCfg(value)
  for _, b in ipairs(blips) do RemoveBlip(b) end
  blips = {}
  cfg = type(value) == 'table' and value or { shops = {} }
  for _, s in ipairs(cfg.shops or {}) do
    if s.position then
      local b = AddBlipForCoord(s.position.x, s.position.y, s.position.z)
      SetBlipSprite(b, 73)
      SetBlipColour(b, 47)
      SetBlipScale(b, 0.75)
      SetBlipAsShortRange(b, true)
      BeginTextCommandSetBlipName('STRING')
      AddTextComponentSubstringPlayerName('Magasin de vêtements')
      EndTextCommandSetBlipName(b)
      blips[#blips + 1] = b
    end
  end
end

applyCfg(GlobalState['fw:cfg:clothes'])
AddStateBagChangeHandler('fw:cfg:clothes', 'global', function(_, _, value) applyCfg(value) end)

CreateThread(function()
  while true do
    local wait = 1000
    if not state then
      local me = GetEntityCoords(PlayerPedId())
      for _, s in ipairs(cfg.shops or {}) do
        if s.position then
          local d = #(me - vector3(s.position.x, s.position.y, s.position.z))
          if d < 20.0 then
            wait = 0
            DrawMarker(1, s.position.x, s.position.y, s.position.z - 1.0, 0, 0, 0, 0, 0, 0, 1.2, 1.2, 0.4, 234, 215, 148, 120, false, false, 2, false, nil, nil, false)
            if d < (tonumber(s.radius) or 4) then
              BeginTextCommandDisplayHelp('STRING')
              AddTextComponentSubstringPlayerName(('~INPUT_CONTEXT~ %s'):format(s.label or 'Magasin de vêtements'))
              EndTextCommandDisplayHelp(0, false, false, -1)
              if IsControlJustReleased(0, 38) and not exports['fw-ui']:HasFocus() then CreateThread(open) end
            end
          end
        end
      end
    end
    Wait(wait)
  end
end)

AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() and state then close() end
end)
