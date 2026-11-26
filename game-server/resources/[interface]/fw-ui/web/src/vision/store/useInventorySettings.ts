import { create } from "zustand";

export type NotifDirection = "vertical" | "horizontal";
export type HudStatStyle = "circle" | "bar" | "bubble";
export type InventoryStyle = "grid" | "modern";

// ─── Color tokens (Niveau 1) ──────────────────────────────────────────────
// Tokens qui cascadent dans l'inventaire entier via des CSS vars.
// Garde la liste courte (UX) — chaque token doit avoir un impact visuel clair.
export type ThemeTokenName =
    | "panelBg"        // fond des panneaux player/target (header Objets + chest)
    | "cellBg"         // case vide
    | "cellBorder"     // bordure des cases
    | "cellHover"      // survol des cases / items
    | "itemBg"         // case occupée par un item
    | "accent"         // sélection / focus
    | "textPrimary"    // texte principal
    | "textDim"        // texte secondaire
    | "weightBar"      // barre de poids
    | "categoryBg"     // boutons catégorie inactifs (clés/armes/vêtements)
    | "searchBg"       // input de recherche dans la barre catégorie
    | "hudBg"          // bandeau argent + carte personnage du HUD latéral
    | "shortcutBg";    // bandeau raccourcis 1-5 + "Inventaire rapide"

export type ThemeColors = Record<ThemeTokenName, string>;

// ─── Custom CSS per component (Niveau 2) ───────────────────────────────────
// Texte CSS brut injecté par composant. L'utilisateur peut y mettre n'importe quoi
// (background gradient, border, box-shadow…). Sanitization basique au moment d'appliquer.
export type CustomCssComponent =
    | "panel"
    | "cell"
    | "item"
    | "header"
    | "hud"
    | "shortcut"
    | "money"
    | "weight";

export type CustomCssMap = Partial<Record<CustomCssComponent, string>>;

export interface PanelLayout {
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
}

// Style 2 — tokens spécifiques (cases ox_inventory-like). Si vide ("") → fallback
// sur les tokens globaux. Permet à l'user de finetuner le look style 2 séparément.
export type Style2TokenName =
    | "slot2Bg"            // fond de case
    | "slot2Border"        // bordure de case
    | "slot2HoverBg"       // hover/focus background
    | "slot2Accent"        // accent (selection, hover border)
    | "slot2WeightColor"   // texte du poids top-left
    | "slot2CountBg"       // fond du badge count top-right
    | "slot2CountText"     // texte du badge count
    | "slot2LabelColor"    // texte du label en pied
    | "slot2LabelBg"       // gradient bg du label
    | "slot2AmmoColor"     // couleur du tag munitions
    | "slot2AmmoBg"        // fond du tag munitions
    | "slot2DurabilityColor" // remplissage de la barre durabilité
    | "slot2RarityWeapon"  // glow rarité armes
    | "slot2RarityPremium" // glow rarité premium
    | "slot2RarityEvent";  // glow rarité événement

export type Style2Colors = Partial<Record<Style2TokenName, string>>;

export interface InventorySettings {
    categoryCycleKey: string;
    notifPosition: { right: number; bottom: number };
    notifDirection: NotifDirection;
    notifColorAdd: string;
    notifColorRemove: string;
    playerScale: number;
    targetScale: number;
    theme: ThemeColors;
    style2: Style2Colors;
    customCss: CustomCssMap;
    playerLayout: PanelLayout;
    targetLayout: PanelLayout;
    paperDollEnabled: boolean;
    hudStatStyle: HudStatStyle;
    hudColorWeight: string;
    hudColorThirst: string;
    hudColorHunger: string;
    inventoryStyle: InventoryStyle;
    hudFoodVisible: boolean;
}

const STORAGE_KEY = "vfw:inventory:settings";
export const SETTINGS_VERSION = 3;

const DEFAULT_THEME: ThemeColors = {
    panelBg: "#0b0e16",
    cellBg: "#00000059",       // noir alpha 0.35 (matche le radial-gradient original ~0.4)
    cellBorder: "#262934",
    cellHover: "#5e6cb6b3",    // marqueur — tant que le user n'y touche pas, le SCSS d'origine est utilisé
    itemBg: "#1f222b",
    accent: "#5e6cb6",
    textPrimary: "#ffffff",
    textDim: "#9aa0b3",
    weightBar: "#5e6cb6",
    categoryBg: "#00000066",   // marqueur pour le double layer rgba(0,0,0,0.4)
    searchBg: "#00000059",     // marqueur pour rgba(0,0,0,0.35)
    hudBg: "#00000099",        // marqueur pour le linear-gradient des bandeaux HUD
    shortcutBg: "#0000004d",   // marqueur pour le bandeau raccourcis 1-5
};

const DEFAULT_PANEL_LAYOUT: PanelLayout = { offsetX: 0, offsetY: 0, width: 492, height: 0 };

const DEFAULTS: InventorySettings = {
    categoryCycleKey: "",
    notifPosition: { right: 33, bottom: 400 },
    notifDirection: "vertical",
    notifColorAdd: "#33963c",
    notifColorRemove: "#bf1f1f",
    playerScale: 1,
    targetScale: 1,
    theme: { ...DEFAULT_THEME },
    style2: {},
    customCss: {},
    playerLayout: { ...DEFAULT_PANEL_LAYOUT },
    targetLayout: { ...DEFAULT_PANEL_LAYOUT },
    paperDollEnabled: false,
    hudStatStyle: "circle",
    hudColorWeight: "#ffffff",
    hudColorThirst: "#00f6ff",
    hudColorHunger: "#00ff66",
    inventoryStyle: "grid",
    hudFoodVisible: true,
};

export const STYLE2_TOKEN_LABELS: Record<Style2TokenName, { label: string; hint: string }> = {
    slot2Bg:            { label: "Fond de case",        hint: "Background slot" },
    slot2Border:        { label: "Bordure de case",     hint: "Contour slot" },
    slot2HoverBg:       { label: "Survol case",         hint: "Background quand hover/dragover" },
    slot2Accent:        { label: "Accent",              hint: "Sélection, hover border" },
    slot2WeightColor:   { label: "Poids",               hint: "Texte du poids top-left" },
    slot2CountBg:       { label: "Badge count (fond)",  hint: "Pastille quantité top-right" },
    slot2CountText:     { label: "Badge count (texte)", hint: "Couleur de la quantité" },
    slot2LabelColor:    { label: "Nom item",            hint: "Texte du label en pied" },
    slot2LabelBg:       { label: "Bandeau label",       hint: "Gradient sombre derrière le nom" },
    slot2AmmoColor:     { label: "Munitions (texte)",   hint: "Couleur du tag munitions" },
    slot2AmmoBg:        { label: "Munitions (fond)",    hint: "Fond du tag munitions" },
    slot2DurabilityColor: { label: "Durabilité",        hint: "Remplissage de la barre durabilité" },
    slot2RarityWeapon:  { label: "Glow armes",          hint: "Lueur coin pour armes" },
    slot2RarityPremium: { label: "Glow premium",        hint: "Lueur coin pour items premium" },
    slot2RarityEvent:   { label: "Glow événement",      hint: "Lueur coin pour items event" },
};

// CSS var name correspondant à chaque token style 2
export const STYLE2_CSS_VAR_MAP: Record<Style2TokenName, string> = {
    slot2Bg: "--slot2-bg",
    slot2Border: "--slot2-border",
    slot2HoverBg: "--slot2-hover-bg",
    slot2Accent: "--slot2-accent",
    slot2WeightColor: "--slot2-weight-color",
    slot2CountBg: "--slot2-count-bg",
    slot2CountText: "--slot2-count-text",
    slot2LabelColor: "--slot2-label-color",
    slot2LabelBg: "--slot2-label-bg",
    slot2AmmoColor: "--slot2-ammo-color",
    slot2AmmoBg: "--slot2-ammo-bg",
    slot2DurabilityColor: "--slot2-durability-color",
    slot2RarityWeapon: "--slot2-rarity-weapon",
    slot2RarityPremium: "--slot2-rarity-premium",
    slot2RarityEvent: "--slot2-rarity-event",
};

export const THEME_TOKEN_LABELS: Record<ThemeTokenName, { label: string; hint: string }> = {
    panelBg: { label: "Header \"Objets\"", hint: "Bandeau catégorie active + header coffre" },
    cellBg: { label: "Case vide", hint: "Slots non occupés" },
    cellBorder: { label: "Bordure des cases", hint: "Contour des slots" },
    cellHover: { label: "Survol des cases", hint: "Couleur quand tu passes la souris" },
    itemBg: { label: "Case avec item", hint: "Slots qui contiennent un objet" },
    accent: { label: "Accent", hint: "Sélection, focus" },
    textPrimary: { label: "Texte principal", hint: "Labels et nombres" },
    textDim: { label: "Texte secondaire", hint: "Hints, placeholders" },
    weightBar: { label: "Barre de poids", hint: "Indicateur de poids HUD" },
    categoryBg: { label: "Boutons catégorie", hint: "Cellules clés/armes/vêtements (inactives)" },
    searchBg: { label: "Barre de recherche", hint: "Fond de l'input \"Rechercher un item\"" },
    hudBg: { label: "Bandeaux HUD", hint: "Argent + carte personnage à droite" },
    shortcutBg: { label: "Raccourcis (1-5)", hint: "Bandeau bas + bouton Inventaire rapide" },
};

// ─── Color presets ──────────────────────────────────────────────
// Pour les "flemmards" qui veulent un thème complet en un clic.
export interface ThemePreset {
    id: string;
    label: string;
    theme: ThemeColors;
}

export const THEME_PRESETS: ThemePreset[] = [
    {
        id: "default", label: "Défaut",
        theme: {
            panelBg: "#0b0e16", cellBg: "#00000059", cellBorder: "#262934", cellHover: "#5e6cb6b3",
            itemBg: "#1f222b", accent: "#5e6cb6", textPrimary: "#ffffff", textDim: "#9aa0b3",
            weightBar: "#5e6cb6", categoryBg: "#00000066", searchBg: "#00000059", hudBg: "#00000099",
            shortcutBg: "#0000004d",
        },
    },
    {
        id: "midnight", label: "Minuit",
        theme: {
            panelBg: "#000000cc", cellBg: "#00000080", cellBorder: "#1a1a1a", cellHover: "#222222cc",
            itemBg: "#0a0a0a", accent: "#444444", textPrimary: "#ffffff", textDim: "#888888",
            weightBar: "#666666", categoryBg: "#00000099", searchBg: "#00000080", hudBg: "#000000cc",
            shortcutBg: "#000000b3",
        },
    },
    {
        id: "blood", label: "Sang",
        theme: {
            panelBg: "#1a0606cc", cellBg: "#2a000059", cellBorder: "#5a0e0e", cellHover: "#a31b1bb3",
            itemBg: "#250a0a", accent: "#c0392b", textPrimary: "#ffffff", textDim: "#c9a3a3",
            weightBar: "#c0392b", categoryBg: "#1a000066", searchBg: "#2a000059", hudBg: "#1a000099",
            shortcutBg: "#1a000080",
        },
    },
    {
        id: "forest", label: "Forêt",
        theme: {
            panelBg: "#0a160ecc", cellBg: "#00220a59", cellBorder: "#1d4d2a", cellHover: "#2a8a48b3",
            itemBg: "#0d1f12", accent: "#27ae60", textPrimary: "#ffffff", textDim: "#a3c9af",
            weightBar: "#27ae60", categoryBg: "#0a200a66", searchBg: "#00220a59", hudBg: "#0a200a99",
            shortcutBg: "#0a200a80",
        },
    },
    {
        id: "cyber", label: "Cyber",
        theme: {
            panelBg: "#0e0a16cc", cellBg: "#1a002259", cellBorder: "#3a1d4d", cellHover: "#7a2aaeb3",
            itemBg: "#160e22", accent: "#9b59b6", textPrimary: "#ffffff", textDim: "#b6a3c9",
            weightBar: "#00d4ff", categoryBg: "#10002066", searchBg: "#1a002259", hudBg: "#10002099",
            shortcutBg: "#10002080",
        },
    },
    {
        id: "gold", label: "Or",
        theme: {
            panelBg: "#1a1408cc", cellBg: "#2a200059", cellBorder: "#5a4a1a", cellHover: "#d4a017b3",
            itemBg: "#221a08", accent: "#e6b422", textPrimary: "#ffffff", textDim: "#d8c89a",
            weightBar: "#e6b422", categoryBg: "#1a140866", searchBg: "#2a200059", hudBg: "#1a140899",
            shortcutBg: "#1a140880",
        },
    },
];

export const CUSTOM_CSS_COMPONENT_LABELS: Record<CustomCssComponent, { label: string; hint: string }> = {
    panel: { label: "Panneau", hint: ".player-inventory, .target-inventory" },
    cell: { label: "Case", hint: "Slot de la grille" },
    item: { label: "Item", hint: "Item posé dans une case" },
    header: { label: "En-tête", hint: "Barre catégorie active" },
    hud: { label: "HUD latéral", hint: "Argent, faim, soif, poids" },
    shortcut: { label: "Slots raccourcis", hint: "Bandeau 1-5 en bas" },
    money: { label: "Bloc argent", hint: "Carte solde + bouton donner" },
    weight: { label: "Barre poids", hint: "Indicateur visuel du poids" },
};

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
// Accepte #RRGGBB et #RRGGBBAA pour permettre de jouer sur la transparence des tokens.
const isHexColor = (s: unknown): s is string => typeof s === "string" && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(s);

const sanitizeTheme = (raw: unknown): ThemeColors => {
    const o = (raw as Partial<ThemeColors>) ?? {};
    const out: ThemeColors = { ...DEFAULT_THEME };
    (Object.keys(DEFAULT_THEME) as ThemeTokenName[]).forEach(k => {
        if (isHexColor(o[k])) out[k] = o[k] as string;
    });
    return out;
};

// CSS custom (Niveau 2) : whitelist STRICTE de propriétés couleur/visuelles uniquement.
// Pas de position, transform, display, sizing… pour éviter que les joueurs cassent la mise en page.
const ALLOWED_CSS_PROPERTIES = new Set([
    "background", "background-color", "background-image", "background-position",
    "background-size", "background-repeat", "background-attachment", "background-blend-mode",
    "color",
    "border", "border-color", "border-style", "border-width", "border-radius",
    "border-top", "border-right", "border-bottom", "border-left",
    "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
    "border-top-style", "border-right-style", "border-bottom-style", "border-left-style",
    "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
    "border-top-left-radius", "border-top-right-radius", "border-bottom-left-radius", "border-bottom-right-radius",
    "outline", "outline-color", "outline-style", "outline-width", "outline-offset",
    "box-shadow",
    "text-shadow",
    "opacity",
    "filter",
    "backdrop-filter",
    "mix-blend-mode",
    "font-weight", "font-style",
    "text-decoration", "text-decoration-color",
    "letter-spacing",
]);

const sanitizeCustomCssValue = (raw: unknown): string => {
    if (typeof raw !== "string") return "";
    const s = raw.slice(0, 4096);

    const declarations = s.split(";").map(d => d.trim()).filter(Boolean);
    const kept: string[] = [];

    for (const decl of declarations) {
        const colonIdx = decl.indexOf(":");
        if (colonIdx <= 0) continue;
        const prop = decl.slice(0, colonIdx).trim().toLowerCase();
        const value = decl.slice(colonIdx + 1).trim();

        if (!ALLOWED_CSS_PROPERTIES.has(prop)) continue;

        // Reject dangereux dans la value : @import, expression(), javascript:, balises HTML
        if (/@import|@charset|expression\s*\(|javascript:|<\/?[^>]+>/i.test(value)) continue;

        kept.push(`${prop}: ${value}`);
    }

    return kept.length > 0 ? kept.join("; ") + ";" : "";
};

const sanitizeCustomCss = (raw: unknown): CustomCssMap => {
    if (!raw || typeof raw !== "object") return {};
    const out: CustomCssMap = {};
    for (const key of Object.keys(CUSTOM_CSS_COMPONENT_LABELS) as CustomCssComponent[]) {
        const value = (raw as Record<string, unknown>)[key];
        const cleaned = sanitizeCustomCssValue(value);
        if (cleaned) out[key] = cleaned;
    }
    return out;
};

const sanitizeStyle2 = (raw: unknown): Style2Colors => {
    if (!raw || typeof raw !== "object") return {};
    const out: Style2Colors = {};
    for (const key of Object.keys(STYLE2_CSS_VAR_MAP) as Style2TokenName[]) {
        const v = (raw as Record<string, unknown>)[key];
        if (isHexColor(v)) out[key] = v;
    }
    return out;
};

const sanitize = (raw: unknown): InventorySettings => {
    const o = (raw as Partial<InventorySettings>) ?? {};
    return {
        categoryCycleKey: typeof o.categoryCycleKey === "string" ? o.categoryCycleKey : DEFAULTS.categoryCycleKey,
        notifPosition: {
            right: typeof o?.notifPosition?.right === "number" ? clamp(o.notifPosition.right, 0, 4000) : DEFAULTS.notifPosition.right,
            bottom: typeof o?.notifPosition?.bottom === "number" ? clamp(o.notifPosition.bottom, 0, 4000) : DEFAULTS.notifPosition.bottom,
        },
        notifDirection: o.notifDirection === "horizontal" ? "horizontal" : "vertical",
        notifColorAdd: isHexColor(o.notifColorAdd) ? o.notifColorAdd : DEFAULTS.notifColorAdd,
        notifColorRemove: isHexColor(o.notifColorRemove) ? o.notifColorRemove : DEFAULTS.notifColorRemove,
        playerScale: typeof o.playerScale === "number" ? clamp(o.playerScale, 0.6, 1.6) : DEFAULTS.playerScale,
        targetScale: typeof o.targetScale === "number" ? clamp(o.targetScale, 0.6, 1.6) : DEFAULTS.targetScale,
        theme: sanitizeTheme(o.theme),
        style2: sanitizeStyle2(o.style2),
        customCss: sanitizeCustomCss(o.customCss),
        playerLayout: sanitizeLayout(o.playerLayout),
        targetLayout: sanitizeLayout(o.targetLayout),
        paperDollEnabled: typeof o.paperDollEnabled === "boolean" ? o.paperDollEnabled : DEFAULTS.paperDollEnabled,
        hudStatStyle: (o.hudStatStyle === "bar" || o.hudStatStyle === "bubble" || o.hudStatStyle === "circle") ? o.hudStatStyle : DEFAULTS.hudStatStyle,
        hudColorWeight: isHexColor(o.hudColorWeight) ? o.hudColorWeight : DEFAULTS.hudColorWeight,
        hudColorThirst: isHexColor(o.hudColorThirst) ? o.hudColorThirst : DEFAULTS.hudColorThirst,
        hudColorHunger: isHexColor(o.hudColorHunger) ? o.hudColorHunger : DEFAULTS.hudColorHunger,
        inventoryStyle: (o.inventoryStyle === "modern" || o.inventoryStyle === "grid") ? o.inventoryStyle : DEFAULTS.inventoryStyle,
        hudFoodVisible: typeof o.hudFoodVisible === "boolean" ? o.hudFoodVisible : DEFAULTS.hudFoodVisible,
    };
};

const sanitizeLayout = (raw: unknown): PanelLayout => {
    const o = (raw as Partial<PanelLayout>) ?? {};
    return {
        offsetX: typeof o.offsetX === "number" ? clamp(o.offsetX, -2000, 2000) : 0,
        offsetY: typeof o.offsetY === "number" ? clamp(o.offsetY, -1500, 1500) : 0,
        width: typeof o.width === "number" ? clamp(o.width, 300, 1200) : DEFAULT_PANEL_LAYOUT.width,
        height: typeof o.height === "number" ? clamp(o.height, 0, 1500) : 0,
    };
};

const loadFromStorage = (): InventorySettings => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return DEFAULTS;
        const saved = JSON.parse(raw);
        // Undo only the palette installed by the local black-palette migration.
        // Preserve layouts, keybindings and colours subsequently customised by the player.
        if (localStorage.getItem(`${STORAGE_KEY}:black-palette-v1`)) {
            const replaced: Partial<ThemeColors> = {
                panelBg: "#090b0e", cellBg: "#101010", cellBorder: "#262626",
                cellHover: "#8fc5e6cc", itemBg: "#101010", accent: "#b8d9ff",
                weightBar: "#b8d9ff", categoryBg: "#090b0e", searchBg: "#090b0e",
                hudBg: "#090b0e", shortcutBg: "#101010",
            };
            if (saved.theme) {
                for (const key of Object.keys(replaced) as (keyof ThemeColors)[]) {
                    if (saved.theme[key] === replaced[key]) saved.theme[key] = DEFAULT_THEME[key];
                }
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
            localStorage.removeItem(`${STORAGE_KEY}:black-palette-v1`);
        }
        // V3 presets used the same storage key as V2. Recognise their surface
        // colours so a FiveM client does not retain the almost transparent V3 skin.
        const v3Surfaces: Partial<ThemeColors> = {
            panelBg: "#28394b24", cellBg: "#dcebfa11", cellBorder: "#e6f4ff21",
            itemBg: "#00000000", categoryBg: "#00000000", searchBg: "#d2e6fa0f",
            hudBg: "#2030413d", shortcutBg: "#dcebfa14",
            textPrimary: "#f5f8fc", textDim: "#b8c8d8",
        };
        const matches = (key: keyof ThemeColors, value: string | undefined) =>
            typeof saved.theme?.[key] === "string" && saved.theme[key].toLowerCase() === value;
        const v3SurfaceKeys: (keyof ThemeColors)[] = ["panelBg", "cellBg", "cellBorder", "hudBg", "shortcutBg"];
        if (v3SurfaceKeys.filter(key => matches(key, v3Surfaces[key])).length >= 3) {
            const v3Accents = [
                ["#b8d9ff", "#8dbff4"], ["#fbc504", "#fb9c04"],
                ["#ffffff", "#9b9b9b"], ["#dec49a", "#b4986e"],
            ];
            const preset = v3Accents.find(([accent]) => matches("accent", accent));
            const replaced: Partial<ThemeColors> = {
                ...v3Surfaces,
                ...(preset ? { accent: preset[0], cellHover: `${preset[0]}38`, weightBar: preset[1] } : {}),
            };
            for (const key of Object.keys(replaced) as (keyof ThemeColors)[]) {
                if (matches(key, replaced[key])) saved.theme[key] = DEFAULT_THEME[key];
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
        }
        return sanitize(saved);
    } catch {
        return DEFAULTS;
    }
};

const persist = (state: InventorySettings) => {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // localStorage indispo, fail silently
    }
};

export const exportSettings = (state: InventorySettings): string => {
    try {
        const payload = { v: SETTINGS_VERSION, s: state };
        return btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    } catch {
        return "";
    }
};

export const importSettings = (encoded: string): InventorySettings | null => {
    try {
        const decoded = decodeURIComponent(escape(atob(encoded.trim())));
        const obj = JSON.parse(decoded);
        if (obj && typeof obj === "object" && obj.s) {
            return sanitize(obj.s);
        }
        return sanitize(obj);
    } catch {
        return null;
    }
};

interface InventorySettingsStore extends InventorySettings {
    setCategoryCycleKey: (key: string) => void;
    setNotifPosition: (pos: { right: number; bottom: number }) => void;
    setNotifDirection: (dir: NotifDirection) => void;
    setNotifColorAdd: (color: string) => void;
    setNotifColorRemove: (color: string) => void;
    setPlayerScale: (scale: number) => void;
    setTargetScale: (scale: number) => void;
    setThemeToken: (name: ThemeTokenName, hex: string) => void;
    applyThemePreset: (presetId: string) => void;
    resetTheme: () => void;
    setCustomCss: (component: CustomCssComponent, css: string) => void;
    resetCustomCss: () => void;
    setPlayerLayout: (layout: PanelLayout) => void;
    setTargetLayout: (layout: PanelLayout) => void;
    resetLayout: () => void;
    setPaperDollEnabled: (enabled: boolean) => void;
    setHudStatStyle: (style: HudStatStyle) => void;
    setHudColorWeight: (color: string) => void;
    setHudColorThirst: (color: string) => void;
    setHudColorHunger: (color: string) => void;
    setInventoryStyle: (style: InventoryStyle) => void;
    setHudFoodVisible: (visible: boolean) => void;
    setStyle2Token: (name: Style2TokenName, hex: string) => void;
    clearStyle2Token: (name: Style2TokenName) => void;
    resetStyle2: () => void;
    applyImported: (incoming: InventorySettings) => void;
    reset: () => void;
}

const initial = loadFromStorage();

const updater = (set: (fn: (state: InventorySettingsStore) => Partial<InventorySettingsStore>) => void) =>
    <K extends keyof InventorySettings>(key: K, value: InventorySettings[K]) => {
        set((state) => {
            const next: InventorySettings = {
                categoryCycleKey: state.categoryCycleKey,
                notifPosition: state.notifPosition,
                notifDirection: state.notifDirection,
                notifColorAdd: state.notifColorAdd,
                notifColorRemove: state.notifColorRemove,
                playerScale: state.playerScale,
                targetScale: state.targetScale,
                theme: state.theme,
                style2: state.style2,
                customCss: state.customCss,
                playerLayout: state.playerLayout,
                targetLayout: state.targetLayout,
                paperDollEnabled: state.paperDollEnabled,
                hudStatStyle: state.hudStatStyle,
                hudColorWeight: state.hudColorWeight,
                hudColorThirst: state.hudColorThirst,
                hudColorHunger: state.hudColorHunger,
                inventoryStyle: state.inventoryStyle,
                hudFoodVisible: state.hudFoodVisible,
                [key]: value,
            };
            persist(next);
            return { [key]: value } as Partial<InventorySettingsStore>;
        });
    };

export const useInventorySettings = create<InventorySettingsStore>((set) => {
    const update = updater(set);
    return {
        ...initial,
        setCategoryCycleKey: (k) => update("categoryCycleKey", k),
        setNotifPosition: (p) => update("notifPosition", p),
        setNotifDirection: (d) => update("notifDirection", d),
        setNotifColorAdd: (c) => isHexColor(c) && update("notifColorAdd", c),
        setNotifColorRemove: (c) => isHexColor(c) && update("notifColorRemove", c),
        setPlayerScale: (s) => update("playerScale", clamp(s, 0.6, 1.6)),
        setTargetScale: (s) => update("targetScale", clamp(s, 0.6, 1.6)),
        setThemeToken: (name, hex) => {
            if (!isHexColor(hex)) return;
            set((state) => {
                const next = { ...state.theme, [name]: hex };
                persist({ ...state, theme: next });
                return { theme: next };
            });
        },
        applyThemePreset: (presetId) => {
            const preset = THEME_PRESETS.find(p => p.id === presetId);
            if (!preset) return;
            set((state) => {
                persist({ ...state, theme: { ...preset.theme } });
                return { theme: { ...preset.theme } };
            });
        },
        resetTheme: () => set((state) => {
            persist({ ...state, theme: { ...DEFAULT_THEME } });
            return { theme: { ...DEFAULT_THEME } };
        }),
        setCustomCss: (component, css) => {
            const cleaned = sanitizeCustomCssValue(css);
            set((state) => {
                const next = { ...state.customCss };
                if (cleaned) next[component] = cleaned;
                else delete next[component];
                persist({ ...state, customCss: next });
                return { customCss: next };
            });
        },
        resetCustomCss: () => set((state) => {
            persist({ ...state, customCss: {} });
            return { customCss: {} };
        }),
        setPlayerLayout: (layout) => {
            const sanitized = sanitizeLayout(layout);
            set((state) => {
                persist({ ...state, playerLayout: sanitized });
                return { playerLayout: sanitized };
            });
        },
        setTargetLayout: (layout) => {
            const sanitized = sanitizeLayout(layout);
            set((state) => {
                persist({ ...state, targetLayout: sanitized });
                return { targetLayout: sanitized };
            });
        },
        resetLayout: () => set((state) => {
            const next = { ...state, playerLayout: { ...DEFAULT_PANEL_LAYOUT }, targetLayout: { ...DEFAULT_PANEL_LAYOUT } };
            persist(next);
            return { playerLayout: { ...DEFAULT_PANEL_LAYOUT }, targetLayout: { ...DEFAULT_PANEL_LAYOUT } };
        }),
        setPaperDollEnabled: (enabled) => update("paperDollEnabled", enabled),
        setHudStatStyle: (style) => update("hudStatStyle", style),
        setHudColorWeight: (c) => isHexColor(c) && update("hudColorWeight", c),
        setHudColorThirst: (c) => isHexColor(c) && update("hudColorThirst", c),
        setHudColorHunger: (c) => isHexColor(c) && update("hudColorHunger", c),
        setInventoryStyle: (style) => update("inventoryStyle", style),
        setHudFoodVisible: (visible) => update("hudFoodVisible", visible),
        setStyle2Token: (name, hex) => {
            if (!isHexColor(hex)) return;
            set((state) => {
                const next = { ...state.style2, [name]: hex };
                persist({ ...state, style2: next });
                return { style2: next };
            });
        },
        clearStyle2Token: (name) => {
            set((state) => {
                const next = { ...state.style2 };
                delete next[name];
                persist({ ...state, style2: next });
                return { style2: next };
            });
        },
        resetStyle2: () => set((state) => {
            persist({ ...state, style2: {} });
            return { style2: {} };
        }),
        applyImported: (incoming) => {
            persist(incoming);
            set(() => ({ ...incoming }));
        },
        reset: () => {
            persist(DEFAULTS);
            set(() => ({ ...DEFAULTS }));
        },
    };
});

// Helper consumers : convertit le theme en CSS vars à mettre en inline style sur le wrapper.
// Important : on n'injecte une CSS var QUE si la valeur a été modifiée par rapport au défaut.
// Sinon le SCSS d'origine est utilisé (fallback dans `var(...)`) → look original strictement préservé.
export const buildThemeCssVars = (theme: ThemeColors): React.CSSProperties => {
    const map: [keyof ThemeColors, string][] = [
        ["panelBg", "--inv-panel-bg-header"],
        ["cellBg", "--inv-cell-bg"],
        ["cellBorder", "--inv-cell-border"],
        ["cellHover", "--inv-cell-hover"],
        ["itemBg", "--inv-item-bg"],
        ["accent", "--inv-accent"],
        ["textPrimary", "--inv-text-primary"],
        ["textDim", "--inv-text-dim"],
        ["weightBar", "--inv-weight-bar"],
        ["categoryBg", "--inv-category-bg"],
        ["searchBg", "--inv-search-bg"],
        ["hudBg", "--inv-hud-bg"],
        ["shortcutBg", "--inv-shortcut-bg"],
    ];
    const out: Record<string, string> = {};
    for (const [token, varName] of map) {
        if (theme[token] !== DEFAULT_THEME[token]) {
            out[varName] = theme[token];
        }
    }
    return out as React.CSSProperties;
};

// Convertit la map style2 en CSS vars inline. N'inclut que les tokens explicitement
// set par le user — les autres tombent sur les fallbacks SCSS (qui eux-mêmes
// fallback sur les tokens globaux du thème).
export const buildStyle2CssVars = (style2: Style2Colors): React.CSSProperties => {
    const out: Record<string, string> = {};
    for (const key of Object.keys(STYLE2_CSS_VAR_MAP) as Style2TokenName[]) {
        const v = style2[key];
        if (v) out[STYLE2_CSS_VAR_MAP[key]] = v;
    }
    return out as React.CSSProperties;
};

export { DEFAULT_THEME };
