-- Banque (écran repris de Vision) aux agences : compte personnel, compte du crew, dépôt, retrait, virement par IBAN.
-- Les données et les mouvements viennent de fw-core (bank.screen, bank.deposit/withdraw/transferIban, crew.deposit/withdraw) :
-- ce fichier n'affiche que ce que le serveur renvoie. STATUT : écrit, non testé en jeu.

local core = exports['fw-core']
local open = false
local account = 'player' -- 'player' | 'business' (crew)
local locations = {}

local ERRORS = {
  NOT_AT_BANK = 'Vous devez être dans une agence.', INSUFFICIENT_FUNDS = 'Fonds insuffisants.', INVALID_IBAN = 'IBAN invalide.',
  UNKNOWN_IBAN = 'Aucun compte pour cet IBAN.', CANNOT_TARGET_SELF = 'Impossible de vous virer de l’argent.', NO_PERMISSION = 'Votre grade ne le permet pas.',
  OVER_TX_LIMIT = 'Montant au-dessus de votre plafond.', OVER_DAILY_LIMIT = 'Plafond journalier atteint.', RATE_LIMITED = 'Doucement…',
}

local function requestId()
  return ('%x%x%x'):format(GetGameTimer(), math.random(0, 0xFFFFFF), GetPlayerServerId(PlayerId()))
end

local function fail(code)
  TriggerEvent('fw:notify', { kind = 'error', key = 'bank.error', reason = ERRORS[code] or tostring(code) })
end

local function render(visible)
  local r = core:Rpc('bank.screen', {})
  if not r.ok then fail(r.data); return false end
  local d = r.data
  local crew = type(d.crew) == 'table' and d.crew or nil
  if account == 'business' and not crew then account = 'player' end
  local onCrew = account == 'business'
  local view = onCrew and crew or d
  SendNUIMessage({ action = 'nui:banking:visible', data = {
    visible = visible,
    navBar = { visible = true, name = d.name, isBoss = false, mugshot = '', current = view.iban, type = onCrew and '' or 'player',
      accounts = crew and { { type = 'business', label = crew.label, iban = crew.iban } } or {} },
    myAccount = { visible = true, type = 'account', society = onCrew, bank = view.bank, limit = 20,
      card = { number = view.iban, date = '', name = onCrew and crew.label or d.name },
      maxAmount = tostring(onCrew and view.bank or math.max(d.cash, d.bank)), isPremium = false, isPremiumPlus = false },
    statistiques = { visible = true, history = view.weeklyStats or {} },
    transfer = { visible = not onCrew },
    transactions = { visible = true, history = view.transactions or {} },
  } })
  return true
end

local function setOpen(state)
  if open == state then return end
  if state then
    account = 'player'
    if not render(true) then return end
    open = true
    FWUI.Open('banking', { cursor = true })
    TriggerScreenblurFadeIn(500)
  else
    open = false
    SendNUIMessage({ action = 'nui:banking:visible', data = { visible = false, navBar = {}, myAccount = {}, statistiques = {}, transfer = {}, transactions = {} } })
    FWUI.Close('banking')
    TriggerScreenblurFadeOut(500)
  end
end

AddEventHandler('fw-ui:closed', function(id)
  if id == 'banking' and open then
    open = false
    SendNUIMessage({ action = 'nui:banking:visible', data = { visible = false, navBar = {}, myAccount = {}, statistiques = {}, transfer = {}, transactions = {} } })
    TriggerScreenblurFadeOut(500)
  end
end)

local function act(fn)
  CreateThread(function()
    local r = fn()
    if r and not r.ok then fail(r.data) end
    if open then render(true) end
  end)
end

local function amountOf(v) local n = math.floor(tonumber(v) or 0) return n > 0 and n or nil end

local handlers = {
  ['nui:banking:close'] = function() setOpen(false) end,
  ['nui:banking:account'] = function(data)
    account = data == 'business' and 'business' or 'player'
    act(function() return nil end)
  end,
  ['nui:banking:deposit'] = function(data)
    local n = amountOf(data)
    if not n then return end
    act(function()
      if account == 'business' then return core:Rpc('crew.deposit', { amount = n, requestId = requestId() }) end
      return core:Rpc('bank.deposit', { amount = n, requestId = requestId() })
    end)
  end,
  ['nui:banking:withdraw'] = function(data)
    local n = amountOf(data)
    if not n then return end
    act(function()
      if account == 'business' then return core:Rpc('crew.withdraw', { amount = n, requestId = requestId() }) end
      return core:Rpc('bank.withdraw', { amount = n, requestId = requestId() })
    end)
  end,
  ['nui:banking:transfer'] = function(data)
    if type(data) ~= 'table' then return end
    local n = amountOf(data.montant)
    if not n or type(data.iban) ~= 'string' then return end
    act(function() return core:Rpc('bank.transferIban', { iban = data.iban:sub(1, 20), amount = n, requestId = requestId() }) end)
  end,
}

for name, fn in pairs(handlers) do
  RegisterNUICallback(name, function(data, cb)
    cb(true)
    fn(data)
  end)
end

-- ── Agences (positions du serveur) ───────────────────────────────────────────
AddEventHandler('fw:client:spawned', function()
  CreateThread(function()
    local r = core:Rpc('bank.locations', {})
    if not r.ok then return end
    locations = r.data
    for _, p in ipairs(locations) do
      local b = AddBlipForCoord(p.x, p.y, p.z)
      SetBlipSprite(b, 108)
      SetBlipColour(b, 2)
      SetBlipScale(b, 0.75)
      SetBlipAsShortRange(b, true)
      BeginTextCommandSetBlipName('STRING')
      AddTextComponentSubstringPlayerName('Banque')
      EndTextCommandSetBlipName(b)
    end
  end)
end)

CreateThread(function()
  while true do
    local wait = 1000
    if not open then
      local me = GetEntityCoords(PlayerPedId())
      for _, p in ipairs(locations) do
        local d = #(me - vector3(p.x, p.y, p.z))
        if d < 12.0 then
          wait = 0
          BeginTextCommandDisplayHelp('STRING')
          AddTextComponentSubstringPlayerName('~INPUT_CONTEXT~ Banque')
          EndTextCommandDisplayHelp(0, false, false, -1)
          if IsControlJustReleased(0, 38) and not FWUI.HasFocus() then CreateThread(function() setOpen(true) end) end
          break
        end
      end
    end
    Wait(wait)
  end
end)
