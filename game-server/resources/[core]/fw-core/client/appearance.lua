-- Application de l'apparence (modèle freemode, hérédité, vêtements). STATUT : écrit, non testé en jeu.
-- Format JSON (characters.appearance) :
-- { model = 'mp_m_freemode_01', headBlend = { shapeFirst, shapeSecond, skinFirst, skinSecond, shapeMix, skinMix },
--   hair = { style, color, highlight }, components = { [componentId] = { drawable, texture } },
--   props = { [propId] = { drawable, texture } }, faceFeatures = { [index] = value } }

FW.Appearance = {}

local ALLOWED_MODELS = { mp_m_freemode_01 = true, mp_f_freemode_01 = true }

function FW.Appearance.Default(model)
  return {
    model = model or 'mp_m_freemode_01',
    headBlend = { shapeFirst = 0, shapeSecond = 0, skinFirst = 0, skinSecond = 0, shapeMix = 0.5, skinMix = 0.5 },
    hair = { style = 0, color = 0, highlight = 0 },
    components = {},
    props = {},
    faceFeatures = {},
  }
end

local function loadModel(hash)
  if not IsModelInCdimage(hash) then return false end
  RequestModel(hash)
  local deadline = GetGameTimer() + 10000
  while not HasModelLoaded(hash) do
    if GetGameTimer() > deadline then return false end
    Wait(0)
  end
  return true
end

--- Change le modèle du joueur et applique l'apparence. Renvoie le ped final.
function FW.Appearance.Apply(appearance)
  local a = appearance or FW.Appearance.Default()
  local modelName = ALLOWED_MODELS[a.model] and a.model or 'mp_m_freemode_01'
  local hash = joaat(modelName)
  if loadModel(hash) then
    SetPlayerModel(PlayerId(), hash)
    SetModelAsNoLongerNeeded(hash)
  end
  local ped = PlayerPedId()
  SetPedDefaultComponentVariation(ped)

  local hb = a.headBlend or {}
  SetPedHeadBlendData(ped, hb.shapeFirst or 0, hb.shapeSecond or 0, 0, hb.skinFirst or 0, hb.skinSecond or 0, 0,
    hb.shapeMix or 0.5, hb.skinMix or 0.5, 0.0, false)

  for index, value in pairs(a.faceFeatures or {}) do
    SetPedFaceFeature(ped, tonumber(index), value + 0.0)
  end

  local hair = a.hair or {}
  SetPedComponentVariation(ped, 2, hair.style or 0, 0, 0)
  SetPedHairColor(ped, hair.color or 0, hair.highlight or 0)

  for componentId, c in pairs(a.components or {}) do
    SetPedComponentVariation(ped, tonumber(componentId), c.drawable or 0, c.texture or 0, 0)
  end
  for propId, p in pairs(a.props or {}) do
    if (p.drawable or -1) < 0 then
      ClearPedProp(ped, tonumber(propId))
    else
      SetPedPropIndex(ped, tonumber(propId), p.drawable, p.texture or 0, true)
    end
  end
  return ped
end
