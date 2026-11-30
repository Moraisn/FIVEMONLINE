-- Propriétés côté monde (D-120) : blips, marqueurs aux portes, porte intérieure. Les écrans (agence immobilière,
-- panneau intérieur, tableau des braquages) sont dans fw-ui (src/properties) ; plus aucun menu VUI ici.
-- Agence aussi accessible partout : commande /immobilier (achat à distance, comme sur le site de GTA Online).
-- STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local ui = exports['fw-ui']

local cfg = { list = {} }
local owned = {}
local insideInfo = nil
local blips = {}

local BLIP = { house = { 40, 2 }, apartment = { 475, 3 }, hideout = { 492, 1 }, bunker = { 557, 5 }, lab = { 499, 27 }, arcade = { 740, 38 }, garage = { 357, 3 } }

local function help(text) BeginTextCommandDisplayHelp('STRING'); AddTextComponentSubstringPlayerName(text); EndTextCommandDisplayHelp(0, false, false, -1) end
local function money(n) return (tostring(math.floor(n or 0)):reverse():gsub('(%d%d%d)', '%1 '):reverse():gsub('^ ', '')) .. ' $' end
local function vec(p) return vector3(p.x, p.y, p.z) end

local function refreshOwned()
  local r = core:Rpc('property.mine', {})
  if r.ok then owned = r.data end
end
local function ownedOf(key)
  for _, o in ipairs(owned) do if o.catalogKey == key then return o end end
  return nil
end
local function isOwned(key) return ownedOf(key) ~= nil end

local function applyCfg(v)
  for _, b in ipairs(blips) do RemoveBlip(b) end
  blips = {}
  cfg = type(v) == 'table' and v or { list = {} }
  for _, p in ipairs(cfg.list or {}) do
    if p.enabled and p.entrance then
      local b = AddBlipForCoord(p.entrance.x, p.entrance.y, p.entrance.z)
      local s = BLIP[p.type] or { 40, 0 }
      SetBlipSprite(b, s[1]); SetBlipColour(b, s[2]); SetBlipScale(b, 0.7); SetBlipAsShortRange(b, true)
      BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName(p.label); EndTextCommandSetBlipName(b)
      blips[#blips + 1] = b
    end
  end
end
applyCfg(GlobalState['fw:cfg:properties'])
AddStateBagChangeHandler('fw:cfg:properties', 'global', function(_, _, v) applyCfg(v) end)
AddEventHandler('fw:client:spawned', function() CreateThread(refreshOwned) end)

RegisterNetEvent('fw:property:inside', function(i)
  insideInfo = type(i) == 'table' and i or nil
  CreateThread(refreshOwned)
end)

-- Agence à distance.
RegisterCommand('immobilier', function()
  if ui:HasFocus() then return end
  CreateThread(refreshOwned)
  ui:PropertyScreen('agency', {})
end, false)
RegisterKeyMapping('immobilier', 'Agence immobilière', 'keyboard', '')

CreateThread(function()
  while true do
    local sleep = 700
    local ped = PlayerPedId()
    local me = GetEntityCoords(ped)
    if insideInfo then
      local e = vec(insideInfo.exit)
      local d = #(me - e)
      if d < 10.0 then
        sleep = 0
        DrawMarker(1, e.x, e.y, e.z - 1.0, 0, 0, 0, 0, 0, 0, 0.9, 0.9, 0.3, 242, 240, 234, 90, false, false, 2, false, nil, nil, false)
        if d < 2.0 and not ui:HasFocus() then
          help(('~INPUT_CONTEXT~ %s~n~Propriété n° %s'):format(insideInfo.label or 'Propriété', tostring(insideInfo.ownedId or '?')))
          if IsControlJustPressed(0, 38) then
            local catalogKey = nil
            for _, o in ipairs(owned) do if o.id == insideInfo.ownedId then catalogKey = o.catalogKey end end
            ui:PropertyScreen('interior', { info = { ownedId = insideInfo.ownedId, label = insideInfo.label, type = insideInfo.type, stash = insideInfo.stash,
              heists = insideInfo.heists, board = insideInfo.board, catalogKey = catalogKey } })
          end
        end
      end
    elseif not IsPedInAnyVehicle(ped, false) then
      for _, p in ipairs(cfg.list or {}) do
        if p.enabled and p.entrance then
          local d = #(me - vec(p.entrance))
          if d < 12.0 then
            sleep = 0
            DrawMarker(1, p.entrance.x, p.entrance.y, p.entrance.z - 1.0, 0, 0, 0, 0, 0, 0, 0.9, 0.9, 0.3, 255, 61, 110, 110, false, false, 2, false, nil, nil, false)
            if d < 2.0 and not ui:HasFocus() then
              local mine = ownedOf(p.id)
              -- Numéro de la propriété affiché à son propriétaire (identifiant utilisé par le staff, ex. /descente).
              help(mine and ('~INPUT_CONTEXT~ %s~n~Propriété n° %d'):format(p.label, mine.id) or ('~INPUT_CONTEXT~ %s — %s'):format(p.label, money(p.price)))
              if IsControlJustPressed(0, 38) then
                CreateThread(refreshOwned)
                ui:PropertyScreen('agency', { focus = p.id, atDoor = p.id })
              end
            end
          end
        end
      end
    end
    Wait(sleep)
  end
end)
