-- Créateur de personnage : pilote l'écran importé de Vision (fw-ui/web/src/vision, D-114).
-- Les données de l'écran (format Vision) sont converties ICI en apparence v1
-- (packages/domain/src/character/appearance.ts), appliquée au ped en direct puis envoyée à
-- `character.create` — le serveur revalide tout. Aucune dépendance ESX / skinchanger.
-- Non repris de Vision (désactivé dans l'écran) : peds personnalisés, tatouages, récupération
-- d'anciens personnages, import XML, choix du point d'apparition, photo d'identité.
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local ui = exports['fw-ui']

local STAGE = { x = -1037.74, y = -2737.82, z = 20.17, heading = 330.0 }
local BONES = { head = 31086, spine = 24818, pelvis = 11816, foot = 14201 }

local active = false
local cam = nil
local A = nil          -- apparence v1 en cours
local overlays = {}    -- id → { id, style, opacity, color }
local clothes = {}     -- composant → { component, drawable, texture }
local props = {}       -- prop → { prop, drawable, texture }
local identity = { firstName = '', lastName = '' }
local sexType = 'Homme' -- 'Homme' | 'Femme' (libellés de l'écran Vision)
local catalogue = {}
local buttons = {}
local loaded = {}
local finishing = false

-- ── Correspondances écran Vision → natives ──────────────────────────────────

-- Catégories « apparence » → overlay de tête (SetPedHeadOverlay 0..12).
local OVERLAY_OF = {
  beard = 1, sourcils = 2, eyebrows = 2, pilosite = 10,
  eyesmaquillage = 4, eye_makeup = 4, fard = 5, rougealevre = 8, lips_makeup = 8,
  acne = 0, marques = 3, teint = 6, cicatrice = 7, rousseur = 9,
  taches = 11, bodyb = 11, bodybExtra = 12,
}
local OVERLAY_LABEL = {
  beard = 'Barbe', sourcils = 'Sourcils', eyebrows = 'Sourcils', pilosite = 'Pilosité',
  eyesmaquillage = 'Maquillage', eye_makeup = 'Maquillage', fard = 'Fard', rougealevre = 'Rouge à lèvres',
  lips_makeup = 'Rouge à lèvres', acne = 'Acné', marques = 'Marques', teint = 'Teint', cicatrice = 'Cicatrice',
  rousseur = 'Taches de rousseur', taches = 'Taches', bodyb = 'Musculature', bodybExtra = 'Musculature extra',
}

-- Catégories « vêtements » → composant (drawable) ou accessoire (prop).
local CLOTHING = {
  ['Hauts'] = { component = 11 }, ['Sous-Hauts'] = { component = 8 }, ['Bras'] = { component = 3 },
  ['Bas'] = { component = 4 }, ['Chaussures'] = { component = 6 }, ['Sacs'] = { component = 5 },
  ['Cou'] = { component = 7 }, ['Chapeaux'] = { prop = 0 }, ['Lunettes'] = { prop = 1 },
}
-- ── Visuels (CDN, D-115) ────────────────────────────────────────────────────
-- Racine = convar répliquée fw_cdn_url (ex. https://cdn.exemple.fr/). Vide → pas d'image (libellés seuls).
-- Arborescence = miroir produit par tools/cdn/mirror-vision.ts.
local function cdnBase()
  local base = GetConvar('fw_cdn_url', '')
  if base == '' or not base:match('^https?://') then return nil end
  return base:sub(-1) == '/' and base or (base .. '/')
end

-- Dossier d'images par catégorie d'apparence ({T} = Homme | Femme) et décalage d'indice du fichier.
local LOOK_IMAGES = {
  hair = { 'assets/catalogues/barber/{T}/Coupes', 0 },
  beard = { 'assets/catalogues/barber/{T}/Barbes', 1 },
  pilosite = { 'assets/catalogues/shenails/{T}/PilositeTorse', 0 },
  eyesmaquillage = { 'assets/catalogues/shenails/{T}/Maquillage', 0 },
  eye_makeup = { 'assets/catalogues/shenails/{T}/Maquillage', 0 },
  sourcils = { 'assets/catalogues/shenails/{T}/Sourcils', 0 },
  eyebrows = { 'assets/catalogues/shenails/{T}/Sourcils', 0 },
  fard = { 'assets/catalogues/shenails/{T}/Blush', 0 },
  rougealevre = { 'extra/assets/catalogues/shenails/{T}/RougeLevre', 0 },
  lips_makeup = { 'extra/assets/catalogues/shenails/{T}/RougeLevre', 0 },
  taches = { 'assets/character-creator/{T}/TacheCutanee', 0 },
  marques = { 'assets/character-creator/{T}/MarquePeau', 0 },
  acne = { 'assets/character-creator/{T}/Acne', 0 },
  teint = { 'assets/character-creator/{T}/Teint', 0 },
  cicatrice = { 'assets/character-creator/{T}/Cicatrice', 0 },
  rousseur = { 'assets/character-creator/{T}/Rousseur', 0 },
  bodyb = { 'assets/character-creator/{T}/Acne', 0 },
  bodybExtra = { 'assets/character-creator/{T}/Acne', 0 },
}
-- Vêtements (photos greenscreener) : dossier par catégorie.
local CLOTHING_IMAGES = {
  ['Hauts'] = 'clothing/torso2', ['Sous-Hauts'] = 'clothing/undershirt', ['Bras'] = 'clothing/torso',
  ['Bas'] = 'clothing/leg', ['Chaussures'] = 'clothing/shoes', ['Sacs'] = 'clothing/bag',
  ['Cou'] = 'clothing/accessory', ['Chapeaux'] = 'props/hat', ['Lunettes'] = 'props/glasses',
}
local BUTTON_IMAGES = {
  ['Hauts'] = 'torso2', ['Sous-Hauts'] = 'torso2', ['Bras'] = 'torso2', ['Bas'] = 'leg', ['Chaussures'] = 'shoes',
  ['Chapeaux'] = 'hat', ['Lunettes'] = 'glasses', ['Sacs'] = 'bag', ['Cou'] = 'cou',
}

local function lookImage(category, index)
  local base, def = cdnBase(), LOOK_IMAGES[category]
  if not base or not def or index < 0 then return nil end
  return ('%s%s/%d.webp'):format(base, def[1]:gsub('{T}', sexType), index + def[2])
end

local function clothingImage(category, drawable, texture)
  local base, dir = cdnBase(), CLOTHING_IMAGES[category]
  if not base or not dir or drawable < 0 then return nil end
  local sex = sexType == 'Femme' and 'female' or 'male'
  local file = (texture and texture > 0) and ('%d_%d'):format(drawable, texture) or tostring(drawable)
  return ('%soutfits_greenscreener/%s/%s/%s.webp'):format(base, sex, dir, file)
end

local CLOTHING_ORDER = { 'Hauts', 'Sous-Hauts', 'Bras', 'Bas', 'Chaussures', 'Chapeaux', 'Lunettes', 'Sacs', 'Cou' }
local BUTTON_WIDTH = { Lunettes = 'half', Sacs = 'half', Cou = 'half' }

-- Visage : clé de l'écran → index SetPedFaceFeature (0..19), axe, signe.
-- Reprend les inversions d'axes de l'écran d'origine pour un rendu identique.
local FACE_2D = {
  { key = 'nose',        x = { 0, 1 },  y = { 1, 1 } },
  { key = 'noseProfile', x = { 2, -1 }, y = { 3, 1 } },
  { key = 'nosePointe',  x = { 4, -1 }, y = { 5, 1 } },
  { key = 'sourcils',    x = { 7, 1 },  y = { 6, 1 } },
  { key = 'pommettes',   x = { 9, -1 }, y = { 8, 1 } },
  { key = 'menton',      x = { 16, 1 }, y = { 15, 1 } },
  { key = 'mentonShape', x = { 17, -1 }, y = { 18, -1 } },
  { key = 'machoire',    x = { 13, -1 }, y = { 14, 1 } },
}
local FACE_1D = { joues = 10, yeux = 11, levres = 12, cou = 19 } -- valeurs -100..100

local function clamp(v, lo, hi) v = tonumber(v) or 0 if v < lo then return lo elseif v > hi then return hi end return v end
local function int(v) return math.floor((tonumber(v) or 0) + 0.5) end

-- ── Apparence courante ──────────────────────────────────────────────────────

local function buildAppearance()
  local a = {
    v = '1', model = A.model, heritage = A.heritage, face = A.face, eyeColor = A.eyeColor, hair = A.hair,
    overlays = {}, clothes = {}, props = {},
  }
  for _, o in pairs(overlays) do a.overlays[#a.overlays + 1] = o end
  for _, c in pairs(clothes) do a.clothes[#a.clothes + 1] = c end
  for _, p in pairs(props) do a.props[#a.props + 1] = p end
  return a
end

local function applyAll()
  local ped = PlayerPedId()
  core:ApplyAppearanceToPed(ped, buildAppearance())
  -- Un overlay retiré doit être effacé explicitement (255 = aucun).
  for id = 0, 12 do
    if not overlays[id] then SetPedHeadOverlay(ped, id, 255, 0.0) end
  end
end

local function resetAppearance(model)
  A = core:DefaultAppearance(model)
  overlays, clothes, props = {}, {}, {}
end

-- ── Scène et caméras ────────────────────────────────────────────────────────

local function placePed()
  local ped = PlayerPedId()
  SetEntityCoordsNoOffset(ped, STAGE.x, STAGE.y, STAGE.z, false, false, false)
  SetEntityHeading(ped, STAGE.heading)
  FreezeEntityPosition(ped, true)
  SetEntityInvincible(ped, true)
  ClearPedTasksImmediately(ped)
end

-- Préréglages : os visé, distance, hauteur, champ de vision.
local PRESETS = {
  full  = { bone = 'spine',  dist = 2.6,  dz = 0.0,  fov = 45.0 },
  face  = { bone = 'head',   dist = 0.75, dz = 0.0,  fov = 40.0 },
  chest = { bone = 'head',   dist = 0.5,  dz = 0.0,  fov = 35.0 },
  torso = { bone = 'spine',  dist = 1.4,  dz = 0.1,  fov = 45.0 },
  legs  = { bone = 'pelvis', dist = 1.6,  dz = -0.3, fov = 45.0 },
  feet  = { bone = 'foot',   dist = 1.2,  dz = 0.1,  fov = 45.0 },
}
local CLOTHING_CAMERA = {
  ['Hauts'] = 'torso', ['Sous-Hauts'] = 'torso', ['Bras'] = 'torso', ['Bas'] = 'legs', ['Chaussures'] = 'feet',
  ['Chapeaux'] = 'face', ['Lunettes'] = 'face', ['Cou'] = 'face', ['Sacs'] = 'full',
}

local function cameraTo(name)
  local p = PRESETS[name] or PRESETS.full
  local ped = PlayerPedId()
  local target = GetPedBoneCoords(ped, BONES[p.bone], 0.0, 0.0, 0.0)
  local pos = GetOffsetFromEntityInWorldCoords(ped, 0.0, p.dist, 0.0)
  local newCam = CreateCamWithParams('DEFAULT_SCRIPTED_CAMERA', pos.x, pos.y, target.z + p.dz, 0.0, 0.0, 0.0, p.fov, false, 2)
  PointCamAtCoord(newCam, target.x, target.y, target.z + p.dz)
  if cam then
    SetCamActiveWithInterp(newCam, cam, 600, 1, 1)
    local old = cam
    SetTimeout(700, function() DestroyCam(old, false) end)
  else
    SetCamActive(newCam, true)
    RenderScriptCams(true, false, 0, true, true)
  end
  cam = newCam
end

-- ── Catalogues (construits à la demande, à partir du ped réel) ───────────────

local function budget(i) if i % 40 == 0 then Wait(0) end end

local function hasCategory(cat)
  for _, item in ipairs(catalogue) do if item.category == cat then return true end end
  return false
end

local function buildAppearanceCategory(category)
  local ped = PlayerPedId()
  if category == 'hair' then
    for i = 0, GetNumberOfPedDrawableVariations(ped, 2) - 1 do
      budget(i)
      local image = i > 0 and lookImage('hair', i) or nil
      catalogue[#catalogue + 1] = { id = i, label = i == 0 and 'Aucun' or ('Coiffure N°' .. i), category = 'hair', img = image, image = image }
    end
  elseif category == 'eyes' then
    for i = 0, 31 do
      catalogue[#catalogue + 1] = { id = i, label = 'Yeux N°' .. i, category = 'eyes', eyePreview = { number = i } }
    end
  elseif OVERLAY_OF[category] then
    catalogue[#catalogue + 1] = { id = -1, label = 'Aucun', category = category }
    for i = 0, GetPedHeadOverlayNum(OVERLAY_OF[category]) - 1 do
      budget(i)
      local image = lookImage(category, i)
      catalogue[#catalogue + 1] = { id = i, label = OVERLAY_LABEL[category] .. ' N°' .. (i + 1), category = category, img = image, image = image }
    end
  else
    error('Catégorie inconnue : ' .. tostring(category))
  end
end

local function buildClothingCategory(category)
  local def = CLOTHING[category]
  if not def then error('Catégorie inconnue : ' .. tostring(category)) end
  local ped = PlayerPedId()
  local function add(id, label, sub, idVariation, targetId, image)
    catalogue[#catalogue + 1] = { id = id, label = label, category = category, subCategory = sub,
      idVariation = idVariation, targetId = targetId, image = image }
  end
  local n = 0
  if def.prop then
    add(-1, 'Aucun', category, -1)
    for i = 0, GetNumberOfPedPropDrawableVariations(ped, def.prop) - 1 do
      add(i, category .. ' N°' .. i, category, i, nil, clothingImage(category, i))
      for z = 0, GetNumberOfPedPropTextureVariations(ped, def.prop, i) - 1 do
        n = n + 1 budget(n)
        add(z, 'Variation N°' .. z, 'Variations', nil, i, clothingImage(category, i, z))
      end
    end
  else
    for i = 0, GetNumberOfPedDrawableVariations(ped, def.component) - 1 do
      add(i, category .. ' N°' .. i, category, i, nil, clothingImage(category, i))
      for z = 0, GetNumberOfPedTextureVariations(ped, def.component, i) - 1 do
        n = n + 1 budget(n)
        add(z, 'Variation N°' .. z, 'Variations', nil, i, clothingImage(category, i, z))
      end
    end
  end
end

local function buildButtons()
  buttons = {}
  for _, name in ipairs(CLOTHING_ORDER) do
    buttons[#buttons + 1] = {
      name = name, width = BUTTON_WIDTH[name] or 'full', type = 'coverBackground',
      hoverStyle = 'fill-black stroke-black',
      image = cdnBase() and ('%sassets/catalogues/binco/%s/%s.webp'):format(cdnBase(), sexType, BUTTON_IMAGES[name]) or nil,
      progressBar = { { name = name }, { name = 'Variations' } },
    }
  end
end

local function pushData()
  ui:SendAction('nui:char-creator:data', {
    premium = false, preparing = false, allowPedMenu = false, tattoosEnabled = false,
    spawnSelectorEnabled = false, hideItemList = {}, catalogue = catalogue, buttons = buttons,
    peds = {}, pedsVariantes = {}, recoverableCharacters = {}, creatorImages = {},
  })
end

local function invalidateCatalogues()
  catalogue, loaded = {}, {}
end

-- ── Application des pages de l'écran ────────────────────────────────────────

local function onIdentity(d)
  if type(d) ~= 'table' then return end
  identity.firstName = type(d.firstName) == 'string' and d.firstName:sub(1, 32) or identity.firstName
  identity.lastName = type(d.lastName) == 'string' and d.lastName:sub(1, 32) or identity.lastName
  local choice = d.characterChoice
  local model = choice == 'women' and 'f' or (choice == 'men' and 'm' or nil)
  if model and model ~= A.model then
    sexType = model == 'f' and 'Femme' or 'Homme'
    resetAppearance(model)
    core:EnsureModel(model)
    placePed()
    applyAll()
    invalidateCatalogues()
    buildButtons()
    pushData()
  end
end

local function onHeritage(d)
  if type(d) ~= 'table' then return end
  A.heritage = {
    mother = clamp(int(d.parent1) - 1, 0, 45),
    father = clamp(int(d.parent2) - 1, 0, 45),
    shapeMix = clamp(d.lookingValue, 0, 1) + 0.0,
    skinMix = clamp(d.skinValue, 0, 1) + 0.0,
  }
  applyAll()
end

local function onFace(d)
  if type(d) ~= 'table' then return end
  local face = A.face
  for _, f in ipairs(FACE_2D) do
    local v = d[f.key]
    if type(v) == 'table' then
      face[f.x[1] + 1] = clamp((tonumber(v.x) or 0) * f.x[2], -1, 1) + 0.0
      face[f.y[1] + 1] = clamp((tonumber(v.y) or 0) * f.y[2], -1, 1) + 0.0
    end
  end
  for key, index in pairs(FACE_1D) do
    if d[key] ~= nil then face[index + 1] = clamp((tonumber(d[key]) or 0) / 100, -1, 1) + 0.0 end
  end
  applyAll()
end

local function onLooks(d)
  if type(d) ~= 'table' then return end
  for category, v in pairs(d) do
    if type(v) == 'table' then
      local id = type(v.item) == 'table' and tonumber(v.item.id) or nil
      if category == 'hair' then
        A.hair = {
          style = clamp(int(id or A.hair.style), 0, 255),
          color = clamp(int(v.color1 or A.hair.color), 0, 63),
          highlight = clamp(int(v.color2 or A.hair.highlight), 0, 63),
        }
      elseif category == 'eyes' then
        A.eyeColor = clamp(int(id or v.color1 or 0), 0, 31)
      elseif OVERLAY_OF[category] and (category ~= 'beard' and category ~= 'pilosite' or sexType == 'Homme') then
        local oid = OVERLAY_OF[category]
        if id == nil or id < 0 then
          overlays[oid] = nil
        else
          overlays[oid] = {
            id = oid, style = clamp(int(id), 0, 255),
            opacity = clamp((tonumber(v.opacity) or 100) / 100, 0, 1) + 0.0,
            color = clamp(int(v.color1 or 0), 0, 63),
          }
        end
      end
    end
  end
  applyAll()
end

local function onClothing(d)
  if type(d) ~= 'table' or type(d.category) ~= 'string' then return end
  local def = CLOTHING[d.category]
  local id = int(d.id)
  if not def then return end
  if def.prop then
    if d.subCategory == 'Variations' then
      local p = props[def.prop]
      if p and p.drawable >= 0 then p.texture = clamp(id, 0, 63) end
    elseif id < 0 then
      props[def.prop] = { prop = def.prop, drawable = -1, texture = 0 }
    else
      props[def.prop] = { prop = def.prop, drawable = clamp(id, 0, 1023), texture = 0 }
    end
  else
    if d.subCategory == 'Variations' then
      local c = clothes[def.component]
      if c then c.texture = clamp(id, 0, 63) end
    else
      clothes[def.component] = { component = def.component, drawable = clamp(id, 0, 1023), texture = 0 }
    end
  end
  applyAll()
end

-- ── Fin de création ─────────────────────────────────────────────────────────

local ERRORS = {
  NAME_TAKEN = 'Ce nom est déjà porté.',
  INVALID_NAME = 'Prénom ou nom invalide.',
  INVALID_PAYLOAD = 'Apparence refusée par le serveur.',
  TOO_MANY_CHARACTERS = 'Nombre maximal de personnages atteint.',
  RATE_LIMITED = 'Trop de tentatives, patientez quelques secondes.',
}

local function stop()
  active = false
  if cam then
    RenderScriptCams(false, true, 500, true, true)
    DestroyCam(cam, false)
    cam = nil
  end
  SetEntityInvincible(PlayerPedId(), false)
  NetworkClearClockTimeOverride()
  ClearOverrideWeather()
  DisplayRadar(true)
end

local function finish()
  if finishing then return end
  finishing = true
  -- Le serveur revalide tout (schéma strict de l'apparence, unicité du nom, nombre d'emplacements).
  local res = core:Rpc('character.create', { firstName = identity.firstName, lastName = identity.lastName, appearance = buildAppearance() })
  local err = (not res.ok and tostring(res.data)) or (res.data and res.data.error and tostring(res.data.error)) or nil
  if err then
    finishing = false
    TriggerEvent('fw:notify', { kind = 'error', key = 'creator.failed', reason = ERRORS[err] or err })
    return
  end
  ui:SendAction('nui:char-creator:visible', false)
  ui:Close('creator')
  DoScreenFadeOut(500)
  while not IsScreenFadedOut() do Wait(0) end
  stop()
  finishing = false
  TriggerEvent('fw:client:characterCreated', res.data.id) -- fw-core/client/spawn.lua sélectionne et fait apparaître
end

-- ── Callbacks de l'écran (relayés par fw-ui/client/vision.lua) ──────────────

local handlers = {}

handlers['nui:char-creator:ready'] = function()
  if not active then return { visible = false } end
  return { visible = true }
end
handlers['nui:char-creator:identity'] = function(d) onIdentity(d and d.newData) return { ok = true } end
handlers['nui:char-creator:character'] = function(d) onHeritage(d and d.newData) return { ok = true } end
handlers['nui:char-creator:visage'] = function(d) onFace(d and d.newData) return { ok = true } end
handlers['nui:char-creator:apparence'] = function(d) onLooks(d and d.newData) return { ok = true } end
handlers['CreationPersonnageClickHabit'] = function(d) onClothing(d) return { ok = true } end
handlers['nui:char-creator:vetements'] = function() return { ok = true } end -- les vêtements passent par ClickHabit

handlers['vision:v3:creator-stage'] = function(d)
  local stage = type(d) == 'table' and d.stage
  if stage == 'apparence' then return { ok = true } end
  if stage == 'vetements' then buildButtons() pushData() return { ok = true } end
  if stage == 'appearance' or stage == 'clothing' then
    local category = d.category
    if type(category) ~= 'string' then return { ok = false } end
    if category:sub(1, 7) == 'tattoo_' then return { ok = false, error = 'Tatouages indisponibles.' } end
    local key = stage .. ':' .. category
    if not loaded[key] then
      local ok, e = pcall(stage == 'clothing' and buildClothingCategory or buildAppearanceCategory, category)
      if not ok then return { ok = false, error = tostring(e) } end
      loaded[key] = true
      pushData()
    end
    return { ok = true }
  end
  return { ok = false, error = 'Étape indisponible.' }
end

handlers['vision:v3:random-player-appearance'] = function(d)
  -- Apparence aléatoire (purement visuelle) : appliquée au ped ET renvoyée à l'écran au format attendu
  -- (skinToCreator). Conventions : *_1 = style ; barbe = style - 1 (l'écran ajoute 1).
  local woman = type(d) == 'table' and d.choice == 'women'
  local skin = {
    sex = woman and 1 or 0,
    mom = math.random(21, 41), dad = math.random(0, 20),
    face_md_weight = math.random(20, 80), skin_md_weight = math.random(20, 80),
    hair_1 = math.random(1, 20), hair_color_1 = math.random(0, 20), hair_color_2 = math.random(0, 20),
    eyebrows_1 = math.random(0, 20), eyebrows_2 = 10, eyebrows_3 = math.random(0, 20),
    eye_color = math.random(0, 8),
  }
  local beard = nil
  if not woman then beard = math.random(0, 18) skin.beard_1 = beard - 1 skin.beard_2 = math.random(4, 10) skin.beard_3 = skin.hair_color_1 end
  for i = 1, #A.face do A.face[i] = 0.0 end
  onHeritage({ parent1 = skin.mom + 1, parent2 = skin.dad + 1, lookingValue = skin.face_md_weight / 100, skinValue = skin.skin_md_weight / 100 })
  local looks = {
    hair = { item = { id = skin.hair_1 }, color1 = skin.hair_color_1, color2 = skin.hair_color_2 },
    eyes = { color1 = skin.eye_color },
    [woman and 'eyebrows' or 'sourcils'] = { item = { id = skin.eyebrows_1 }, color1 = skin.eyebrows_3, opacity = 100 },
  }
  if beard then looks.beard = { item = { id = beard }, color1 = skin.beard_3, opacity = skin.beard_2 * 10 } end
  onLooks(looks)
  return { ok = true, skin = skin }
end

handlers['CreationPersonnageSetCamera'] = function(d)
  local view = type(d) == 'table' and d.newCamera
  cameraTo(view == 'face' and 'face' or view == 'chest' and 'chest' or 'full')
  return {}
end
handlers['CreationPersonnageClickBouton'] = function(category)
  if type(category) == 'string' and CLOTHING_CAMERA[category] then cameraTo(CLOTHING_CAMERA[category]) end
  return {}
end
handlers['CreationPersonnageBackToMain'] = function() cameraTo('full') return {} end
handlers['nui:char-creator:back-to-outfit'] = function() cameraTo('full') return {} end
handlers['CreationPersonnage'] = function(d)
  if type(d) == 'table' and d.onglet == 'vetements' then cameraTo('full') end
  return {}
end
handlers['CreationPersonnageMouseMove'] = function(d)
  local ped = PlayerPedId()
  local dir = (type(d) == 'table' and d.moveCamera == 1) and 3.0 or -3.0
  SetEntityHeading(ped, GetEntityHeading(ped) + dir)
  return {}
end
handlers['nui:char-creator:spawnpoint'] = function()
  CreateThread(finish)
  return { ok = true }
end
-- Création obligatoire : impossible de quitter l'écran sans personnage.
handlers['nui:char-creator:close'] = function() return { ok = false } end

AddEventHandler('fw-ui:vision', function(name, data, reply)
  local h = handlers[name]
  if not h or (not active and name ~= 'nui:char-creator:ready') then
    if h then reply({ ok = false }) end
    return
  end
  -- Certains gestionnaires attendent (construction de catalogue) : exécution dans un thread.
  CreateThread(function()
    local ok, result = pcall(h, data)
    reply(ok and result or { ok = false, error = tostring(result) })
  end)
end)

-- ── Ouverture ───────────────────────────────────────────────────────────────

local function start()
  if active then return end
  active = true
  DoScreenFadeOut(300)
  while not IsScreenFadedOut() do Wait(0) end
  ShutdownLoadingScreen()
  ShutdownLoadingScreenNui()

  sexType = 'Homme'
  identity = { firstName = '', lastName = '' }
  resetAppearance('m')
  core:EnsureModel('m')
  placePed()
  applyAll()
  invalidateCatalogues()
  buildButtons()
  NetworkOverrideClockTime(12, 0, 0) -- éclairage constant pendant la création (local au client)
  SetWeatherTypeNowPersist('EXTRASUNNY')
  DisplayRadar(false)
  cameraTo('full')

  ui:Open('creator', { cursor = true, locked = true })
  pushData()
  ui:SendAction('nui:char-creator:visible', true)
  Wait(200)
  DoScreenFadeIn(600)
end

AddEventHandler('fw:client:needsCharacter', function()
  CreateThread(start)
end)

AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() and active then
    ui:SendAction('nui:char-creator:visible', false)
    stop()
  end
end)
