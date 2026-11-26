-- Application de l'apparence v1 (format : packages/domain/src/character/appearance.ts).
-- Tableaux uniquement (pas de dictionnaires à clés numériques). STATUT : écrit, non testé en jeu.

FW.Appearance = {}

local MODELS = { m = 'mp_m_freemode_01', f = 'mp_f_freemode_01' }

function FW.Appearance.Default(model)
  local face = {}
  for i = 1, 20 do face[i] = 0.0 end
  return {
    v = '1',
    model = model == 'f' and 'f' or 'm',
    heritage = { mother = 21, father = 0, shapeMix = 0.5, skinMix = 0.5 },
    face = face,
    eyeColor = 0,
    hair = { style = 0, color = 0, highlight = 0 },
    overlays = {},
    clothes = {},
    props = {},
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

--- Change le modèle si nécessaire (renvoie true si le modèle a changé).
function FW.Appearance.EnsureModel(model)
  local hash = joaat(MODELS[model] or MODELS.m)
  if GetEntityModel(PlayerPedId()) == hash then return false end
  if loadModel(hash) then
    SetPlayerModel(PlayerId(), hash)
    SetModelAsNoLongerNeeded(hash)
    SetPedDefaultComponentVariation(PlayerPedId())
  end
  return true
end

--- Applique l'apparence au ped donné (sans changer de modèle).
function FW.Appearance.ApplyToPed(ped, a)
  local h = a.heritage or {}
  SetPedHeadBlendData(ped, h.mother or 21, h.father or 0, 0, h.mother or 21, h.father or 0, 0,
    (h.shapeMix or 0.5) + 0.0, (h.skinMix or 0.5) + 0.0, 0.0, false)

  for i, value in ipairs(a.face or {}) do
    SetPedFaceFeature(ped, i - 1, value + 0.0)
  end

  SetPedEyeColor(ped, a.eyeColor or 0)

  local hair = a.hair or {}
  SetPedComponentVariation(ped, 2, hair.style or 0, 0, 0)
  SetPedHairColor(ped, hair.color or 0, hair.highlight or 0)

  for _, o in ipairs(a.overlays or {}) do
    SetPedHeadOverlay(ped, o.id, o.style, (o.opacity or 1) + 0.0)
    -- Type de couleur : 1 = cheveux (sourcils, barbe, poils), 2 = maquillage (fard, rouge à lèvres, blush).
    local colorType = (o.id == 4 or o.id == 5 or o.id == 8) and 2 or 1
    SetPedHeadOverlayColor(ped, o.id, colorType, o.color or 0, o.color or 0)
  end

  for _, c in ipairs(a.clothes or {}) do
    SetPedComponentVariation(ped, c.component, c.drawable, c.texture or 0, 0)
  end

  for _, p in ipairs(a.props or {}) do
    if p.drawable < 0 then ClearPedProp(ped, p.prop)
    else SetPedPropIndex(ped, p.prop, p.drawable, p.texture or 0, true) end
  end
end

--- Modèle + apparence ; renvoie le ped final.
function FW.Appearance.Apply(appearance)
  local a = appearance or FW.Appearance.Default()
  FW.Appearance.EnsureModel(a.model)
  local ped = PlayerPedId()
  FW.Appearance.ApplyToPed(ped, a)
  return ped
end

exports('ApplyAppearance', FW.Appearance.Apply)
exports('EnsureModel', FW.Appearance.EnsureModel)
exports('ApplyAppearanceToPed', FW.Appearance.ApplyToPed)
exports('DefaultAppearance', FW.Appearance.Default)

-- Apparence modifiée par le serveur (vêtement porté / retiré, services/clothes.ts) : seule source de vérité.
RegisterNetEvent('fw:appearance:set', function(a)
  if type(a) ~= 'table' then return end
  FW.Appearance.Current = a
  FW.Appearance.EnsureModel(a.model)
  FW.Appearance.ApplyToPed(PlayerPedId(), a)
  TriggerEvent('fw:client:appearanceChanged', a)
end)
