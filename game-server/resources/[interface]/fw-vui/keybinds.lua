local function Keybind(key, command, name, callback)
    Wait(150)
    RegisterCommand("+vui_" .. command, callback, false)
    RegisterKeyMapping("+vui_" .. command, name, "keyboard", key)
end

-- Handler unifié appelé par toutes les touches de fermeture (Backspace/ESC/autre)
-- Debounce : évite double-fire (keybind + IsDisabledControlJustPressed même touche).
local lastBackAt = 0
local function vuiBackAction(origin)
    local now = GetGameTimer()
    if (now - lastBackAt) < 80 then
        return
    end
    lastBackAt = now
    if not VUI_CurrentMenu then return end
    if VUI_CurrentMenu.parent then
        VUI_Navigating = true
        local parent = VUI_CurrentMenu.parent
        VUI_CurrentMenu.close()
        VUI_CurrentMenu = parent
        VUI_CurrentMenu.open()
        VUI_Navigating = false
    else
        VUI_CurrentMenu.close()
        VUI_CurrentMenu = nil
    end
end

-- Add a keybind on left arrow
Keybind("left", "menu_left", "Menu Left", function()
    if not VUI_CurrentMenu then return end
    SendNUIMessage({
        action = "vui:menu:left"
    })
end)

-- Add a keybind on right arrow
Keybind("right", "menu_right", "Menu Right", function()
    if not VUI_CurrentMenu then return end
    SendNUIMessage({
        action = "vui:menu:right"
    })
end)

-- Add a keybind on enter key
Keybind("return", "menu_click_item", "Menu Click item", function()
    if not VUI_CurrentMenu then return end
    SendNUIMessage({
        action = "vui:menu:click"
    })
end)

-- Keybind officiel (Backspace par défaut, configurable dans FiveM settings)
Keybind("back", "menu_back", "Menu Back", function() vuiBackAction("keybind") end)

-- ─── Boucle d'input unique démarrée à l'ouverture du menu, coupée à la fermeture
-- Avant v1 : 3 threads while true en permanence (même sans menu ouvert).
-- Avant v2 : 0 thread quand aucun menu actif, mais 3 threads while-true au Wait(0)
-- pendant qu'un menu est ouvert (1 par direction + 1 ESC).
-- Maintenant : 1 SEUL thread Wait(0) qui gère ESC/Backspace + arrow up + arrow down.
-- 3× moins de coroutines à resume par frame, même boulot. Token monotone bump à
-- chaque start ET chaque stop : invalide tout thread d'un cycle précédent
-- immédiatement, pas de race possible entre close→open rapides (sub-menu nav).
local loopsRunning = false
local currentToken = 0

local function startKeybindLoops()
    if loopsRunning then return end
    loopsRunning = true
    currentToken = currentToken + 1
    local myToken = currentToken

    CreateThread(function()
        local timerUp, timerDown = 0, 0
        while loopsRunning and currentToken == myToken do
            if not VUI_CurrentMenu then
                Wait(50)
            else
                DisableControlAction(0, 200, true)
                DisableControlAction(0, 177, true)
                DisableControlAction(0, 202, true)

                if IsDisabledControlJustPressed(0, 200) then vuiBackAction("ESC") end
                if IsDisabledControlJustPressed(0, 177) or IsDisabledControlJustPressed(0, 202) then vuiBackAction("BACK-native") end

                if IsControlJustPressed(0, 172) or IsDisabledControlJustPressed(0, 172) then
                    SendNUIMessage({ action = "vui:menu:up" })
                end
                if IsControlJustPressed(0, 173) or IsDisabledControlJustPressed(0, 173) then
                    SendNUIMessage({ action = "vui:menu:down" })
                end

                if IsControlPressed(0, 172) or IsDisabledControlPressed(0, 172) then
                    timerUp = timerUp + 1
                    if timerUp > 15 then
                        SendNUIMessage({ action = "vui:menu:up" })
                        Wait(50)
                    end
                else
                    timerUp = 0
                end

                if IsControlPressed(0, 173) or IsDisabledControlPressed(0, 173) then
                    timerDown = timerDown + 1
                    if timerDown > 20 then
                        SendNUIMessage({ action = "vui:menu:down" })
                        Wait(50)
                    end
                else
                    timerDown = 0
                end

                Wait(0)
            end
        end
    end)
end

local function stopKeybindLoops()
    loopsRunning = false
    -- Bump token au stop aussi : si un nouveau menu ouvre dans la même frame
    -- (cas sub-menu close→open), startKeybindLoops bumpera encore et le token
    -- restera unique au nouveau cycle. Tout thread d'un cycle précédent encore
    -- en vie (entre 2 Wait) verra loopsRunning=false OU token mismatch et exit.
    currentToken = currentToken + 1
end

-- Exposé globalement pour vui.lua (chargé après — voir fxmanifest)
_G.VUI_StartKeybindLoops = startKeybindLoops
_G.VUI_StopKeybindLoops = stopKeybindLoops
