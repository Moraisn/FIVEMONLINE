-- Herse des barrages de police (D-129) : crève les pneus du véhicule que CE joueur conduit (seul le client
-- propriétaire peut le faire). Vérifié seulement quand on est recherché et en voiture : aucun coût sinon.
-- STATUT : écrit, non testé en jeu.
local SPIKE = joaat('p_ld_stinger_s')
local WHEELS = { 0, 1, 4, 5 }
local done = {}

CreateThread(function()
  while true do
    local sleep = 1000
    if (tonumber(LocalPlayer.state['fw:wanted']) or 0) > 0 then
      local ped = PlayerPedId()
      local veh = GetVehiclePedIsIn(ped, false)
      if veh ~= 0 and GetPedInVehicleSeat(veh, -1) == ped then
        sleep = 200
        local pos = GetEntityCoords(veh)
        for _, obj in ipairs(GetGamePool('CObject')) do
          if GetEntityModel(obj) == SPIKE and not done[obj] and #(GetEntityCoords(obj) - pos) < 4.5 and Entity(obj).state['fw:stinger'] then
            done[obj] = true
            for _, w in ipairs(WHEELS) do SetVehicleTyreBurst(veh, w, true, 1000.0) end
          end
        end
      end
    else
      if next(done) then done = {} end
    end
    Wait(sleep)
  end
end)
