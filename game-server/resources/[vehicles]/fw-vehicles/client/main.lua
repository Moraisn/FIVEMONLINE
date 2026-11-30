-- Véhicules côté client : garages (écran fw-ui), rangement, verrouillage ; concession dans dealer.lua (catalogue Vision), rangement, verrouillage (U).
-- Le client ne fait que demander : fw-core vérifie distances, propriété (personnelle / crew), paiement, anti-duplication.
-- Lieux et catalogue : GlobalState `fw:cfg:vehicles` (Gestion → Véhicules). STATUT : écrit, non testé en jeu.

local core = exports['fw-core']

local cfg = { dealer = nil, garages = {}, catalogue = {} }
local blips = {}
local busy = false

local ERRORS = {
  NOT_AT_DEALER = 'Vous devez être à la concession.', NOT_FOR_SALE = 'Ce modèle n’est plus en vente.', INSUFFICIENT_FUNDS = 'Fonds insuffisants.',
  NO_PERMISSION = 'Votre grade ne le permet pas.', OVER_TX_LIMIT = 'Montant au-dessus de votre plafond par achat.', OVER_DAILY_LIMIT = 'Plafond journalier atteint.',
  NEEDS_APPROVAL = 'Achat trop important : une validation du crew sera nécessaire (bientôt disponible).', NOT_IN_CREW = 'Vous n’avez pas de crew.',
  ALREADY_OUT = 'Ce véhicule est déjà sorti.', NOT_AT_GARAGE = 'Vous devez être à un garage.', VEHICLE_IMPOUNDED = 'Véhicule en fourrière.',
  VEHICLE_DESTROYED = 'Véhicule détruit.', NOT_OWNED = 'Ce véhicule ne vous appartient pas.', PLATE_MISMATCH = 'Plaque incorrecte.', NOT_IN_VEHICLE = 'Montez dans le véhicule.',
  SPAWN_FAILED = 'Sortie impossible, réessayez.', TOO_FAR = 'Trop loin du véhicule.', CONFLICT_RETRY = 'Réessayez.', RATE_LIMITED = 'Doucement…',
}

local function notify(key, data)
  data = data or {}
  data.kind = data.kind or 'money'
  data.key = key
  TriggerEvent('fw:notify', data)
end

local function call(name, payload)
  local res = core:Rpc(name, payload or {})
  if not res.ok then notify('vehicle.error', { kind = 'error', reason = ERRORS[res.data] or tostring(res.data) }) end
  return res
end

local function requestId()
  return ('%x%x%x'):format(GetGameTimer(), math.random(0, 0xFFFFFF), GetPlayerServerId(PlayerId()))
end

local function vec(p) return vector3(p.x, p.y, p.z) end

local function help(text)
  BeginTextCommandDisplayHelp('STRING')
  AddTextComponentSubstringPlayerName(text)
  EndTextCommandDisplayHelp(0, false, false, -1)
end

-- ── Configuration et blips ──────────────────────────────────────────────────
local function addBlip(p, sprite, colour, label)
  local b = AddBlipForCoord(p.x, p.y, p.z)
  SetBlipSprite(b, sprite)
  SetBlipColour(b, colour)
  SetBlipScale(b, 0.8)
  SetBlipAsShortRange(b, true)
  BeginTextCommandSetBlipName('STRING')
  AddTextComponentSubstringPlayerName(label)
  EndTextCommandSetBlipName(b)
  blips[#blips + 1] = b
end

local function applyCfg(value)
  for _, b in ipairs(blips) do RemoveBlip(b) end
  blips = {}
  cfg = type(value) == 'table' and value or { garages = {}, catalogue = {} }
  addBlip(cfg.dealer or { x = -56.7, y = -1096.6, z = 26.4 }, 326, 3, 'Concession')
  for _, g in ipairs(cfg.garages or {}) do addBlip(g.access, 357, 3, g.label) end
end
applyCfg(GlobalState['fw:cfg:vehicles'])
AddStateBagChangeHandler('fw:cfg:vehicles', 'global', function(_, _, value) applyCfg(value) end)

-- ── Boucle : concession, garages, rangement ─────────────────────────────────
CreateThread(function()
  while true do
    local sleep = 600
    local ped = PlayerPedId()
    local me = GetEntityCoords(ped)
    local inVeh = IsPedInAnyVehicle(ped, false)
    for _, g in ipairs(cfg.garages or {}) do
      local d = #(me - vec(g.access))
      if not inVeh and d < (g.radius or 6) then
        sleep = 0
        help(('~INPUT_CONTEXT~ %s'):format(g.label))
        if IsControlJustPressed(0, 38) and not busy and not exports['fw-ui']:HasFocus() then
          exports['fw-ui']:GarageScreen({ garage = { id = g.id, label = g.label } })
        end
      elseif inVeh and d < 20.0 and GetPedInVehicleSeat(GetVehiclePedIsIn(ped, false), -1) == ped then
        local tag = Entity(GetVehiclePedIsIn(ped, false)).state['fw:veh']
        if tag then
          sleep = 0
          help('~INPUT_CONTEXT~ Ranger le véhicule')
          if IsControlJustPressed(0, 38) and not busy then
            CreateThread(function()
              busy = true
              local res = call('vehicle.store')
              busy = false
              if res.ok then notify('vehicle.stored', { garage = res.data.garage }) end
            end)
          end
        end
      end
    end
    Wait(sleep)
  end
end)

-- ── Verrouillage (U) : véhicule possédé le plus proche ──────────────────────
RegisterCommand('+fw_vehicle_lock', function()
  if busy then return end
  local me = GetEntityCoords(PlayerPedId())
  local best, bestD = nil, 12.0
  for _, veh in ipairs(GetGamePool('CVehicle')) do
    if Entity(veh).state['fw:veh'] then
      local d = #(GetEntityCoords(veh) - me)
      if d < bestD then best, bestD = veh, d end
    end
  end
  if not best then return end
  CreateThread(function()
    busy = true
    local res = call('vehicle.lock', { netId = NetworkGetNetworkIdFromEntity(best) })
    busy = false
    if res.ok then
      SetVehicleLights(best, 2) Wait(150) SetVehicleLights(best, 0)
      notify('vehicle.lock', { kind = 'crew', locked = res.data.locked })
    end
  end)
end, false)
RegisterCommand('-fw_vehicle_lock', function() end, false)
RegisterKeyMapping('+fw_vehicle_lock', 'Verrouiller / déverrouiller son véhicule', 'keyboard', 'U')

-- Assurance à distance (comme l'appel à l'assureur de GTA Online) : écran garage sans sortie possible.
RegisterCommand('assurance', function()
  if exports['fw-ui']:HasFocus() then return end
  exports['fw-ui']:GarageScreen({})
end, false)
