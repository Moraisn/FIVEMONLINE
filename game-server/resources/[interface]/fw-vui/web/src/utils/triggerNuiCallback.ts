import isDev from "./isDev.ts";

export default function triggerNuiCallback(action: string, data?: any) {
    if (isDev) return console.log(`[NUI] ${action}`, data);
    try {
        // @ts-ignore
        const resourceName = typeof GetParentResourceName === "function" ? GetParentResourceName() : null;
        if (!resourceName) return;
        fetch(`https://${resourceName}/${action}`, {
            method: "POST",
            body: JSON.stringify(data ?? {}),
            headers: { "Content-Type": "application/json; charset=UTF-8" },
        }).catch(() => {
            // Swallow fetch errors (Lua handler absent, NUI closing, network glitch)
        });
    } catch {
        // GetParentResourceName not available (dev/browser preview)
    }
}