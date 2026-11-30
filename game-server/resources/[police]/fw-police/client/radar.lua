-- Radar uniquement pendant la recherche : unités réseau et dernière zone connue par la police.
local radar = nil
local zone = nil
local zoneKey = nil
local blips = {}
local function clear()
  if zone then RemoveBlip(zone) end
  zone, zoneKey = nil, nil
  for _, blip in pairs(blips) do RemoveBlip(blip) end
  blips = {}
end
RegisterNetEvent('fw:police:radar', function(data)
  radar = data
  if not data then clear() end
end)
CreateThread(function()
  while true do
    if not radar or (tonumber(LocalPlayer.state['fw:wanted']) or 0) <= 0 then
      clear()
    else
      local c = radar.center
      if c then
        local key = ('%.0f:%.0f:%d'):format(c.x, c.y, radar.radius)
        if key ~= zoneKey then
          if zone then RemoveBlip(zone) end
          zone = AddBlipForRadius(c.x, c.y, GetEntityCoords(PlayerPedId()).z, radar.radius + 0.0)
          zoneKey = key
          SetBlipAlpha(zone, 70)
        end
        SetBlipColour(zone, radar.searching and 3 or 1)
      end
      local keep = {}
      for _, netId in ipairs(radar.units or {}) do
        if NetworkDoesEntityExistWithNetworkId(netId) then
          local entity = NetworkGetEntityFromNetworkId(netId)
          if DoesEntityExist(entity) and not IsEntityDead(entity) then
            -- Voiture en poursuite, agents à pied : éviter trois icônes superposées.
            local visible = IsEntityAVehicle(entity) or (IsEntityAPed(entity) and not IsPedInAnyVehicle(entity, false))
            if visible then
              keep[netId] = true
              if not blips[netId] then
                local b = AddBlipForEntity(entity)
                SetBlipSprite(b, IsEntityAVehicle(entity) and 56 or 1)
                SetBlipColour(b, 3)
                SetBlipScale(b, 0.75)
                SetBlipAsShortRange(b, false)
                ShowHeadingIndicatorOnBlip(b, true)
                if IsEntityAPed(entity) then SetBlipShowCone(b, true) end
                BeginTextCommandSetBlipName('STRING')
                AddTextComponentSubstringPlayerName('Police — recherche')
                EndTextCommandSetBlipName(b)
                blips[netId] = b
              end
            end
          end
        end
      end
      for id, b in pairs(blips) do if not keep[id] then RemoveBlip(b); blips[id] = nil end end
    end
    Wait(500)
  end
end)
AddEventHandler('onResourceStop', function(name)
  if name == GetCurrentResourceName() then clear() end
end)
