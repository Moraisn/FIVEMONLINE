-- Enregistrement des applications personnalisées LB Phone.
-- API : exports["lb-phone"]:AddCustomApp({...}) — https://docs.lbscripts.com/phone/custom-apps/
-- STATUT : squelette, UI non construite (ui/dist absent), non testé. Désactivé tant que lb-phone n'est pas démarré.

local APPS = {
  { identifier = 'fw-crew',     name = 'Crew',     description = 'Gestion de votre organisation' },
  { identifier = 'fw-business', name = 'Business', description = 'Entreprises, production, stocks' },
  { identifier = 'fw-bank',     name = 'Banque',   description = 'Comptes personnel et collectif' },
}

local function register()
  for _, app in ipairs(APPS) do
    local ok, err = exports['lb-phone']:AddCustomApp({
      identifier = app.identifier,
      name = app.name,
      description = app.description,
      developer = 'fw',
      defaultApp = true,
      ui = GetCurrentResourceName() .. '/ui/dist/index.html',
    })
    if not ok then print(('[fw-phone-bridge] AddCustomApp %s : %s'):format(app.identifier, tostring(err))) end
  end
end

CreateThread(function()
  if GetResourceState('lb-phone') ~= 'started' then
    print('[fw-phone-bridge] lb-phone absent : applications non enregistrées')
    return
  end
  Wait(500) -- recommandation de la documentation LB Phone
  register()
end)
