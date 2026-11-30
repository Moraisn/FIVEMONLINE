-- Concession (reprise de Vision, 010_Society/client/003_concess.lua) : catalogue NewGrandMenu en mode « cardealer »
-- (catégories, grille, statistiques, prix, essai), véhicule d'aperçu local dans la salle d'exposition, caméra
-- cadrée sur le modèle, rotation à la souris, zoom à la molette, essai chronométré, achat → véhicule livré devant
-- la concession, joueur au volant. Adapté : achat et essai validés par fw-core (prix, position, registre).
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local ui = exports['fw-ui']

-- Positions par défaut (identiques à packages/domain/src/vehicles/vehicles.ts DEALER_DEFAULTS).
local DEFAULTS = {
  entrance = { x = -56.7, y = -1096.6, z = 26.4 },
  preview = { x = -45.65, y = -1093.66, z = 26.4, w = 69.5 },
}
-- Nos catégories → catégories du catalogue Vision (libellés et images de catégorie du NewGrandMenu).
local CATEGORY = { compact = 'Compact', sedan = 'Sedans', coupe = 'Coupe', sport = 'Sport', classic = 'Sport-Classic', super = 'Super',
  muscle = 'Muscles', suv = 'SUV', offroad = 'Tout-Terrain', moto = 'Moto', utility = 'Van' }
local ORDER = { 'Compact', 'Sedans', 'Coupe', 'Sport', 'Sport-Classic', 'Super', 'Muscles', 'SUV', 'Tout-Terrain', 'Moto', 'Van' }

local ERRORS = { NOT_AT_DEALER = 'Vous devez être à la concession.', NOT_FOR_SALE = 'Ce modèle n’est plus en vente.', INSUFFICIENT_FUNDS = 'Fonds insuffisants sur votre compte en banque.',
  WANTED = 'Impossible d’essayer un véhicule en étant recherché.', IN_MISSION = 'Terminez d’abord votre mission.', TRY_DISABLED = 'Les essais sont désactivés.',
  RATE_LIMITED = 'Doucement…', CONFLICT_RETRY = 'Réessayez.' }

local cfg = function() return GlobalState['fw:cfg:vehicles'] or {} end
local menuOpen, buying, tryActive = false, false, false
local activeCategory = nil
local preview = { entity = nil, model = nil, token = 0 }
local cam = nil

local function notify(kind, text) ui:Notify({ type = kind, content = text, duration = 5 }) end
local function requestId() return ('%x%x%x'):format(GetGameTimer(), math.random(0, 0xFFFFFF), GetPlayerServerId(PlayerId())) end
local function groupDigits(n) return (tostring(math.floor(n)):reverse():gsub('(%d%d%d)', '%1 '):reverse():gsub('^ ', '')) end
local function entrance() return cfg().dealer or DEFAULTS.entrance end
local function previewPos() return cfg().dealerPreview or DEFAULTS.preview end

local function isModelUsable(model)
  local hash = joaat(model)
  return IsModelInCdimage(hash) and IsModelValid(hash) and IsModelAVehicle(hash)
end

local function make(model)
  local m = GetMakeNameFromVehicleModel(joaat(model))
  if not m or m == '' or m == 'NULL' then return '' end
  local l = GetLabelText(m)
  return (l and l ~= 'NULL' and l ~= '') and l or m
end

-- ── Données du catalogue (format Vision VFW.Cardealer.MenuConfig) ────────────
local function grouped()
  local out = {}
  for _, v in ipairs(cfg().catalogue or {}) do
    if v.enabled then
      local cat = CATEGORY[v.category] or 'Sport'
      out[cat] = out[cat] or {}
      out[cat][#out[cat] + 1] = v
    end
  end
  return out
end

local function itemOf(v)
  local hash = joaat(v.id)
  return {
    label = v.label, model = v.id, image = ('assets/vehicules/%s.webp'):format(v.id), price = groupDigits(v.price or 0), premium = false,
    stats = { firstLabel = make(v.id), secondLabel = v.label, info = {
      { label = 'Vitesse', value = GetVehicleModelMaxSpeed(hash) * 3.6 / 200 * 90 },
      { label = 'Frein', value = GetVehicleModelMaxBraking(hash) * 60 },
      { label = 'Accélération', value = GetVehicleModelAcceleration(hash) * 3.6 * 60 },
      { label = 'Traction', value = GetVehicleModelMaxTraction(hash) * 15 },
    } },
  }
end

local function menuConfig(category, focusedModel)
  local groups = grouped()
  local cats = {}
  for _, c in ipairs(ORDER) do
    if groups[c] then cats[#cats + 1] = { id = c, label = c, image = ('assets/vehicules/%s.webp'):format(groups[c][1].id) } end
  end
  if #cats == 0 then return nil end
  if not groups[category or ''] then category = cats[1].id end
  activeCategory = category
  local defaultIndex, items, focus = 0, {}, nil
  for i, c in ipairs(cats) do if c.id == category then defaultIndex = i - 1 end end
  for i, v in ipairs(groups[category]) do
    items[#items + 1] = itemOf(v)
    if v.id == focusedModel then focus = i - 1 end
  end
  return {
    style = { menuStyle = 'custom', backgroundType = 1, bannerType = 1, gridType = 1, buyType = 2, title = 'CONCESSIONNAIRE', buyTextType = 'price',
      lineColor = 'linear-gradient(to right, rgba(255, 255, 255, .6) 0%, rgba(255, 255, 255, .6) 56%, rgba(255, 255, 255, 0) 100%)' },
    eventName = 'cardealer',
    showStats = { show = true, default = true, showButton = false },
    mouseEvents = true,
    color = { show = false }, nameContainer = { show = false }, headCategory = { show = false },
    category = { show = true, defaultIndex = defaultIndex, items = cats },
    cameras = { show = false },
    items = items,
    focusItemIndex = focus,
  }
end

-- ── Aperçu et caméra ─────────────────────────────────────────────────────────
local function deletePreview()
  preview.token = preview.token + 1
  if preview.entity and DoesEntityExist(preview.entity) then SetEntityAsMissionEntity(preview.entity, true, true); DeleteEntity(preview.entity) end
  preview.entity, preview.model = nil, nil
end

local function frame(vehicle)
  local min, max = GetModelDimensions(GetEntityModel(vehicle))
  local length = math.max(2.0, max.y - min.y)
  local center = GetOffsetFromEntityInWorldCoords(vehicle, (min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2)
  local pos = GetOffsetFromEntityInWorldCoords(vehicle, -length * 0.85, length * 0.95, math.max(1.0, max.z * 0.7))
  if not cam then cam = CreateCam('DEFAULT_SCRIPTED_CAMERA', true); SetCamFov(cam, 50.0) end
  SetCamCoord(cam, pos.x, pos.y, pos.z)
  PointCamAtCoord(cam, center.x, center.y, center.z)
  SetCamActive(cam, true)
  RenderScriptCams(true, true, 500, true, false)
end

local function spawnPreview(model)
  if not menuOpen or type(model) ~= 'string' then return end
  if model == preview.model and preview.entity and DoesEntityExist(preview.entity) then return end
  if not isModelUsable(model) then return notify('ROUGE', 'Modèle indisponible.') end
  preview.token = preview.token + 1
  local token = preview.token
  CreateThread(function()
    local hash = joaat(model)
    RequestModel(hash)
    local deadline = GetGameTimer() + 8000
    while not HasModelLoaded(hash) do
      if token ~= preview.token or GetGameTimer() > deadline then return end
      Wait(10)
    end
    if token ~= preview.token or not menuOpen then return SetModelAsNoLongerNeeded(hash) end
    local p = previewPos()
    local veh = CreateVehicle(hash, p.x, p.y, p.z, p.w or 0.0, false, true)
    SetModelAsNoLongerNeeded(hash)
    if not veh or veh == 0 then return end
    SetEntityAsMissionEntity(veh, true, true)
    SetVehicleOnGroundProperly(veh)
    FreezeEntityPosition(veh, true)
    SetVehicleDoorsLocked(veh, 2)
    SetVehicleEngineOn(veh, true, true, true)
    SetVehicleLights(veh, 2)
    SetVehRadioStation(veh, 'OFF')
    local previous = preview.entity
    preview.entity, preview.model = veh, model
    frame(veh)
    if previous and DoesEntityExist(previous) then SetEntityAsMissionEntity(previous, true, true); DeleteEntity(previous) end
  end)
end

local function closeShowroom()
  if not menuOpen then return end
  menuOpen = false
  deletePreview()
  ui:Catalogue(false)
  if cam then RenderScriptCams(false, true, 500, true, false); DestroyCam(cam, false); cam = nil end
end

local function openShowroom(category, focusedModel)
  if menuOpen or tryActive then return end
  local data = menuConfig(category, focusedModel)
  if not data then return notify('ROUGE', 'Aucun véhicule disponible.') end
  menuOpen = true
  ui:Catalogue(true, data)
  local first = focusedModel
  if not first then for _, v in ipairs(grouped()[activeCategory] or {}) do first = v.id break end end
  spawnPreview(first)
end

-- ── Essai (comme Vision : 2 min par défaut, sortie avec E, retour au catalogue) ─
local function drawTimer(text)
  SetTextFont(4); SetTextScale(0.5, 0.5); SetTextColour(255, 255, 255, 255); SetTextOutline(); SetTextCentre(true)
  BeginTextCommandDisplayText('STRING'); AddTextComponentSubstringPlayerName(text); EndTextCommandDisplayText(0.5, 0.04)
end

local function startTry(model)
  if tryActive or not isModelUsable(model) then return end
  local r = core:Rpc('vehicle.tryCheck', {})
  if not r.ok then return notify('ROUGE', ERRORS[r.data] or ('Essai impossible (%s)'):format(tostring(r.data))) end
  tryActive = true
  local resume = { category = activeCategory, model = model }
  closeShowroom()
  local ped = PlayerPedId()
  local back, backHeading = GetEntityCoords(ped), GetEntityHeading(ped)
  local hash = joaat(model)
  RequestModel(hash)
  local deadline = GetGameTimer() + 8000
  while not HasModelLoaded(hash) and GetGameTimer() < deadline do Wait(10) end
  local p = r.data.position
  local vehicle = CreateVehicle(hash, p.x, p.y, p.z, p.w or 0.0, false, true)
  SetModelAsNoLongerNeeded(hash)
  SetVehicleOnGroundProperly(vehicle)
  SetVehicleNumberPlateText(vehicle, 'ESSAI')
  TaskWarpPedIntoVehicle(ped, vehicle, -1)
  notify('VERT', 'Essai commencé : appuyez sur E pour arrêter.')
  local duration = (r.data.seconds or 120) * 1000
  local start, entered = GetGameTimer(), false
  while true do
    local left = duration - (GetGameTimer() - start)
    if left <= 0 then break end
    local s = math.floor(left / 1000)
    drawTimer(('Temps restant : %02d:%02d'):format(s // 60, s % 60))
    local seated = DoesEntityExist(vehicle) and IsPedInVehicle(ped, vehicle, false)
    if seated then entered = true end
    if IsControlJustPressed(0, 38) or not DoesEntityExist(vehicle) or (not seated and (entered or GetGameTimer() - start > 2000)) then break end
    Wait(0)
  end
  notify('JAUNE', 'Essai terminé.')
  if DoesEntityExist(vehicle) then SetEntityAsMissionEntity(vehicle, true, true); DeleteEntity(vehicle) end
  SetEntityCoords(ped, back.x, back.y, back.z - 0.9, false, false, false, false)
  SetEntityHeading(ped, backHeading)
  Wait(1000)
  tryActive = false
  openShowroom(resume.category, resume.model)
end

-- ── Événements du catalogue (relayés par fw-ui/client/catalogue.lua) ─────────
AddEventHandler('fw-ui:catalogue', function(ev, action, data)
  if ev == '*' and action == 'close' then if menuOpen then closeShowroom() end return end
  if ev ~= 'cardealer' or not menuOpen then return end
  if action == 'close' or action == 'backspace' then return closeShowroom() end
  if action == 'selectGridType' then return spawnPreview(data) end
  if action == 'selectCategory' then
    local d = menuConfig(tostring(data))
    if d then ui:CatalogueUpdate(d) end
    for _, v in ipairs(grouped()[activeCategory] or {}) do spawnPreview(v.id) break end
    return
  end
  if action == 'mouseEvents' and type(data) == 'table' then
    local dx = tonumber(data.x)
    if dx and preview.entity and DoesEntityExist(preview.entity) then SetEntityHeading(preview.entity, GetEntityHeading(preview.entity) + 0.5 * dx) end
    return
  end
  if action == 'mouseWheel' and type(data) == 'table' then
    local delta = tonumber(data.delta)
    if cam and delta then SetCamFov(cam, math.max(20.0, math.min(80.0, GetCamFov(cam) - math.max(-1, math.min(1, delta)) * 3.0))) end
    return
  end
  if action == 'tryVehicle' then return CreateThread(function() startTry(tostring(data)) end) end
  if action == 'selectBuy' and type(data) == 'string' and not buying then
    buying = true
    CreateThread(function()
      local r = core:Rpc('vehicle.buy', { model = data, payWith = 'bank', requestId = requestId(), deliver = true })
      buying = false
      if not r.ok then return ui:CatalogueNotify('rouge', ERRORS[r.data] or ('Achat impossible (%s)'):format(tostring(r.data))) end
      closeShowroom()
      if r.data.netId then notify('VERT', ('Véhicule acheté : plaque %s. Bonne route !'):format(r.data.plate))
      else notify('VERT', ('Véhicule acheté : plaque %s, rangé dans vos garages.'):format(r.data.plate)) end
    end)
  end
end)

-- ── Point d'accès (blip posé par main.lua) ───────────────────────────────────
CreateThread(function()
  while true do
    local sleep = 700
    local ped = PlayerPedId()
    if not menuOpen and not tryActive and not IsPedInAnyVehicle(ped, false) then
      local e = entrance()
      local d = #(GetEntityCoords(ped) - vector3(e.x, e.y, e.z))
      if d < 15.0 then
        sleep = 0
        DrawMarker(1, e.x, e.y, e.z - 1.0, 0, 0, 0, 0, 0, 0, 0.9, 0.9, 0.3, 255, 255, 255, 90, false, false, 2, false, nil, nil, false)
        if d < 2.0 and not ui:HasFocus() then
          BeginTextCommandDisplayHelp('STRING'); AddTextComponentSubstringPlayerName('~INPUT_CONTEXT~ Catalogue'); EndTextCommandDisplayHelp(0, false, false, -1)
          if IsControlJustPressed(0, 38) then openShowroom() end
        end
      end
    end
    Wait(sleep)
  end
end)

AddEventHandler('onResourceStop', function(res) if res == GetCurrentResourceName() then closeShowroom() end end)
