-- Ateliers (Los Santos Customs, D-122) : blips, zone d'entrée en véhicule, inventaire des pièces disponibles pour
-- ce modèle (nombre et noms : seul le jeu les connaît), puis ouverture de l'écran fw-ui. Prix et paiement : serveur.
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local ui = exports['fw-ui']

local cfg = { enabled = false, shops = {} }
local blips = {}
local busy = false

local SLOTS = { { 11, 'engine' }, { 12, 'brakes' }, { 13, 'transmission' }, { 15, 'suspension' }, { 16, 'armour' }, { 0, 'spoiler' },
  { 1, 'frontBumper' }, { 2, 'rearBumper' }, { 3, 'skirts' }, { 4, 'exhaust' }, { 6, 'grille' }, { 7, 'hood' }, { 8, 'fenders' },
  { 10, 'roof' }, { 14, 'horn' }, { 23, 'wheels' } }

local ERRORS = { NOT_AT_SHOP = 'Entrez dans l’atelier avec le véhicule.', NOT_IN_VEHICLE = 'Montez dans votre véhicule.', NOT_DRIVER = 'Prenez le volant.',
  NOT_OWNED = 'Ce véhicule ne vous appartient pas.', NO_PERMISSION = 'Votre grade ne le permet pas.', CUSTOMS_CLOSED = 'Les ateliers sont fermés.', RATE_LIMITED = 'Doucement…' }

local function help(text) BeginTextCommandDisplayHelp('STRING'); AddTextComponentSubstringPlayerName(text); EndTextCommandDisplayHelp(0, false, false, -1) end
local function vec(p) return vector3(p.x, p.y, p.z) end

local function applyCfg(v)
  for _, b in ipairs(blips) do RemoveBlip(b) end
  blips = {}
  cfg = type(v) == 'table' and v or { enabled = false, shops = {} }
  if not cfg.enabled then return end
  for _, s in ipairs(cfg.shops or {}) do
    local b = AddBlipForCoord(s.position.x, s.position.y, s.position.z)
    SetBlipSprite(b, 72); SetBlipColour(b, 0); SetBlipScale(b, 0.8); SetBlipAsShortRange(b, true)
    BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName(s.label); EndTextCommandSetBlipName(b)
    blips[#blips + 1] = b
  end
end
applyCfg(GlobalState['fw:cfg:customs'])
AddStateBagChangeHandler('fw:cfg:customs', 'global', function(_, _, v) applyCfg(v) end)

local function label(veh, slot, i)
  local l = GetModTextLabel(veh, slot, i)
  local t = l and l ~= '' and GetLabelText(l) or 'NULL'
  return t ~= 'NULL' and t or nil
end

--- Pièces disponibles sur ce véhicule : { key = { count, names[] } }.
local function options(veh)
  SetVehicleModKit(veh, 0)
  local out = {}
  for _, s in ipairs(SLOTS) do
    local n = GetNumVehicleMods(veh, s[1])
    if n > 0 then
      local names = {}
      for i = 0, math.min(n, 60) - 1 do names[#names + 1] = label(veh, s[1], i) or '' end
      out[s[2]] = { count = math.min(n, 60), names = names }
    end
  end
  return out
end

local function open(veh)
  busy = true
  local r = core:Rpc('customs.open', {})
  busy = false
  if not r.ok then
    ui:Notify({ type = 'ROUGE', content = ERRORS[r.data] or ('Atelier indisponible (%s)'):format(tostring(r.data)), duration = 4 })
    return
  end
  ui:CustomsScreen({ server = r.data, options = options(veh), netId = NetworkGetNetworkIdFromEntity(veh) })
end

CreateThread(function()
  while true do
    local sleep = 800
    if cfg.enabled then
      local ped = PlayerPedId()
      local veh = GetVehiclePedIsIn(ped, false)
      if veh ~= 0 and GetPedInVehicleSeat(veh, -1) == ped and Entity(veh).state['fw:veh'] then
        local me = GetEntityCoords(veh)
        for _, s in ipairs(cfg.shops or {}) do
          local d = #(me - vec(s.position))
          if d < 40.0 then
            sleep = 0
            DrawMarker(1, s.position.x, s.position.y, s.position.z - 1.0, 0, 0, 0, 0, 0, 0, 4.0, 4.0, 0.4, 61, 255, 177, 70, false, false, 2, false, nil, nil, false)
            if d < (s.radius or 8) and not ui:HasFocus() then
              help('~INPUT_CONTEXT~ ' .. s.label)
              if IsControlJustPressed(0, 38) and not busy then CreateThread(function() open(veh) end) end
            end
          end
        end
      end
    end
    Wait(sleep)
  end
end)
