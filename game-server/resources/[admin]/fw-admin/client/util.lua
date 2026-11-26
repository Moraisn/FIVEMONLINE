-- Outils communs du menu staff. STATUT : écrit, non testé en jeu.
-- Le client n'est qu'une télécommande : chaque action est une RPC `staff.*` que fw-core autorise ou refuse.

Staff = Staff or {}
Staff.core = exports['fw-core']
Staff.ui = exports['fw-ui']
Staff.vui = exports['fw-vui']

local ERRORS = {
  NO_PERMISSION = 'Permission insuffisante.',
  TARGET_OFFLINE = 'Joueur déconnecté.',
  TARGET_PROTECTED = 'Action impossible sur un staff de grade égal ou supérieur.',
  NO_CHARACTER = "Ce joueur n'a pas de personnage chargé.",
  INVALID_DURATION = 'Durée invalide.',
  INVALID_AMOUNT = 'Montant invalide.',
  ALREADY_CLAIMED = 'Report déjà pris en charge.',
  REPORT_ALREADY_OPEN = 'Vous avez déjà un report en cours.',
  NOT_FOUND = 'Introuvable.',
  RATE_LIMITED = 'Trop de requêtes, patientez.',
  INSUFFICIENT_FUNDS = 'Solde insuffisant.',
}

--- Notification simple (présentation par défaut de Vision). Texte de confiance uniquement (HTML).
function Staff.Notify(color, text)
  Staff.ui:Notify({ type = color, content = text, duration = 5 })
end

--- Appel RPC staff : notifie l'erreur et renvoie nil en cas d'échec.
function Staff.Call(name, payload)
  local res = Staff.core:Rpc(name, payload or {})
  if not res.ok then
    Staff.Notify('ROUGE', ERRORS[res.data] or ('Erreur : ' .. tostring(res.data)))
    return nil
  end
  return res.data
end

--- Permission affichée (le serveur revérifie toujours).
function Staff.Can(perm)
  local me = LocalPlayer.state['fw:staff']
  if type(me) ~= 'table' or type(me.permissions) ~= 'table' then return false end
  for _, p in ipairs(me.permissions) do
    if p == '*' or p == perm then return true end
    if p:sub(-2) == '.*' and perm:sub(1, #p - 1) == p:sub(1, -2) then return true end
  end
  return false
end

--- Saisie texte (clavier natif GTA). Renvoie nil si annulé ou vide.
function Staff.Input(title, default, maxLength)
  AddTextEntry('FW_STAFF_INPUT', title)
  DisplayOnscreenKeyboard(1, 'FW_STAFF_INPUT', '', default or '', '', '', '', maxLength or 200)
  while UpdateOnscreenKeyboard() == 0 do
    DisableAllControlActions(0)
    Wait(0)
  end
  if UpdateOnscreenKeyboard() ~= 1 then return nil end
  local text = GetOnscreenKeyboardResult()
  if not text or text == '' then return nil end
  return text
end

--- Identifiant de requête (idempotence des ajustements d'argent).
function Staff.RequestId()
  return ('%x%x%x'):format(GetGameTimer(), math.random(0, 0xFFFFFF), GetPlayerServerId(PlayerId()))
end
