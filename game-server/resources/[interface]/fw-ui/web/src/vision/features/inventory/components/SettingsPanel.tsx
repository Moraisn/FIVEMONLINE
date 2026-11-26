import React, { useCallback, useEffect, useState } from "react";
import {
    useInventorySettings,
    NotifDirection,
    HudStatStyle,
    InventoryStyle,
    exportSettings,
    importSettings,
    THEME_PRESETS,
    ThemeTokenName,
    Style2TokenName,
    STYLE2_TOKEN_LABELS,
    CustomCssComponent,
    CUSTOM_CSS_COMPONENT_LABELS,
} from "@/store/useInventorySettings";
import { useT } from "@/i18n";

interface Props {
    onClose: () => void;
    onStartMoveNotif: () => void;
}

type SettingsTab = "colors" | "layout" | "hud" | "notifications";

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
    { id: "colors", label: "Couleurs" },
    { id: "layout", label: "Disposition" },
    { id: "hud", label: "HUD" },
    { id: "notifications", label: "Notifications" },
];

const SettingsTabIcon: React.FC<{ id: SettingsTab }> = ({ id }) => {
    const shared = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    if (id === "colors") return <svg {...shared}><circle cx="12" cy="12" r="8" /><circle cx="8.5" cy="9" r=".7" fill="currentColor" stroke="none" /><circle cx="12" cy="7.5" r=".7" fill="currentColor" stroke="none" /><circle cx="15.5" cy="10" r=".7" fill="currentColor" stroke="none" /><path d="M16 16.5c0-1.4 1.1-2.5 2.5-2.5H20c.6 0 1 .4 1 1 0 3.3-3.5 5-6.7 5" /></svg>;
    if (id === "layout") return <svg {...shared}><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></svg>;
    if (id === "hud") return <svg {...shared}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 15h5l2-5 2 3h2" /></svg>;
    return <svg {...shared}><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg>;
};

const formatKeyLabel = (k: string, noneLabel: string): string => {
    if (!k) return noneLabel;
    if (k.length === 1) return k.toUpperCase();
    return k;
};

const decomposeHex = (value: string): { hex6: string; alpha: number } => {
    if (!value || !value.startsWith("#")) return { hex6: "#000000", alpha: 1 };
    if (value.length === 9) {
        return { hex6: value.slice(0, 7), alpha: parseInt(value.slice(7, 9), 16) / 255 };
    }
    return { hex6: value, alpha: 1 };
};

const composeHex = (hex6: string, alpha: number): string => {
    if (alpha >= 1) return hex6;
    const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    return hex6 + a.toString(16).padStart(2, "0");
};

interface ColorRowProps {
    title: string;
    hint?: string;
    value: string;
    onChange: (next: string) => void;
}

const ColorRow: React.FC<ColorRowProps> = ({ title, hint, value, onChange }) => {
    const t = useT();
    const { hex6, alpha } = decomposeHex(value);
    return (
        <div className="inv-settings-row">
            <div className="inv-settings-label">
                <div className="inv-settings-title">{title}</div>
                {hint && <div className="inv-settings-hint">{hint}</div>}
            </div>
            <div className="inv-settings-control" style={{ gap: 8 }}>
                <input
                    type="color"
                    value={hex6}
                    onChange={(e) => onChange(composeHex(e.target.value, alpha))}
                />
                <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={alpha.toFixed(2)}
                    title={t("inventory.settings.opacityHint")}
                    onChange={(e) => {
                        const a = parseFloat(e.target.value);
                        if (Number.isNaN(a)) return;
                        onChange(composeHex(hex6, Math.max(0, Math.min(1, a))));
                    }}
                    className="inv-theme-token-alpha"
                />
            </div>
        </div>
    );
};

const SettingsPanel: React.FC<Props> = ({ onClose, onStartMoveNotif }) => {
    const t = useT();
    const settings = useInventorySettings();
    const {
        categoryCycleKey, notifDirection,
        notifColorAdd, notifColorRemove,
        theme, style2, customCss,
        hudStatStyle, hudColorWeight, hudColorThirst, hudColorHunger,
        inventoryStyle, hudFoodVisible,
        setCategoryCycleKey, setNotifDirection,
        setNotifColorAdd, setNotifColorRemove,
        setThemeToken, applyThemePreset,
        setStyle2Token, clearStyle2Token, resetStyle2,
        setCustomCss,
        setHudStatStyle, setHudColorWeight, setHudColorThirst, setHudColorHunger,
        setInventoryStyle, setHudFoodVisible,
        applyImported, reset,
    } = settings;

    const [capturing, setCapturing] = useState(false);
    const [showImport, setShowImport] = useState(false);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [showStyle2, setShowStyle2] = useState(false);
    const [activeTab, setActiveTab] = useState<SettingsTab>("colors");
    const [importText, setImportText] = useState("");
    const [exportText, setExportText] = useState("");
    const [feedback, setFeedback] = useState<{ type: "ok" | "ko"; msg: string } | null>(null);
    const activeTabDefinition = SETTINGS_TABS.find(tab => tab.id === activeTab) ?? SETTINGS_TABS[0];

    useEffect(() => {
        if (!capturing) return;
        const onKey = (ev: KeyboardEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (ev.key === "Escape") { setCapturing(false); return; }
            if (ev.key === "Backspace" || ev.key === "Delete") {
                setCategoryCycleKey("");
                setCapturing(false);
                return;
            }
            if (ev.key === "Tab") return;
            const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
            setCategoryCycleKey(k);
            setCapturing(false);
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [capturing, setCategoryCycleKey]);

    const handleResetClick = useCallback(() => {
        reset();
        setFeedback({ type: "ok", msg: t("inventory.settings.feedback.reset") });
    }, [reset, t]);

    const handleDirectionClick = useCallback((dir: NotifDirection) => {
        setNotifDirection(dir);
    }, [setNotifDirection]);

    const handleExport = useCallback(() => {
        const code = exportSettings(settings);
        setExportText(code);
        try { navigator.clipboard?.writeText(code); } catch { /* ignore */ }
        setFeedback({ type: "ok", msg: t("inventory.settings.feedback.exported") });
    }, [settings, t]);

    const handleImport = useCallback(() => {
        const parsed = importSettings(importText);
        if (!parsed) {
            setFeedback({ type: "ko", msg: t("inventory.settings.feedback.invalidCode") });
            return;
        }
        applyImported(parsed);
        setFeedback({ type: "ok", msg: t("inventory.settings.feedback.imported") });
        setImportText("");
        setShowImport(false);
    }, [importText, applyImported, t]);

    const tokenSetter = useCallback((name: ThemeTokenName) => (next: string) => {
        setThemeToken(name, next);
    }, [setThemeToken]);

    const activePresetId = THEME_PRESETS.find(p =>
        Object.entries(p.theme).every(([k, v]) => theme[k as ThemeTokenName] === v)
    )?.id;

    const advancedComponents: CustomCssComponent[] = ["panel", "cell", "item", "header", "hud", "shortcut", "money", "weight"];

    const hexToRgb = (hex: string) => {
        const m = hex.replace('#', '');
        const v = m.length === 3 ? m.split('').map(c => c + c).join('') : m.slice(0, 6);
        const n = parseInt(v, 16);
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    };
    const { r, g, b } = hexToRgb(theme.accent || '#5566c1');
    const overlayStyle = {
        ['--inv-settings-accent' as any]: theme.accent,
        ['--inv-settings-accent-hover' as any]: `rgba(${r}, ${g}, ${b}, 0.30)`,
        ['--inv-settings-accent-border' as any]: `rgba(${r}, ${g}, ${b}, 0.55)`,
        ['--inv-settings-accent-strong' as any]: `rgba(${r}, ${g}, ${b}, 0.7)`,
    };

    return (
        <div className="inv-settings-overlay" onClick={onClose} style={overlayStyle}>
            <nav className="inv-settings-tabs" aria-label="Catégories des paramètres" onClick={(e) => e.stopPropagation()}>
                {SETTINGS_TABS.map(tab => (
                    <button
                        key={tab.id}
                        type="button"
                        className={activeTab === tab.id ? "active" : ""}
                        onClick={() => setActiveTab(tab.id)}
                    >
                        <SettingsTabIcon id={tab.id} />
                        <span>{tab.label}</span>
                    </button>
                ))}
            </nav>
            <div className="inv-settings-card" onClick={(e) => e.stopPropagation()}>
                <div className="inv-settings-header">
                    <div className="inv-settings-header-title">
                        <SettingsTabIcon id={activeTabDefinition.id} />
                        <span>{activeTabDefinition.label}</span>
                    </div>
                    <div className="inv-settings-header-actions">
                        <button className="inv-settings-reset-header" onClick={handleResetClick} title={t("common.reset")} aria-label={t("common.reset")}>
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M4 4v6h6" />
                                <path d="M5.6 15a8 8 0 1 0 .6-7.6L4 10" />
                            </svg>
                        </button>
                        <button className="inv-settings-close" onClick={onClose} title={t("common.close")}>×</button>
                    </div>
                </div>

                <div className="inv-settings-body">
                    {activeTab === "layout" && <>
                    {/* Touche cycle catégories */}
                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.cycleKey.title")}</div>
                            <div className="inv-settings-hint">{t("inventory.settings.cycleKey.hint")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <button
                                className={`inv-key-button ${capturing ? "capturing" : ""}`}
                                onClick={() => {
                                    setCapturing(c => !c);
                                }}
                                title={capturing ? t("inventory.settings.cycleKey.capturingTitle") : t("inventory.settings.cycleKey.changeTitle")}
                            >
                                {capturing ? t("inventory.settings.cycleKey.pressKey") : formatKeyLabel(categoryCycleKey, t("inventory.settings.cycleKey.none"))}
                            </button>
                        </div>
                    </div>

                    <div className="inv-settings-divider" />

                    {/* Style d'inventaire — 1 / 2 */}
                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.style.title")}</div>
                            <div className="inv-settings-hint">{t("inventory.settings.style.hint")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <div className="inv-direction-toggle">
                                {(["grid", "modern"] as InventoryStyle[]).map(s => (
                                    <button
                                        key={s}
                                        className={inventoryStyle === s ? "active" : ""}
                                        onClick={() => setInventoryStyle(s)}
                                    >
                                        {s === "grid" ? "1" : "2"}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="inv-settings-divider" />

                    {/* Disposition */}
                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.layout.title")}</div>
                            <div className="inv-settings-hint">{t("inventory.settings.layout.hint")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <button
                                className="inv-settings-action"
                                onClick={() => {
                                    onClose();
                                    window.dispatchEvent(new CustomEvent('inventory:enter-layout-mode'));
                                }}
                            >{t("inventory.settings.layout.activate")}</button>
                        </div>
                    </div>

                    <div className="inv-settings-divider" />

                    </>}

                    {activeTab === "colors" && <>
                    {/* Presets — pour les flemmards */}
                    <div className="inv-settings-section-title">{t("inventory.settings.presets.title")}</div>
                    <div className="inv-presets-row">
                        {THEME_PRESETS.map(p => (
                            <button
                                key={p.id}
                                className={`inv-preset-chip ${activePresetId === p.id ? 'active' : ''}`}
                                onClick={() => applyThemePreset(p.id)}
                            >
                                <span className="inv-preset-preview" aria-hidden="true">
                                    <i style={{ background: p.theme.panelBg }} />
                                    <i style={{ background: p.theme.cellHover }} />
                                    <i style={{ background: p.theme.accent }} />
                                </span>
                                <span>{p.label}</span>
                            </button>
                        ))}
                    </div>

                    <div className="inv-settings-divider" />

                    {/* Couleurs détaillées */}
                    <div className="inv-settings-section-title">{t("inventory.settings.colors.title")}</div>

                    <ColorRow
                        title={t("inventory.settings.colors.emptyCells.title")}
                        hint={t("inventory.settings.colors.emptyCells.hint")}
                        value={theme.cellBg}
                        onChange={tokenSetter("cellBg")}
                    />
                    <ColorRow
                        title={t("inventory.settings.colors.cellHover.title")}
                        hint={t("inventory.settings.colors.cellHover.hint")}
                        value={theme.cellHover}
                        onChange={tokenSetter("cellHover")}
                    />
                    <ColorRow
                        title={t("inventory.settings.colors.header.title")}
                        hint={t("inventory.settings.colors.header.hint")}
                        value={theme.panelBg}
                        onChange={tokenSetter("panelBg")}
                    />
                    <ColorRow
                        title={t("inventory.settings.colors.categoryButtons.title")}
                        hint={t("inventory.settings.colors.categoryButtons.hint")}
                        value={theme.categoryBg}
                        onChange={tokenSetter("categoryBg")}
                    />
                    <ColorRow
                        title={t("inventory.settings.colors.searchBar.title")}
                        hint={t("inventory.settings.colors.searchBar.hint")}
                        value={theme.searchBg}
                        onChange={tokenSetter("searchBg")}
                    />
                    <ColorRow
                        title={t("inventory.settings.colors.hud.title")}
                        hint={t("inventory.settings.colors.hud.hint")}
                        value={theme.hudBg}
                        onChange={tokenSetter("hudBg")}
                    />
                    <ColorRow
                        title={t("inventory.settings.colors.shortcuts.title")}
                        hint={t("inventory.settings.colors.shortcuts.hint")}
                        value={theme.shortcutBg}
                        onChange={tokenSetter("shortcutBg")}
                    />

                    {inventoryStyle === "modern" && (
                        <>
                            <div className="inv-settings-divider" />

                            <button
                                className="inv-advanced-toggle"
                                onClick={() => setShowStyle2(s => !s)}
                            >
                                {showStyle2 ? "▾" : "▸"} {t("inventory.settings.style2.toggle")}
                            </button>

                            {showStyle2 && (
                                <>
                                    <div className="inv-settings-hint" style={{ fontSize: 11, marginBottom: 4 }}>
                                        {t("inventory.settings.style2.hint")}
                                    </div>
                                    {(Object.keys(STYLE2_TOKEN_LABELS) as Style2TokenName[]).map(tok => {
                                        const cfg = STYLE2_TOKEN_LABELS[tok];
                                        const value = style2[tok] ?? "";
                                        return (
                                            <div key={tok} className="inv-settings-row">
                                                <div className="inv-settings-label">
                                                    <div className="inv-settings-title">{cfg.label}</div>
                                                    <div className="inv-settings-hint">{cfg.hint}</div>
                                                </div>
                                                <div className="inv-settings-control" style={{ gap: 6 }}>
                                                    <input
                                                        type="color"
                                                        value={value || "#000000"}
                                                        onChange={(e) => setStyle2Token(tok, e.target.value)}
                                                    />
                                                    {value && (
                                                        <button
                                                            className="inv-settings-action inv-settings-action-secondary"
                                                            style={{ height: 28, padding: '0 8px', fontSize: 10 }}
                                                            onClick={() => clearStyle2Token(tok)}
                                                            title={t("inventory.settings.style2.resetToken")}
                                                        >×</button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                    <div className="inv-settings-row">
                                        <div className="inv-settings-label">
                                            <div className="inv-settings-title">{t("inventory.settings.style2.resetAll.title")}</div>
                                            <div className="inv-settings-hint">{t("inventory.settings.style2.resetAll.hint")}</div>
                                        </div>
                                        <div className="inv-settings-control">
                                            <button
                                                className="inv-settings-action inv-settings-action-secondary"
                                                onClick={resetStyle2}
                                            >{t("inventory.settings.style2.resetAll.button")}</button>
                                        </div>
                                    </div>
                                </>
                            )}
                        </>
                    )}

                    <div className="inv-settings-divider" />

                    </>}

                    {activeTab === "hud" && <>
                    {/* HUD stats — style + couleurs (poids / soif / faim) */}
                    <div className="inv-settings-section-title">{t("inventory.settings.hud.title")}</div>

                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.hud.foodVisible.title")}</div>
                            <div className="inv-settings-hint">{t("inventory.settings.hud.foodVisible.hint")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <div className="inv-direction-toggle">
                                <button className={hudFoodVisible ? "active" : ""} onClick={() => setHudFoodVisible(true)}>{t("inventory.settings.hud.foodVisible.on")}</button>
                                <button className={!hudFoodVisible ? "active" : ""} onClick={() => setHudFoodVisible(false)}>{t("inventory.settings.hud.foodVisible.off")}</button>
                            </div>
                        </div>
                    </div>

                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.hud.style.title")}</div>
                            <div className="inv-settings-hint">{t("inventory.settings.hud.style.hint")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <div className="inv-direction-toggle">
                                {(["circle", "bar", "bubble"] as HudStatStyle[]).map(s => (
                                    <button
                                        key={s}
                                        className={hudStatStyle === s ? "active" : ""}
                                        onClick={() => setHudStatStyle(s)}
                                    >
                                        {s === "circle" ? t("inventory.settings.hud.style.circle") : s === "bar" ? t("inventory.settings.hud.style.bar") : t("inventory.settings.hud.style.bubble")}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.hud.colorWeight")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <input type="color" value={hudColorWeight} onChange={(e) => setHudColorWeight(e.target.value)} />
                        </div>
                    </div>

                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.hud.colorThirst")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <input type="color" value={hudColorThirst} onChange={(e) => setHudColorThirst(e.target.value)} />
                        </div>
                    </div>

                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.hud.colorHunger")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <input type="color" value={hudColorHunger} onChange={(e) => setHudColorHunger(e.target.value)} />
                        </div>
                    </div>

                    <div className="inv-settings-divider" />

                    </>}

                    {activeTab === "notifications" && <>
                    {/* Notifications */}
                    <div className="inv-settings-section-title">{t("inventory.settings.notifications.title")}</div>

                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.notifications.direction")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <div className="inv-direction-toggle">
                                <button className={notifDirection === "vertical" ? "active" : ""} onClick={() => handleDirectionClick("vertical")}>{t("inventory.settings.notifications.vertical")}</button>
                                <button className={notifDirection === "horizontal" ? "active" : ""} onClick={() => handleDirectionClick("horizontal")}>{t("inventory.settings.notifications.horizontal")}</button>
                            </div>
                        </div>
                    </div>

                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.notifications.colors")}</div>
                            <div className="inv-settings-hint">{t("inventory.settings.notifications.colorsHint")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <div className="inv-color-pickers">
                                <label className="inv-color-pick">
                                    <span>+</span>
                                    <input type="color" value={notifColorAdd} onChange={(e) => setNotifColorAdd(e.target.value)} />
                                </label>
                                <label className="inv-color-pick">
                                    <span>−</span>
                                    <input type="color" value={notifColorRemove} onChange={(e) => setNotifColorRemove(e.target.value)} />
                                </label>
                            </div>
                        </div>
                    </div>

                    <div className="inv-settings-row">
                        <div className="inv-settings-label">
                            <div className="inv-settings-title">{t("inventory.settings.notifications.position")}</div>
                        </div>
                        <div className="inv-settings-control">
                            <button
                                className="inv-settings-action"
                                onClick={onStartMoveNotif}
                            >{t("inventory.settings.notifications.move")}</button>
                        </div>
                    </div>

                    <div className="inv-settings-divider" />

                    {/* Advanced — CSS whitelist par composant */}
                    <button
                        className="inv-advanced-toggle"
                        onClick={() => setShowAdvanced(s => !s)}
                    >
                        {showAdvanced ? "▾" : "▸"} {t("inventory.settings.advanced.toggle")}
                    </button>

                    {showAdvanced && (
                        <>
                            <div className="inv-settings-hint" style={{ fontSize: 11 }}>
                                {t("inventory.settings.advanced.hint")}
                            </div>
                            {advancedComponents.map(comp => (
                                <div key={comp} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                    <div className="inv-settings-title" style={{ fontSize: 12 }}>
                                        {CUSTOM_CSS_COMPONENT_LABELS[comp].label}
                                        <span className="inv-settings-hint" style={{ marginLeft: 6, fontWeight: 300 }}>
                                            — {CUSTOM_CSS_COMPONENT_LABELS[comp].hint}
                                        </span>
                                    </div>
                                    <textarea
                                        className="inv-css-textarea"
                                        placeholder={t("inventory.settings.advanced.placeholder")}
                                        value={customCss[comp] ?? ""}
                                        onChange={(e) => setCustomCss(comp, e.currentTarget.value)}
                                    />
                                </div>
                            ))}
                        </>
                    )}

                    <div className="inv-settings-divider" />

                    {/* Share */}
                    <div className="inv-settings-section-title">{t("inventory.settings.share.title")}</div>

                    <div className="inv-settings-row inv-share-row">
                        <button className="inv-settings-action" onClick={handleExport}>{t("inventory.settings.share.copy")}</button>
                        <button className="inv-settings-action inv-settings-action-secondary" onClick={() => setShowImport(s => !s)}>
                            {showImport ? t("inventory.settings.share.cancelImport") : t("inventory.settings.share.import")}
                        </button>
                    </div>

                    {exportText && (
                        <div className="inv-share-output">
                            <textarea readOnly value={exportText} onClick={(e) => (e.target as HTMLTextAreaElement).select()} />
                            <div className="inv-share-hint">{t("inventory.settings.share.copiedHint")}</div>
                        </div>
                    )}

                    {showImport && (
                        <div className="inv-share-output">
                            <textarea
                                placeholder={t("inventory.settings.share.importPlaceholder")}
                                value={importText}
                                onChange={(e) => setImportText(e.currentTarget.value)}
                            />
                            <button className="inv-settings-save inv-share-apply" onClick={handleImport}>{t("inventory.settings.share.apply")}</button>
                        </div>
                    )}

                    {feedback && <div className={`inv-share-feedback ${feedback.type}`}>{feedback.msg}</div>}
                    </>}
                </div>

            </div>
        </div>
    );
};

export default SettingsPanel;
