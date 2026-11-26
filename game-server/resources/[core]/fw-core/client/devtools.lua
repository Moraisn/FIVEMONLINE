-- Commandes de développement pour tester le core en jeu AVANT l'interface.
-- Actives uniquement si la convar répliquée fw_env vaut "development".
-- Elles n'ont AUCUN privilège : elles appellent les mêmes RPC que l'interface, validées par le serveur.

if GetConvar('fw_env', 'production') ~= 'development' then return end

local function rid()
  return ('%x%x%x'):format(GetGameTimer(), math.random(0, 0xFFFFFF), math.random(0, 0xFFFFFF))
end

local function show(label, res)
  local data = res.data
  if type(data) == 'table' then data = json.encode(data) end
  print(('[fw-dev] %s → %s %s'):format(label, res.ok and 'OK' or 'ERREUR', tostring(data)))
  TriggerEvent('chat:addMessage', { args = { 'fw-dev', ('%s: %s %s'):format(label, res.ok and 'OK' or 'ERR', tostring(data)) } })
end

local function run(fn) CreateThread(fn) end

RegisterCommand('fwcreate', function(_, args)
  run(function()
    local model = args[3] == 'f' and 'mp_f_freemode_01' or 'mp_m_freemode_01'
    local res = FW.Rpc('character.create', { firstName = args[1] or '', lastName = args[2] or '', appearance = FW.Appearance.Default(model) })
    show('character.create', res)
    if res.ok then TriggerEvent('fw:client:characterCreated', res.data.id) end
  end)
end, false)

local simple = {
  fwbal = function() return 'bank.balances', {} end,
  fwhist = function() return 'bank.history', {} end,
  fwdep = function(a) return 'bank.deposit', { amount = tonumber(a[1]), requestId = rid() } end,
  fwwd = function(a) return 'bank.withdraw', { amount = tonumber(a[1]), requestId = rid() } end,
  fwpay = function(a) return 'bank.transfer', { target = tonumber(a[1]), amount = tonumber(a[2]), requestId = rid() } end,
  fwgive = function(a) return 'cash.give', { target = tonumber(a[1]), amount = tonumber(a[2]), requestId = rid() } end,
  fwcrew = function() return 'crew.info', {} end,
  fwcrewcreate = function(a) return 'crew.create', { name = table.concat(a, ' ', 2), tag = a[1] or '', requestId = rid() } end,
  fwinvite = function(a) return 'crew.invite', { target = tonumber(a[1]) } end,
  fwinvites = function() return 'crew.invitations', {} end,
  fwaccept = function(a) return 'crew.respond', { invitationId = tonumber(a[1]), accept = true } end,
  fwdecline = function(a) return 'crew.respond', { invitationId = tonumber(a[1]), accept = false } end,
  fwleave = function() return 'crew.leave', {} end,
  fwkick = function(a) return 'crew.kick', { characterId = tonumber(a[1]) } end,
  fwrole = function(a) return 'crew.setRole', { characterId = tonumber(a[1]), roleId = tonumber(a[2]) } end,
  fwlead = function(a) return 'crew.transferLeadership', { characterId = tonumber(a[1]) } end,
  fwcrewbank = function() return 'crew.bank', {} end,
  fwcrewdep = function(a) return 'crew.deposit', { amount = tonumber(a[1]), requestId = rid() } end,
  fwcrewwd = function(a) return 'crew.withdraw', { amount = tonumber(a[1]), requestId = rid() } end,
  fwapprovals = function() return 'crew.approvals', {} end,
  fwvote = function(a) return 'crew.vote', { approvalId = tonumber(a[1]), vote = a[2] == 'no' and 'reject' or 'approve' } end,
}

for command, build in pairs(simple) do
  RegisterCommand(command, function(_, args)
    run(function()
      local name, payload = build(args)
      show(name, FW.Rpc(name, payload))
    end)
  end, false)
end

RegisterNetEvent('fw:notify', function(n)
  print(('[fw-dev] notification %s'):format(json.encode(n)))
  TriggerEvent('chat:addMessage', { args = { 'fw', json.encode(n) } })
end)

print('[fw-dev] commandes : /fwcreate /fwbal /fwdep /fwwd /fwpay /fwgive /fwcrew /fwcrewcreate TAG Nom /fwinvite /fwinvites /fwaccept /fwleave /fwkick /fwrole /fwlead /fwcrewbank /fwcrewdep /fwcrewwd /fwapprovals /fwvote')
